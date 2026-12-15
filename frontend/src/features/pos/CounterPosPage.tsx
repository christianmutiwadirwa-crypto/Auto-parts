import React, { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardPlus,
  History,
  MapPin,
  MessageCircle,
  Minus,
  Plus,
  Printer,
  Repeat,
  Search,
  ShoppingCart,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { db } from '../../db/database'
import { logOfflineMissedSale, recordOfflineSale } from '../../db/syncEngine'
import type {
  CurrencyCode,
  Part,
  PaymentMethod,
  Sale,
  Vehicle,
} from '../../types/models'
import {
  buildReceiptWhatsAppUrl,
  formatLocalCurrency,
  formatUsd,
  getRate,
  PAYMENT_LABELS,
} from '../../utils/currency'

interface CartLine {
  part: Part
  quantity: number
  unitPriceUsd: string
}

type StockFilter = 'ALL' | 'IN_STOCK' | 'LOW_OR_OUT'

export function CounterPosPage() {
  const { user, refreshSyncStatus } = useAuth()
  const isOwner = user?.role === 'owner'

  const parts = useLiveQuery(() => db.parts.toArray(), []) ?? []
  const vehicles = useLiveQuery(() => db.vehicles.toArray(), []) ?? []
  const fitments = useLiveQuery(() => db.fitments.toArray(), []) ?? []
  const rates = useLiveQuery(() => db.exchangeRates.toArray(), []) ?? []
  const recentSales =
    useLiveQuery(() => db.sales.orderBy('sold_at').reverse().limit(20).toArray(), []) ?? []

  const [query, setQuery] = useState('')
  const [selectedCategory, setSelectedCategory] = useState('All')
  const [stockFilter, setStockFilter] = useState<StockFilter>('ALL')
  const [cart, setCart] = useState<CartLine[]>([])

  const [currency, setCurrency] = useState<CurrencyCode>('USD')
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('CASH_USD')
  const [customerName, setCustomerName] = useState('')
  const [customerPhone, setCustomerPhone] = useState('')
  const [cashTendered, setCashTendered] = useState('')
  const [checkoutError, setCheckoutError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const [completedSale, setCompletedSale] = useState<Sale | null>(null)
  const [showReceiptsDrawer, setShowReceiptsDrawer] = useState(false)
  const [showMobileCart, setShowMobileCart] = useState(false)

  // Missed-sale quick modal
  const [showMissedModal, setShowMissedModal] = useState(false)
  const [missedVehicle, setMissedVehicle] = useState('')
  const [missedPart, setMissedPart] = useState('')
  const [missedPhone, setMissedPhone] = useState('')
  const [missedToast, setMissedToast] = useState<string | null>(null)

  const vehiclesMap = useMemo(() => {
    const map = new Map<string, Vehicle>()
    vehicles.forEach((v) => map.set(v.id, v))
    return map
  }, [vehicles])

  const partVehiclesMap = useMemo(() => {
    const map = new Map<string, Vehicle[]>()
    fitments.forEach((f) => {
      const v = vehiclesMap.get(f.vehicle_id)
      if (!v) return
      const arr = map.get(f.part_id) ?? []
      arr.push(v)
      map.set(f.part_id, arr)
    })
    return map
  }, [fitments, vehiclesMap])

  const categories = useMemo(() => {
    return ['All', ...Array.from(new Set(parts.map((p) => p.category))).sort()]
  }, [parts])

  const cartQtyMap = useMemo(() => {
    const map = new Map<string, number>()
    cart.forEach((l) => map.set(l.part.id, l.quantity))
    return map
  }, [cart])

  const totalCartItems = useMemo(
    () => cart.reduce((s, l) => s + l.quantity, 0),
    [cart]
  )

  const filteredParts = useMemo(() => {
    const q = query.trim().toLowerCase()
    return parts.filter((part) => {
      if (part.deleted_at) return false
      if (selectedCategory !== 'All' && part.category !== selectedCategory) return false
      if (stockFilter === 'IN_STOCK' && part.qty_on_hand <= 0) return false
      if (stockFilter === 'LOW_OR_OUT' && part.qty_on_hand > part.reorder_level) return false
      if (!q) return true

      const fitted = partVehiclesMap.get(part.id) ?? []
      const vehicleStr = fitted
        .map((v) => `${v.make} ${v.model} ${v.chassis_code ?? ''} ${v.engine_code ?? ''}`)
        .join(' ')

      const haystack =
        `${part.name} ${part.sku} ${part.brand} ${part.oem_number ?? ''} ${part.bin_location} ${part.category} ${vehicleStr}`.toLowerCase()
      return q.split(/\s+/).every((tok) => haystack.includes(tok))
    })
  }, [parts, query, selectedCategory, stockFilter, partVehiclesMap])

  const getEquivalents = (part: Part): Part[] => {
    if (!part.interchange_group_id) return []
    return parts.filter(
      (p) =>
        p.id !== part.id &&
        !p.deleted_at &&
        p.interchange_group_id === part.interchange_group_id &&
        p.qty_on_hand > 0
    )
  }

  const addToCart = (part: Part) => {
    setCheckoutError(null)
    setCart((prev) => {
      const existing = prev.find((l) => l.part.id === part.id)
      if (existing) {
        return prev.map((l) =>
          l.part.id === part.id ? { ...l, quantity: l.quantity + 1 } : l
        )
      }
      return [...prev, { part, quantity: 1, unitPriceUsd: part.price_usd }]
    })
  }

  const updateCartQty = (partId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((l) => (l.part.id === partId ? { ...l, quantity: l.quantity + delta } : l))
        .filter((l) => l.quantity > 0)
    )
  }

  const updateCartPrice = (partId: string, value: string) => {
    setCheckoutError(null)
    setCart((prev) =>
      prev.map((l) => (l.part.id === partId ? { ...l, unitPriceUsd: value } : l))
    )
  }

  const removeFromCart = (partId: string) => {
    setCart((prev) => prev.filter((l) => l.part.id !== partId))
  }

  const selectPaymentMethod = (pm: PaymentMethod) => {
    setPaymentMethod(pm)
    setCheckoutError(null)
    if (pm === 'CASH_ZIG') setCurrency('ZiG')
    if (pm === 'CASH_USD') setCurrency('USD')
  }

  const cartTotalUsd = useMemo(() => {
    return cart.reduce((sum, l) => {
      const price = parseFloat(l.unitPriceUsd) || 0
      return sum + price * l.quantity
    }, 0)
  }, [cart])

  const activeRate = currency === 'USD' ? 1 : getRate(rates, currency)
  const amountDueLocal = cartTotalUsd * activeRate

  const isCashPayment = paymentMethod === 'CASH_USD' || paymentMethod === 'CASH_ZIG'
  const tenderedNum = parseFloat(cashTendered)
  const changeDue =
    isCashPayment && !Number.isNaN(tenderedNum) && tenderedNum > 0
      ? tenderedNum - amountDueLocal
      : null

  const guardrailViolations = useMemo(() => {
    if (isOwner) return []
    return cart.filter((l) => {
      const price = parseFloat(l.unitPriceUsd)
      return Number.isNaN(price) || price < parseFloat(l.part.min_price_usd)
    })
  }, [cart, isOwner])

  const handleCheckout = async () => {
    if (cart.length === 0) return
    if (guardrailViolations.length > 0) {
      setCheckoutError(
        `Price below minimum allowed for ${guardrailViolations[0].part.sku} (min ${formatUsd(
          guardrailViolations[0].part.min_price_usd
        )}). Owner approval required.`
      )
      return
    }
    if (paymentMethod === 'CREDIT' && !customerName.trim()) {
      setCheckoutError('Please enter the mechanic or customer name for a Credit sale.')
      return
    }

    setSubmitting(true)
    setCheckoutError(null)
    try {
      const sale = await recordOfflineSale({
        items: cart.map((l) => ({
          part_id: l.part.id,
          part_sku: l.part.sku,
          part_name: l.part.name,
          quantity: l.quantity,
          unit_price_usd: (parseFloat(l.unitPriceUsd) || 0).toFixed(2),
        })),
        currency_paid: currency,
        exchange_rate_used: activeRate,
        payment_method: paymentMethod,
        customer_name: customerName,
        customer_phone: customerPhone,
      })
      setShowMobileCart(false)
      setCompletedSale(sale)
      setCart([])
      setCustomerName('')
      setCustomerPhone('')
      setCashTendered('')
      await refreshSyncStatus()
    } catch (err) {
      setCheckoutError(err instanceof Error ? err.message : 'Checkout failed')
    } finally {
      setSubmitting(false)
    }
  }

  const handleLogMissed = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!missedVehicle.trim() || !missedPart.trim()) return
    await logOfflineMissedSale({
      vehicle_query: missedVehicle,
      part_query: missedPart,
      customer_phone: missedPhone,
    })
    setShowMissedModal(false)
    setMissedVehicle('')
    setMissedPart('')
    setMissedPhone('')
    setMissedToast('Missed demand recorded for restock planning.')
    await refreshSyncStatus()
    window.setTimeout(() => setMissedToast(null), 4000)
  }

  const renderCartBody = () => (
    <div className="space-y-4">
      {cart.length === 0 ? (
        <div className="py-7 text-center text-xs text-[var(--zd-text-muted)]">
          Select parts from the list to build a customer order.
        </div>
      ) : (
        <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
          {cart.map((line) => {
            const belowMin =
              !isOwner &&
              (parseFloat(line.unitPriceUsd) || 0) < parseFloat(line.part.min_price_usd)
            return (
              <div
                key={line.part.id}
                className={`p-2.5 rounded-xl border text-xs ${
                  belowMin
                    ? 'border-[var(--zd-red)] bg-[var(--zd-red)]/10'
                    : 'border-[var(--zd-border)] bg-[var(--zd-input)]'
                }`}
              >
                <div className="flex justify-between gap-2">
                  <div className="font-semibold text-[var(--zd-text)] leading-snug">
                    {line.part.name}
                  </div>
                  <button
                    onClick={() => removeFromCart(line.part.id)}
                    className="p-1 text-[var(--zd-text-muted)] hover:text-[var(--zd-red)] cursor-pointer"
                    aria-label="Remove item"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
                <div className="text-[11px] text-[var(--zd-text-muted)] mt-0.5">
                  Bin {line.part.bin_location} • Min {formatUsd(line.part.min_price_usd)}
                </div>
                <div className="flex items-center justify-between gap-2 mt-2">
                  <div className="inline-flex items-center rounded-lg border border-[var(--zd-border)] bg-[var(--zd-surface)]">
                    <button
                      onClick={() => updateCartQty(line.part.id, -1)}
                      className="p-2 hover:bg-[var(--zd-surface-alt)] text-[var(--zd-text)] cursor-pointer"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="px-3 font-bold text-[var(--zd-text)] tabular-nums">
                      {line.quantity}
                    </span>
                    <button
                      onClick={() => updateCartQty(line.part.id, 1)}
                      className="p-2 hover:bg-[var(--zd-surface-alt)] text-[var(--zd-text)] cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="flex items-center gap-1">
                    <span className="text-[var(--zd-text-muted)]">$</span>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="0.50"
                      value={line.unitPriceUsd}
                      onChange={(e) => updateCartPrice(line.part.id, e.target.value)}
                      className="w-24 px-2 py-1.5 rounded-lg border border-[var(--zd-border)] bg-[var(--zd-surface)] text-[var(--zd-text)] text-right font-semibold tabular-nums text-base sm:text-xs focus:outline-none focus:border-[var(--zd-red)]"
                    />
                  </div>
                </div>
                {belowMin && (
                  <div className="mt-1.5 text-[11px] text-[var(--zd-stock-out-text)] font-medium flex items-center gap-1">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    Below min price ({formatUsd(line.part.min_price_usd)})
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {/* Settlement Currency & Balanced Payment Grid */}
      <div className="space-y-3 pt-2 border-t border-[var(--zd-border)]">
        <div>
          <label className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--zd-text-muted)] mb-1.5">
            Currency
          </label>
          <div className="grid grid-cols-3 gap-1.5">
            {(['USD', 'ZiG', 'ZAR'] as CurrencyCode[]).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => {
                  setCurrency(c)
                  if (c === 'ZiG' && paymentMethod === 'CASH_USD') setPaymentMethod('CASH_ZIG')
                  if (c === 'USD' && paymentMethod === 'CASH_ZIG') setPaymentMethod('CASH_USD')
                }}
                className={`min-h-[40px] py-2 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                  currency === c
                    ? 'bg-[var(--zd-anchor-bg)] text-[var(--zd-anchor-text)] border-[var(--zd-anchor-bg)]'
                    : 'bg-[var(--zd-input)] text-[var(--zd-text-secondary)] border-[var(--zd-border)] hover:border-[var(--zd-border-strong)]'
                }`}
              >
                {c}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--zd-text-muted)] mb-1.5">
            Payment Method
          </label>
          <div className="grid grid-cols-2 gap-1.5">
            {(['CASH_USD', 'ECOCASH', 'INNBUCKS', 'CASH_ZIG'] as PaymentMethod[]).map((pm) => (
              <button
                key={pm}
                type="button"
                onClick={() => selectPaymentMethod(pm)}
                className={`min-h-[40px] py-2 px-2 rounded-lg text-xs font-semibold border text-center transition-colors cursor-pointer ${
                  paymentMethod === pm
                    ? 'bg-[var(--zd-red)] text-white border-[var(--zd-red)]'
                    : 'bg-[var(--zd-input)] text-[var(--zd-text-secondary)] border-[var(--zd-border)] hover:border-[var(--zd-border-strong)]'
                }`}
              >
                {PAYMENT_LABELS[pm]}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => selectPaymentMethod('CREDIT')}
            className={`w-full mt-1.5 min-h-[40px] py-2 px-3 rounded-lg text-xs font-semibold border flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
              paymentMethod === 'CREDIT'
                ? 'bg-amber-500/20 text-[var(--zd-stock-low-text)] border-amber-500/60'
                : 'bg-[var(--zd-input)] text-[var(--zd-text-secondary)] border-[var(--zd-border)] hover:border-[var(--zd-border-strong)]'
            }`}
          >
            <UserCheck className="w-3.5 h-3.5" />
            Mechanic Credit (On Account)
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <input
            type="text"
            value={customerName}
            onChange={(e) => {
              setCustomerName(e.target.value)
              if (checkoutError) setCheckoutError(null)
            }}
            placeholder={
              paymentMethod === 'CREDIT' ? 'Mechanic Name (Required)*' : 'Customer / Mechanic'
            }
            className={`px-3 py-2.5 rounded-lg bg-[var(--zd-input)] border text-[var(--zd-text)] placeholder-[var(--zd-text-muted)] text-base sm:text-xs focus:outline-none focus:border-[var(--zd-red)] ${
              paymentMethod === 'CREDIT' && !customerName.trim()
                ? 'border-amber-500'
                : 'border-[var(--zd-border)]'
            }`}
          />
          <input
            type="tel"
            value={customerPhone}
            onChange={(e) => setCustomerPhone(e.target.value)}
            placeholder="WhatsApp (+263...)"
            className="px-3 py-2.5 rounded-lg bg-[var(--zd-input)] border border-[var(--zd-border)] text-[var(--zd-text)] placeholder-[var(--zd-text-muted)] text-base sm:text-xs focus:outline-none focus:border-[var(--zd-red)]"
          />
        </div>

        {/* Quick Cash Change Calculator */}
        {isCashPayment && cart.length > 0 && (
          <div className="bg-[var(--zd-input)] border border-[var(--zd-border)] rounded-xl p-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-1">
              <span className="text-xs text-[var(--zd-text-muted)] whitespace-nowrap">
                Cash Given ({currency}):
              </span>
              <input
                type="number"
                inputMode="decimal"
                step="0.50"
                value={cashTendered}
                onChange={(e) => setCashTendered(e.target.value)}
                placeholder={amountDueLocal.toFixed(2)}
                className="w-28 px-2 py-1.5 rounded bg-[var(--zd-surface)] border border-[var(--zd-border)] text-[var(--zd-text)] text-base sm:text-xs text-right font-semibold tabular-nums focus:outline-none focus:border-[var(--zd-red)]"
              />
            </div>
            {changeDue !== null && (
              <div
                className={`text-xs font-bold tabular-nums ${
                  changeDue < 0
                    ? 'text-[var(--zd-stock-out-text)]'
                    : 'text-[var(--zd-stock-in-text)]'
                }`}
              >
                {changeDue < 0 ? 'Short: ' : 'Change: '}
                {currency === 'USD'
                  ? `$${Math.abs(changeDue).toFixed(2)}`
                  : `${currency} ${Math.abs(changeDue).toFixed(2)}`}
              </div>
            )}
          </div>
        )}

        {/* High-Contrast Dark Carbon Anchor Totals Box */}
        <div className="bg-[var(--zd-anchor-bg)] text-[var(--zd-anchor-text)] border border-white/10 rounded-xl p-3.5 space-y-1">
          <div className="flex justify-between text-xs text-[var(--zd-anchor-muted)] tabular-nums">
            <span>Subtotal (USD)</span>
            <span>{formatUsd(cartTotalUsd)}</span>
          </div>
          <div className="flex justify-between items-baseline">
            <span className="text-xs font-semibold text-[#ed443b]">
              Amount Due ({currency})
            </span>
            <span
              className="text-[28px] font-extrabold text-white leading-none tabular-nums"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {formatLocalCurrency(cartTotalUsd, currency, rates)}
            </span>
          </div>
          {currency !== 'USD' && (
            <div className="text-[11px] text-[var(--zd-anchor-muted)] text-right tabular-nums">
              Rate: 1 USD = {activeRate.toFixed(2)} {currency}
            </div>
          )}
        </div>

        {checkoutError && (
          <div className="p-2.5 rounded-lg bg-[var(--zd-red)]/12 border border-[var(--zd-red)]/40 text-[var(--zd-stock-out-text)] text-xs font-medium">
            {checkoutError}
          </div>
        )}

        <button
          disabled={cart.length === 0 || submitting || guardrailViolations.length > 0}
          onClick={() => void handleCheckout()}
          className="w-full min-h-[46px] py-3 rounded-xl bg-[var(--zd-green)] hover:bg-[var(--zd-green-hover)] text-white font-bold text-sm transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
        >
          {submitting ? 'Recording Sale...' : 'Complete Sale & Receipt'}
        </button>
      </div>
    </div>
  )

  return (
    <div className={`space-y-4 ${totalCartItems > 0 ? 'pb-16 lg:pb-0' : ''}`}>
      {/* Top Search & Filter Strip */}
      <div className="bg-[var(--zd-surface)] rounded-2xl border border-[var(--zd-border)] p-3.5 sm:p-4 space-y-3 shadow-xs">
        <div className="flex flex-col md:flex-row gap-2.5">
          <div className="flex-1 relative">
            <Search className="w-4 h-4 text-[var(--zd-text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search car, chassis (GP5), OEM, part, or bin..."
              className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[var(--zd-input)] border border-[var(--zd-border)] text-[var(--zd-text)] placeholder-[var(--zd-text-muted)] focus:outline-none focus:border-[var(--zd-red)] focus:ring-2 focus:ring-[var(--zd-red)]/25 text-base sm:text-sm"
            />
          </div>
          <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0">
            <button
              onClick={() => setShowReceiptsDrawer(true)}
              className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3 py-2 rounded-xl bg-[var(--zd-surface-alt)] hover:border-[var(--zd-border-strong)] text-[var(--zd-text)] font-semibold text-xs border border-[var(--zd-border)] transition-colors cursor-pointer"
            >
              <History className="w-4 h-4 text-[var(--zd-text-muted)]" />
              <span>Receipts ({recentSales.length})</span>
            </button>
            <button
              onClick={() => {
                setMissedPart(query)
                setShowMissedModal(true)
              }}
              className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3.5 py-2 rounded-xl bg-[var(--zd-red)]/12 hover:bg-[var(--zd-red)]/20 text-[var(--zd-red)] font-bold text-xs border border-[var(--zd-red)]/35 transition-colors cursor-pointer"
            >
              <ClipboardPlus className="w-4 h-4" />
              <span>Missed Sale</span>
            </button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {categories.map((cat) => (
              <button
                key={cat}
                onClick={() => setSelectedCategory(cat)}
                className={`min-h-[34px] px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap border transition-colors cursor-pointer ${
                  selectedCategory === cat
                    ? 'bg-[var(--zd-red)]/15 text-[var(--zd-red)] border-[var(--zd-red)]/45'
                    : 'bg-[var(--zd-chip-bg)] text-[var(--zd-chip-text)] border-transparent hover:border-[var(--zd-border)]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-3 sm:inline-flex items-center bg-[var(--zd-input)] border border-[var(--zd-border)] rounded-lg p-0.5 text-[11px] font-semibold">
            {(
              [
                ['ALL', 'All'],
                ['IN_STOCK', 'In Stock'],
                ['LOW_OR_OUT', 'Low / Out'],
              ] as Array<[StockFilter, string]>
            ).map(([val, label]) => (
              <button
                key={val}
                onClick={() => setStockFilter(val)}
                className={`min-h-[30px] px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                  stockFilter === val
                    ? 'bg-[var(--zd-anchor-bg)] text-[var(--zd-anchor-text)]'
                    : 'text-[var(--zd-text-muted)] hover:text-[var(--zd-text)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {missedToast && (
        <div className="p-3 rounded-xl bg-[var(--zd-green)]/12 border border-[var(--zd-green)]/40 text-[var(--zd-stock-in-text)] text-sm font-medium flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          {missedToast}
        </div>
      )}

      {/* 2-Column Desktop / Single-Column Mobile Counter Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: High-Density Parts Lookup */}
        <div className="lg:col-span-7 xl:col-span-8 space-y-2.5">
          {parts.length === 0 ? (
            <div className="bg-[var(--zd-surface)] rounded-2xl border border-[var(--zd-border)] p-8 text-center text-sm text-[var(--zd-text-muted)]">
              Loading counter inventory...
            </div>
          ) : filteredParts.length === 0 ? (
            <div className="bg-[var(--zd-surface)] rounded-2xl border border-[var(--zd-border)] p-8 text-center">
              <p className="font-semibold text-[var(--zd-text)]">No matching part found</p>
              <p className="text-xs text-[var(--zd-text-muted)] mt-1">
                Log what the customer asked for so it appears on the next restock list.
              </p>
              <button
                onClick={() => {
                  setMissedPart(query)
                  setShowMissedModal(true)
                }}
                className="mt-3 inline-flex items-center gap-1.5 min-h-[42px] px-4 py-2 rounded-xl bg-[var(--zd-red)] hover:bg-[var(--zd-red-hover)] text-white font-semibold text-xs cursor-pointer"
              >
                <ClipboardPlus className="w-4 h-4" />
                Log &ldquo;{query || 'Requested Part'}&rdquo; as Missed Sale
              </button>
            </div>
          ) : (
            filteredParts.map((part) => {
              const fitted = partVehiclesMap.get(part.id) ?? []
              const equivalents = getEquivalents(part)
              const isOut = part.qty_on_hand <= 0
              const isLow = part.qty_on_hand > 0 && part.qty_on_hand <= part.reorder_level
              const inCartQty = cartQtyMap.get(part.id) ?? 0

              return (
                <div
                  key={part.id}
                  className={`bg-[var(--zd-surface)] rounded-xl border p-3.5 transition-all shadow-xs ${
                    inCartQty > 0
                      ? 'border-[var(--zd-green)] ring-1 ring-[var(--zd-green)]/30'
                      : isOut
                      ? 'border-[var(--zd-border)] opacity-85'
                      : 'border-[var(--zd-border)] hover:border-[var(--zd-border-strong)]'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-3 flex-1 min-w-0">
                      {part.image_url && (
                        <img
                          src={part.image_url}
                          alt={part.name}
                          loading="lazy"
                          className="w-14 h-14 rounded-lg bg-[var(--zd-image-tray)] border border-[var(--zd-border)] object-contain p-1 shrink-0"
                        />
                      )}
                      <div className="space-y-1 flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[var(--zd-anchor-bg)] text-[var(--zd-anchor-text)] text-[11px] font-semibold"
                            style={{ fontFamily: 'var(--font-mono)' }}
                          >
                            <MapPin className="w-3 h-3 text-[var(--zd-red)]" />
                            Bin {part.bin_location}
                          </span>
                          <span
                            className="text-[11px] text-[var(--zd-text-muted)]"
                            style={{ fontFamily: 'var(--font-mono)' }}
                          >
                            {part.brand} • {part.sku}
                          </span>
                          {part.oem_number && (
                            <span
                              className="text-[11px] px-1.5 py-0.5 rounded bg-[var(--zd-chip-bg)] text-[var(--zd-chip-text)]"
                              style={{ fontFamily: 'var(--font-mono)' }}
                            >
                              OEM {part.oem_number}
                            </span>
                          )}
                        </div>

                        <h3 className="font-bold text-[var(--zd-text)] text-[15px] leading-snug">
                          {part.name}
                        </h3>

                        {fitted.length > 0 && (
                          <div className="flex flex-wrap gap-1 pt-0.5">
                            {fitted.slice(0, 3).map((v) => (
                              <span
                                key={v.id}
                                className="text-[11px] px-2 py-0.5 rounded bg-[var(--zd-chip-bg)] border border-[var(--zd-border)] text-[var(--zd-chip-text)] font-medium"
                              >
                                {v.make} {v.model}
                                {v.chassis_code ? ` (${v.chassis_code})` : ''}
                              </span>
                            ))}
                            {fitted.length > 3 && (
                              <span className="text-[11px] px-1.5 py-0.5 text-[var(--zd-text-muted)]">
                                +{fitted.length - 3} more
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 pt-2 sm:pt-0 border-t sm:border-t-0 border-[var(--zd-border)] shrink-0">
                      <div className="sm:text-right">
                        <div className="flex items-baseline sm:block gap-2">
                          <div
                            className="text-[24px] font-extrabold text-[var(--zd-text)] leading-none tabular-nums"
                            style={{ fontFamily: 'var(--font-display)' }}
                          >
                            {formatUsd(part.price_usd)}
                          </div>
                          <div className="text-[11px] text-[var(--zd-text-muted)] sm:mt-0.5 tabular-nums">
                            {formatLocalCurrency(part.price_usd, 'ZiG', rates)}
                          </div>
                        </div>
                        <div
                          className={`text-[11.5px] font-semibold mt-0.5 ${
                            isOut
                              ? 'text-[var(--zd-stock-out-text)]'
                              : isLow
                              ? 'text-[var(--zd-stock-low-text)]'
                              : 'text-[var(--zd-stock-in-text)]'
                          }`}
                        >
                          {isOut ? 'Out of Stock' : `In Stock: ${part.qty_on_hand}`}
                        </div>
                      </div>

                      <button
                        disabled={isOut}
                        onClick={() => addToCart(part)}
                        className={`inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 py-2 rounded-lg text-xs font-bold transition-colors disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer ${
                          inCartQty > 0
                            ? 'bg-[var(--zd-green)] hover:bg-[var(--zd-green-hover)] text-white'
                            : 'bg-[var(--zd-red)] hover:bg-[var(--zd-red-hover)] text-white'
                        }`}
                      >
                        <Plus className="w-3.5 h-3.5" />
                        {inCartQty > 0 ? `In Cart (${inCartQty})` : 'Add'}
                      </button>
                    </div>
                  </div>

                  {/* Interchangeable Cross-Reference Box */}
                  {equivalents.length > 0 && (
                    <div
                      className={`mt-3 p-2.5 rounded-xl border text-xs ${
                        isOut
                          ? 'bg-[var(--zd-green)]/10 border-[var(--zd-green)]/35 text-[var(--zd-text)]'
                          : 'bg-[var(--zd-surface-alt)] border-[var(--zd-border)] text-[var(--zd-text-secondary)]'
                      }`}
                    >
                      <div className="font-semibold flex items-center gap-1.5 mb-1.5 text-[var(--zd-stock-in-text)]">
                        <Repeat className="w-3.5 h-3.5" />
                        {isOut
                          ? 'Direct Fit Equivalents IN STOCK:'
                          : 'Interchangeable Equivalents Also In Stock:'}
                      </div>
                      <div className="space-y-1.5">
                        {equivalents.map((eq) => (
                          <div
                            key={eq.id}
                            className="flex flex-wrap items-center justify-between gap-2 bg-[var(--zd-surface)] px-2.5 py-2 rounded-lg border border-[var(--zd-border)]"
                          >
                            <div className="min-w-0">
                              <span className="font-semibold text-[var(--zd-text)]">{eq.name}</span>{' '}
                              <span className="text-[var(--zd-text-muted)]">
                                • Bin <strong className="text-[var(--zd-text)]">{eq.bin_location}</strong>{' '}
                                • Qty {eq.qty_on_hand}
                              </span>
                            </div>
                            <div className="flex items-center gap-2.5">
                              <span className="font-bold text-[var(--zd-text)] tabular-nums">
                                {formatUsd(eq.price_usd)}
                              </span>
                              <button
                                onClick={() => addToCart(eq)}
                                className="min-h-[34px] px-3 py-1 rounded-md bg-[var(--zd-green)] hover:bg-[var(--zd-green-hover)] text-white font-semibold cursor-pointer"
                              >
                                + Add
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )
            })
          )}
        </div>

        {/* Desktop Right Sticky Cart */}
        <div className="hidden lg:block lg:col-span-5 xl:col-span-4 bg-[var(--zd-surface)] rounded-2xl border border-[var(--zd-border)] shadow-sm p-4 sticky top-[86px]">
          <div className="flex items-center justify-between border-b border-[var(--zd-border)] pb-3 mb-4">
            <h2
              className="font-extrabold text-[22px] tracking-[0.02em] uppercase text-[var(--zd-text)] flex items-center gap-2 leading-none"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              <ShoppingCart className="w-5 h-5 text-[var(--zd-red)]" />
              Counter Sale
            </h2>
            <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-[var(--zd-chip-bg)] text-[var(--zd-chip-text)]">
              {totalCartItems} items
            </span>
          </div>
          {renderCartBody()}
        </div>
      </div>

      {/* Floating Mobile Cart Bar (Pinned right above mobile bottom nav when cart has items!) */}
      {totalCartItems > 0 && (
        <div className="lg:hidden fixed bottom-[64px] md:bottom-4 inset-x-3 z-30 no-print">
          <button
            type="button"
            onClick={() => setShowMobileCart(true)}
            className="w-full max-w-lg mx-auto flex items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-[var(--zd-anchor-bg)] text-white border border-[var(--zd-red)]/50 shadow-2xl cursor-pointer"
          >
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-[var(--zd-red)] flex items-center justify-center font-extrabold text-sm">
                {totalCartItems}
              </div>
              <div className="text-left leading-tight">
                <div className="text-xs text-[#a4aaae] font-medium">View Counter Cart</div>
                <div
                  className="text-[20px] font-extrabold text-white tabular-nums leading-tight"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  {formatLocalCurrency(cartTotalUsd, currency, rates)}
                </div>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--zd-green)] text-white text-xs font-bold">
              Checkout
              <ArrowRight className="w-4 h-4" />
            </span>
          </button>
        </div>
      )}

      {/* Mobile Full-Height Slide-Up Checkout Sheet */}
      {showMobileCart && (
        <div className="lg:hidden fixed inset-0 z-50 bg-black/70 flex items-end">
          <div className="bg-[var(--zd-surface)] border-t border-[var(--zd-border)] rounded-t-2xl w-full max-h-[90vh] flex flex-col">
            <div className="px-4 py-3.5 border-b border-[var(--zd-border)] flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <ShoppingCart className="w-5 h-5 text-[var(--zd-red)]" />
                <h2
                  className="font-extrabold text-[22px] uppercase tracking-wide text-[var(--zd-text)] leading-none"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  Counter Sale ({totalCartItems})
                </h2>
              </div>
              <button
                onClick={() => setShowMobileCart(false)}
                className="p-2 rounded-lg text-[var(--zd-text-muted)] hover:text-[var(--zd-text)] hover:bg-[var(--zd-surface-alt)] cursor-pointer"
                aria-label="Close Cart"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="overflow-y-auto p-4 pb-8">{renderCartBody()}</div>
          </div>
        </div>
      )}

      {/* Recent Shift Receipts Drawer */}
      {showReceiptsDrawer && (
        <div className="fixed inset-0 z-50 bg-black/65 flex justify-end">
          <div className="bg-[var(--zd-surface)] border-l border-[var(--zd-border)] w-full max-w-md h-full flex flex-col">
            <div className="p-4 border-b border-[var(--zd-border)] flex items-center justify-between">
              <div>
                <h3
                  className="font-extrabold text-[22px] uppercase tracking-wide text-[var(--zd-text)] leading-none"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  Recent Counter Receipts
                </h3>
                <p className="text-xs text-[var(--zd-text-muted)] mt-0.5">
                  Re-send WhatsApp receipts or reprint anytime
                </p>
              </div>
              <button
                onClick={() => setShowReceiptsDrawer(false)}
                className="p-2 rounded-lg text-[var(--zd-text-muted)] hover:text-[var(--zd-text)] hover:bg-[var(--zd-surface-alt)] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
              {recentSales.length === 0 ? (
                <p className="text-xs text-[var(--zd-text-muted)] text-center py-10">
                  No sales recorded yet.
                </p>
              ) : (
                recentSales.map((s) => (
                  <div
                    key={s.id}
                    className="p-3 rounded-xl bg-[var(--zd-input)] border border-[var(--zd-border)] space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div
                          className="text-xs font-bold text-[var(--zd-text)] truncate"
                          style={{ fontFamily: 'var(--font-mono)' }}
                        >
                          {s.receipt_number}
                        </div>
                        <div className="text-[11px] text-[var(--zd-text-secondary)]">
                          {s.customer_name || 'Walk-in'} •{' '}
                          {PAYMENT_LABELS[s.payment_method] || s.payment_method}
                        </div>
                        <div className="text-[10.5px] text-[var(--zd-text-muted)]">
                          {new Date(s.sold_at).toLocaleString()}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-sm font-bold text-[var(--zd-text)] tabular-nums">
                          {formatUsd(s.total_usd)}
                        </div>
                        {s.currency_paid !== 'USD' && (
                          <div className="text-[11px] text-[var(--zd-text-muted)] tabular-nums">
                            {s.currency_paid} {parseFloat(s.total_paid_local).toFixed(2)}
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 pt-1">
                      <a
                        href={buildReceiptWhatsAppUrl(s)}
                        target="_blank"
                        rel="noreferrer"
                        className="flex-1 inline-flex items-center justify-center gap-1.5 min-h-[38px] py-1.5 rounded-lg bg-[var(--zd-green)] hover:bg-[var(--zd-green-hover)] text-white text-xs font-semibold"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        WhatsApp
                      </a>
                      <button
                        onClick={() => {
                          setShowReceiptsDrawer(false)
                          setCompletedSale(s)
                        }}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 min-h-[38px] py-1.5 rounded-lg bg-[var(--zd-surface)] border border-[var(--zd-border)] hover:border-[var(--zd-border-strong)] text-[var(--zd-text)] text-xs font-semibold cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        View / Print
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Digital Receipt Modal */}
      {completedSale && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="bg-white text-slate-900 rounded-2xl max-w-md w-full p-5 sm:p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-2 text-emerald-700">
                <CheckCircle2 className="w-6 h-6 shrink-0" />
                <div>
                  <h3 className="font-bold text-lg text-slate-900">Sale Recorded</h3>
                  <p className="text-xs text-slate-500">
                    Receipt #{completedSale.receipt_number}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setCompletedSale(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 no-print cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="border-y border-dashed border-slate-300 py-3 space-y-1.5 text-sm">
              {completedSale.items.map((item, idx) => (
                <div key={idx} className="flex justify-between gap-2">
                  <span>
                    {item.quantity}× {item.part_name}
                  </span>
                  <span className="font-semibold tabular-nums shrink-0">
                    {formatUsd(parseFloat(item.unit_price_usd) * item.quantity)}
                  </span>
                </div>
              ))}
            </div>

            <div className="space-y-1 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-500">Payment Method</span>
                <span className="font-semibold">
                  {PAYMENT_LABELS[completedSale.payment_method] || completedSale.payment_method}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Total (USD)</span>
                <span className="font-bold tabular-nums">{formatUsd(completedSale.total_usd)}</span>
              </div>
              {completedSale.currency_paid !== 'USD' && (
                <div className="flex justify-between text-slate-900 font-bold tabular-nums">
                  <span>Paid ({completedSale.currency_paid})</span>
                  <span>
                    {completedSale.currency_paid}{' '}
                    {parseFloat(completedSale.total_paid_local).toFixed(2)}
                  </span>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-2 no-print">
              <a
                href={buildReceiptWhatsAppUrl(completedSale)}
                target="_blank"
                rel="noreferrer"
                className="flex items-center justify-center gap-1.5 min-h-[44px] py-2.5 px-3 rounded-xl bg-[#20a66b] hover:bg-[#178a58] text-white text-xs font-bold transition-colors"
              >
                <MessageCircle className="w-4 h-4" />
                Send on WhatsApp
              </a>
              <button
                onClick={() => window.print()}
                className="flex items-center justify-center gap-1.5 min-h-[44px] py-2.5 px-3 rounded-xl bg-[#101214] hover:bg-slate-800 text-white text-xs font-bold transition-colors cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                Print Receipt
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Quick Missed Sale Logger Modal */}
      {showMissedModal && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-end sm:items-center justify-center sm:p-4">
          <div className="bg-[var(--zd-surface)] border border-[var(--zd-border)] rounded-t-2xl sm:rounded-2xl max-w-md w-full p-5 sm:p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3
                  className="font-extrabold text-[22px] uppercase tracking-wide text-[var(--zd-text)] leading-none"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  Log Missed Demand
                </h3>
                <p className="text-xs text-[var(--zd-text-muted)] mt-1">
                  Record requested parts not in stock to guide the next order.
                </p>
              </div>
              <button
                onClick={() => setShowMissedModal(false)}
                className="p-2 text-[var(--zd-text-muted)] hover:text-[var(--zd-text)] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleLogMissed} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-[var(--zd-text-secondary)] mb-1">
                  Vehicle (Make, Model, Year / Chassis)
                </label>
                <input
                  type="text"
                  required
                  value={missedVehicle}
                  onChange={(e) => setMissedVehicle(e.target.value)}
                  placeholder="e.g. Honda Fit GP5 2016"
                  className="w-full px-3 py-2.5 rounded-lg bg-[var(--zd-input)] border border-[var(--zd-border)] text-[var(--zd-text)] placeholder-[var(--zd-text-muted)] text-base sm:text-sm focus:outline-none focus:border-[var(--zd-red)]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[var(--zd-text-secondary)] mb-1">
                  Part Requested
                </label>
                <input
                  type="text"
                  required
                  value={missedPart}
                  onChange={(e) => setMissedPart(e.target.value)}
                  placeholder="e.g. Inverter Coolant Pump"
                  className="w-full px-3 py-2.5 rounded-lg bg-[var(--zd-input)] border border-[var(--zd-border)] text-[var(--zd-text)] placeholder-[var(--zd-text-muted)] text-base sm:text-sm focus:outline-none focus:border-[var(--zd-red)]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[var(--zd-text-secondary)] mb-1">
                  Customer WhatsApp (Optional — for restock callback)
                </label>
                <input
                  type="tel"
                  value={missedPhone}
                  onChange={(e) => setMissedPhone(e.target.value)}
                  placeholder="e.g. +263 77 212 3456"
                  className="w-full px-3 py-2.5 rounded-lg bg-[var(--zd-input)] border border-[var(--zd-border)] text-[var(--zd-text)] placeholder-[var(--zd-text-muted)] text-base sm:text-sm focus:outline-none focus:border-[var(--zd-red)]"
                />
              </div>
              <button
                type="submit"
                className="w-full min-h-[46px] py-2.5 rounded-xl bg-[var(--zd-red)] hover:bg-[var(--zd-red-hover)] text-white font-bold text-sm cursor-pointer"
              >
                Save Missed Demand
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
