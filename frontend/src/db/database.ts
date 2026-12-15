import Dexie, { type EntityTable } from 'dexie'
import type {
  ExchangeRate,
  Fitment,
  InterchangeGroup,
  MissedSale,
  Part,
  Sale,
  SyncOutboxEvent,
  Vehicle,
} from '../types/models'

export interface SyncMeta {
  key: string
  value: string
}

export class AutoSparesDB extends Dexie {
  parts!: EntityTable<Part, 'id'>
  vehicles!: EntityTable<Vehicle, 'id'>
  fitments!: EntityTable<Fitment, 'id'>
  interchangeGroups!: EntityTable<InterchangeGroup, 'id'>
  exchangeRates!: EntityTable<ExchangeRate, 'currency_code'>
  sales!: EntityTable<Sale, 'id'>
  missedSales!: EntityTable<MissedSale, 'id'>
  syncOutbox!: EntityTable<SyncOutboxEvent, 'event_id'>
  meta!: EntityTable<SyncMeta, 'key'>

  constructor() {
    super('AutoSparesOfflineDB_v1')
    this.version(1).stores({
      parts: 'id, sku, category, brand, oem_number, interchange_group_id, updated_at',
      vehicles: 'id, make, model, chassis_code',
      fitments: 'id, part_id, vehicle_id',
      interchangeGroups: 'id, code',
      exchangeRates: 'currency_code',
      sales: 'id, receipt_number, sold_at',
      missedSales: 'id, status, logged_at',
      syncOutbox: 'event_id, status, created_at',
      meta: 'key',
    })
  }
}

export const db = new AutoSparesDB()

export async function clearLocalShopData(): Promise<void> {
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
      db.syncOutbox,
      db.meta,
    ],
    async () => {
      await Promise.all([
        db.parts.clear(),
        db.vehicles.clear(),
        db.fitments.clear(),
        db.interchangeGroups.clear(),
        db.exchangeRates.clear(),
        db.sales.clear(),
        db.missedSales.clear(),
        db.syncOutbox.clear(),
        db.meta.clear(),
      ])
    }
  )
}
