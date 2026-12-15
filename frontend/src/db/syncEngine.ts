import { getStoredAuth, syncPullApi, syncPushApi } from '../api/client'
import type {
  CurrencyCode,
  MissedSale,
  PaymentMethod,
  Sale,
  SaleItem,
} from '../types/models'
import { db } from './database'

export interface SyncStatusSnapshot {
  isOnline: boolean
  isSyncing: boolean
  pendingCount: number
  failedCount: number
  lastSyncedAt: string | null
  lastError: string | null
}

let activeSyncPromise: Promise<SyncStatusSnapshot> | null = null
let lastErrorMsg: string | null = null

export async function getSyncSnapshot(): Promise<SyncStatusSnapshot> {
  const [pendingCount, failedCount, lastSyncedMeta] = await Promise.all([
    db.syncOutbox.where('status').equals('PENDING').count(),
    db.syncOutbox.where('status').equals('FAILED').count(),
    db.meta.get('lastSyncedAt'),
  ])

  return {
    isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
    isSyncing: activeSyncPromise !== null,
    pendingCount,
    failedCount,
    lastSyncedAt: lastSyncedMeta?.value ?? null,
    lastError: lastErrorMsg,
  }
}

export async function runCloudSync(forceFullPull = false): Promise<SyncStatusSnapshot> {
  if (activeSyncPromise) return activeSyncPromise
  if (!getStoredAuth()) {
    return getSyncSnapshot()
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    lastErrorMsg = 'Offline — changes saved locally and will sync automatically.'
    return getSyncSnapshot()
  }

  activeSyncPromise = (async () => {
    try {
      lastErrorMsg = null

      // 1. PUSH pending outbox events idempotently
      const pendingEvents = await db.syncOutbox
        .where('status')
        .equals('PENDING')
        .sortBy('created_at')

      if (pendingEvents.length > 0) {
        const pushRes = await syncPushApi(
          pendingEvents.map((e) => ({
            event_id: e.event_id,
            event_type: e.event_type,
            payload: e.payload,
          }))
        )

        for (const result of pushRes.results) {
          if (result.status === 'SYNCED' || result.status === 'DUPLICATE_IGNORED') {
            await db.syncOutbox.delete(result.event_id)
          } else {
            await db.syncOutbox.update(result.event_id, {
              status: 'FAILED',
              error: result.error || 'Sync rejected by server',
            })
            lastErrorMsg = result.error || 'One or more offline events were rejected.'
          }
        }
      }

      // 2. PULL incremental delta from cloud
      const cursorMeta = forceFullPull ? undefined : await db.meta.get('lastPulledAt')
      const pullRes = await syncPullApi(cursorMeta?.value)

      await db.transaction(
        'rw',
        [
          db.parts,
          db.vehicles,
          db.fitments,
          db.interchangeGroups,
          db.exchangeRates,
          db.sales,
          db.missedSales,
          db.meta,
        ],
        async () => {
          if (pullRes.parts.length) {
            const activeParts = pullRes.parts.filter((p) => !p.deleted_at)
            const deletedIds = pullRes.parts.filter((p) => p.deleted_at).map((p) => p.id)
            if (activeParts.length) await db.parts.bulkPut(activeParts)
            if (deletedIds.length) await db.parts.bulkDelete(deletedIds)
          }
          if (pullRes.vehicles.length) await db.vehicles.bulkPut(pullRes.vehicles)
          if (pullRes.fitments.length) await db.fitments.bulkPut(pullRes.fitments)
          if (pullRes.interchange_groups.length) {
            await db.interchangeGroups.bulkPut(pullRes.interchange_groups)
          }
          if (pullRes.exchange_rates.length) {
            await db.exchangeRates.bulkPut(pullRes.exchange_rates)
          }
          if (pullRes.sales.length) {
            await db.sales.bulkPut(
              pullRes.sales.map((s) => ({ ...s, is_pending_sync: false }))
            )
          }
          if (pullRes.missed_sales.length) {
            await db.missedSales.bulkPut(
              pullRes.missed_sales.map((m) => ({ ...m, is_pending_sync: false }))
            )
          }

          await db.meta.put({ key: 'lastPulledAt', value: pullRes.server_time })
          await db.meta.put({ key: 'lastSyncedAt', value: new Date().toISOString() })
        }
      )
    } catch (err) {
      lastErrorMsg = err instanceof Error ? err.message : 'Sync failed (offline?)'
    } finally {
      activeSyncPromise = null
    }
    return getSyncSnapshot()
  })()

  return activeSyncPromise
}

function generateReceiptNumber(): string {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  const rand = Math.floor(1000 + Math.random() * 9000)
  return `ZDA-${y}${m}${d}-${rand}`
}

export interface RecordSaleInput {
  items: SaleItem[]
  currency_paid: CurrencyCode
  exchange_rate_used: number
  payment_method: PaymentMethod
  customer_name?: string
  customer_phone?: string
}

export async function recordOfflineSale(input: RecordSaleInput): Promise<Sale> {
  const saleId = crypto.randomUUID()
  const eventId = crypto.randomUUID()
  const soldAt = new Date().toISOString()
  const receiptNumber = generateReceiptNumber()

  const totalUsdNum = input.items.reduce(
    (sum, item) => sum + Number(item.unit_price_usd) * item.quantity,
    0
  )
  const rate = input.currency_paid === 'USD' ? 1 : input.exchange_rate_used
  const totalUsd = totalUsdNum.toFixed(2)
  const totalLocal = (totalUsdNum * rate).toFixed(2)
  const stored = getStoredAuth()

  const saleRecord: Sale = {
    id: saleId,
    receipt_number: receiptNumber,
    clerk_id: stored?.user.id ?? null,
    customer_name: input.customer_name?.trim() || null,
    customer_phone: input.customer_phone?.trim() || null,
    currency_paid: input.currency_paid,
    exchange_rate_used: rate.toFixed(4),
    payment_method: input.payment_method,
    total_usd: totalUsd,
    total_paid_local: totalLocal,
    sold_at: soldAt,
    synced_at: null,
    is_pending_sync: true,
    items: input.items,
  }

  await db.transaction('rw', [db.sales, db.parts, db.syncOutbox], async () => {
    await db.sales.put(saleRecord)

    // Optimistically decrement local stock
    for (const item of input.items) {
      const part = await db.parts.get(item.part_id)
      if (part) {
        await db.parts.update(item.part_id, {
          qty_on_hand: part.qty_on_hand - item.quantity,
        })
      }
    }

    await db.syncOutbox.put({
      event_id: eventId,
      event_type: 'SALE_CREATED',
      status: 'PENDING',
      created_at: soldAt,
      payload: {
        id: saleId,
        receipt_number: receiptNumber,
        customer_name: saleRecord.customer_name,
        customer_phone: saleRecord.customer_phone,
        currency_paid: saleRecord.currency_paid,
        exchange_rate_used: saleRecord.exchange_rate_used,
        payment_method: saleRecord.payment_method,
        sold_at: soldAt,
        items: input.items.map((i) => ({
          part_id: i.part_id,
          quantity: i.quantity,
          unit_price_usd: Number(i.unit_price_usd).toFixed(2),
        })),
      },
    })
  })

  // Fire background cloud sync if online
  if (typeof navigator === 'undefined' || navigator.onLine) {
    void runCloudSync()
  }

  return saleRecord
}

export async function logOfflineMissedSale(input: {
  vehicle_query: string
  part_query: string
  customer_phone?: string
  notes?: string
}): Promise<MissedSale> {
  const id = crypto.randomUUID()
  const eventId = crypto.randomUUID()
  const loggedAt = new Date().toISOString()
  const stored = getStoredAuth()

  const record: MissedSale = {
    id,
    clerk_id: stored?.user.id ?? null,
    vehicle_query: input.vehicle_query.trim(),
    part_query: input.part_query.trim(),
    customer_phone: input.customer_phone?.trim() || null,
    notes: input.notes?.trim() || null,
    status: 'OPEN',
    logged_at: loggedAt,
    synced_at: null,
    is_pending_sync: true,
  }

  await db.transaction('rw', [db.missedSales, db.syncOutbox], async () => {
    await db.missedSales.put(record)
    await db.syncOutbox.put({
      event_id: eventId,
      event_type: 'MISSED_SALE_LOGGED',
      status: 'PENDING',
      created_at: loggedAt,
      payload: {
        id,
        vehicle_query: record.vehicle_query,
        part_query: record.part_query,
        customer_phone: record.customer_phone,
        notes: record.notes,
        logged_at: loggedAt,
      },
    })
  })

  if (typeof navigator === 'undefined' || navigator.onLine) {
    void runCloudSync()
  }

  return record
}

export async function adjustOfflineStock(
  partId: string,
  deltaQty: number,
  reason = 'Quick Restock'
): Promise<void> {
  const adjId = crypto.randomUUID()
  const eventId = crypto.randomUUID()
  const now = new Date().toISOString()

  await db.transaction('rw', [db.parts, db.syncOutbox], async () => {
    const part = await db.parts.get(partId)
    if (part) {
      await db.parts.update(partId, {
        qty_on_hand: part.qty_on_hand + deltaQty,
      })
    }
    await db.syncOutbox.put({
      event_id: eventId,
      event_type: 'STOCK_ADJUSTED',
      status: 'PENDING',
      created_at: now,
      payload: {
        id: adjId,
        part_id: partId,
        delta_qty: deltaQty,
        reason,
      },
    })
  })

  if (typeof navigator === 'undefined' || navigator.onLine) {
    void runCloudSync()
  }
}
