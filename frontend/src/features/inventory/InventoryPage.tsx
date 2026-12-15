import React, { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { DollarSign, PackagePlus, Plus, RefreshCw, Save, Search, X } from 'lucide-react'
import { createPartApi, updateExchangeRatesApi } from '../../api/client'
import { useAuth } from '../../context/AuthContext'
import { db } from '../../db/database'
import { adjustOfflineStock } from '../../db/syncEngine'
import { formatUsd, getRate } from '../../utils/currency'

export function InventoryPage() {
  const { triggerSync } = useAuth()
  const parts = useLiveQuery(() => db.parts.toArray(), []) ?? []
  const vehicles = useLiveQuery(() => db.vehicles.toArray(), []) ?? []
  const rates = useLiveQuery(() => db.exchangeRates.toArray(), []) ?? []

  const [query, setQuery] = useState('')
  const [zigRate, setZigRate] = useState('')
  const [zarRate, setZarRate] = useState('')
  const [fxSaving, setFxSaving] = useState(false)
  const [fxMsg, setFxMsg] = useState<string | null>(null)

  const [showAddModal, setShowAddModal] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [savingPart, setSavingPart] = useState(false)
  const [newPart, setNewPart] = useState({
    sku: '',
    name: '',
    category: 'Filters',
    brand: '',
    oem_number: '',
    image_url: '/images/parts/oil-filter.jpg',
    bin_location: 'A-01',
    qty_on_hand: 10,
    reorder_level: 3,
    cost_usd: '10.00',
    price_usd: '18.00',
    min_price_usd: '15.00',
    vehicle_ids: [] as string[],
  })

  const currentZig = zigRate || getRate(rates, 'ZiG').toFixed(2)
  const currentZar = zarRate || getRate(rates, 'ZAR').toFixed(2)

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return parts
      .filter((p) => !p.deleted_at)
      .filter((p) => {
        if (!q) return true
        return `${p.sku} ${p.name} ${p.brand} ${p.category} ${p.bin_location} ${p.oem_number ?? ''}`
          .toLowerCase()
          .includes(q)
      })
      .sort((a, b) => a.qty_on_hand - b.qty_on_hand)
  }, [parts, query])

  const handleSaveRates = async (e: React.FormEvent) => {
    e.preventDefault()
    setFxSaving(true)
    setFxMsg(null)
    try {
      await updateExchangeRatesApi([
        { currency_code: 'ZiG', rate_to_usd: parseFloat(currentZig).toFixed(4) },
        { currency_code: 'ZAR', rate_to_usd: parseFloat(currentZar).toFixed(4) },
      ])
      await triggerSync(false)
      setFxMsg('Daily exchange rates updated across Counter POS and Storefront.')
      window.setTimeout(() => setFxMsg(null), 4000)
    } catch (err) {
      setFxMsg(err instanceof Error ? err.message : 'Failed to update rates')
    } finally {
      setFxSaving(false)
    }
  }

  const handleQuickAdjust = async (partId: string, delta: number) => {
    await adjustOfflineStock(partId, delta, delta > 0 ? 'Quick Restock' : 'Manual Count Adj')
  }

  const handleCreatePart = async (e: React.FormEvent) => {
    e.preventDefault()
    setFormError(null)
    setSavingPart(true)
    try {
      await createPartApi({
        sku: newPart.sku,
        name: newPart.name,
        category: newPart.category,
        brand: newPart.brand,
        oem_number: newPart.oem_number || null,
        image_url: newPart.image_url || null,
        bin_location: newPart.bin_location,
        qty_on_hand: Number(newPart.qty_on_hand),
        reorder_level: Number(newPart.reorder_level),
        cost_usd: Number(newPart.cost_usd).toFixed(2),
        price_usd: Number(newPart.price_usd).toFixed(2),
        min_price_usd: Number(newPart.min_price_usd).toFixed(2),
        fitments: newPart.vehicle_ids.map((vid) => ({ vehicle_id: vid })),
      })
      await triggerSync(false)
      setShowAddModal(false)
      setNewPart({
        sku: '',
        name: '',
        category: 'Filters',
        brand: '',
        oem_number: '',
        image_url: '/images/parts/oil-filter.jpg',
        bin_location: 'A-01',
        qty_on_hand: 10,
        reorder_level: 3,
        cost_usd: '10.00',
        price_usd: '18.00',
        min_price_usd: '15.00',
        vehicle_ids: [],
      })
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to create part')
    } finally {
      setSavingPart(false)
    }
  }

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Daily Multi-Currency Exchange Rate Manager */}
      <form
        onSubmit={handleSaveRates}
        className="bg-[var(--zd-anchor-bg)] text-[var(--zd-anchor-text)] border border-white/12 rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-sm"
        style={{
          backgroundImage:
            'radial-gradient(ellipse at 10% 0%, rgba(237, 68, 59, 0.16), transparent 45%)',
        }}
      >
        <div>
          <h2
            className="font-extrabold text-[22px] sm:text-[24px] uppercase tracking-[0.02em] text-white flex items-center gap-2 leading-none"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            <DollarSign className="w-5 h-5 text-[#ed443b] shrink-0" />
            Daily Exchange Rates (USD Base)
          </h2>
          <p className="text-xs text-[var(--zd-anchor-muted)] mt-1">
            Update once in the morning — instantly recalculates every price at the counter and storefront.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2.5">
          <div className="flex items-center justify-between gap-1.5 bg-white/6 px-2.5 sm:px-3 py-2 rounded-xl border border-white/12">
            <span className="text-[11px] text-[#a4aaae] font-medium whitespace-nowrap">1 USD =</span>
            <input
              type="number"
              inputMode="decimal"
              step="0.01"
              value={currentZig}
              onChange={(e) => setZigRate(e.target.value)}
              className="w-16 sm:w-20 bg-[#101214] text-white font-bold text-base sm:text-sm px-2 py-1 rounded border border-white/15 text-right tabular-nums focus:outline-none focus:border-[#ed443b]"
            />
            <span className="text-xs font-bold text-[#ed443b]">ZiG</span>
          </div>

          <div className="flex items-center justify-between gap-1.5 bg-white/6 px-2.5 sm:px-3 py-2 rounded-xl border border-white/12">
            <span className="text-[11px] text-[#a4aaae] font-medium whitespace-nowrap">1 USD =</span>
            <input
              type="number"
              inputMode="decimal"
              step="0.01"
              value={currentZar}
              onChange={(e) => setZarRate(e.target.value)}
              className="w-16 sm:w-20 bg-[#101214] text-white font-bold text-base sm:text-sm px-2 py-1 rounded border border-white/15 text-right tabular-nums focus:outline-none focus:border-[#ed443b]"
            />
            <span className="text-xs font-bold text-[#ed443b]">ZAR</span>
          </div>

          <button
            type="submit"
            disabled={fxSaving}
            className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2.5 rounded-xl bg-[var(--zd-red)] hover:bg-[var(--zd-red-hover)] text-white font-bold text-xs transition-colors cursor-pointer"
          >
            {fxSaving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            Update Rates
          </button>
        </div>
      </form>

      {fxMsg && (
        <div className="p-3 rounded-xl bg-[var(--zd-green)]/12 border border-[var(--zd-green)]/40 text-[var(--zd-stock-in-text)] text-xs font-medium">
          {fxMsg}
        </div>
      )}

      {/* Inventory Toolbar */}
      <div className="flex flex-col sm:flex-row gap-2.5 sm:gap-3 justify-between">
        <div className="relative flex-1 sm:max-w-md">
          <Search className="w-4 h-4 text-[var(--zd-text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter SKU, name, brand, shelf bin..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[var(--zd-surface)] border border-[var(--zd-border)] text-[var(--zd-text)] placeholder-[var(--zd-text-muted)] text-base sm:text-sm focus:outline-none focus:border-[var(--zd-red)]"
          />
        </div>
        <button
          onClick={() => setShowAddModal(true)}
          className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl bg-[var(--zd-red)] hover:bg-[var(--zd-red-hover)] text-white font-bold text-sm cursor-pointer shadow-xs"
        >
          <PackagePlus className="w-4 h-4" />
          Add New Spare Part
        </button>
      </div>

      {/* Mobile Card List (Zero Horizontal Scrolling on Phones!) */}
      <div className="md:hidden space-y-2.5">
        {filtered.map((p) => {
          const cost = parseFloat(p.cost_usd || '0')
          const sell = parseFloat(p.price_usd)
          const marginPct = sell > 0 ? (((sell - cost) / sell) * 100).toFixed(0) : '0'
          const isLow = p.qty_on_hand <= p.reorder_level

          return (
            <div
              key={p.id}
              className="bg-[var(--zd-surface)] rounded-2xl border border-[var(--zd-border)] p-3.5 shadow-xs space-y-3"
            >
              <div className="flex items-start justify-between gap-2.5">
                <div className="flex items-start gap-2.5 min-w-0">
                  {p.image_url && (
                    <img
                      src={p.image_url}
                      alt={p.name}
                      loading="lazy"
                      className="w-12 h-12 rounded-lg bg-[var(--zd-image-tray)] border border-[var(--zd-border)] object-contain p-1 shrink-0"
                    />
                  )}
                  <div className="min-w-0">
                    <div className="font-bold text-sm text-[var(--zd-text)] leading-snug">
                      {p.name}
                    </div>
                    <div
                      className="text-[11px] text-[var(--zd-text-muted)] mt-0.5 truncate"
                      style={{ fontFamily: 'var(--font-mono)' }}
                    >
                      {p.sku} • {p.brand}
                    </div>
                  </div>
                </div>
                <span
                  className={`shrink-0 font-extrabold text-xs px-2.5 py-1 rounded-lg tabular-nums ${
                    p.qty_on_hand <= 0
                      ? 'bg-[var(--zd-red)]/15 text-[var(--zd-stock-out-text)]'
                      : isLow
                      ? 'bg-amber-500/20 text-[var(--zd-stock-low-text)]'
                      : 'bg-[var(--zd-chip-bg)] text-[var(--zd-text)]'
                  }`}
                >
                  Qty: {p.qty_on_hand}
                </span>
              </div>

              <div className="grid grid-cols-4 gap-1.5 text-center">
                <div className="rounded-lg bg-[var(--zd-input)] border border-[var(--zd-border)] py-1.5 px-1">
                  <div className="text-[10px] text-[var(--zd-text-muted)] uppercase">Bin</div>
                  <div
                    className="text-xs font-bold text-[var(--zd-text)] mt-0.5"
                    style={{ fontFamily: 'var(--font-mono)' }}
                  >
                    {p.bin_location}
                  </div>
                </div>
                <div className="rounded-lg bg-[var(--zd-input)] border border-[var(--zd-border)] py-1.5 px-1">
                  <div className="text-[10px] text-[var(--zd-text-muted)] uppercase">Cost</div>
                  <div className="text-xs font-semibold text-[var(--zd-text-secondary)] mt-0.5 tabular-nums">
                    {p.cost_usd ? formatUsd(p.cost_usd) : '—'}
                  </div>
                </div>
                <div className="rounded-lg bg-[var(--zd-input)] border border-[var(--zd-border)] py-1.5 px-1">
                  <div className="text-[10px] text-[var(--zd-text-muted)] uppercase">Sell</div>
                  <div className="text-xs font-bold text-[var(--zd-text)] mt-0.5 tabular-nums">
                    {formatUsd(p.price_usd)}
                  </div>
                </div>
                <div className="rounded-lg bg-[var(--zd-input)] border border-[var(--zd-border)] py-1.5 px-1">
                  <div className="text-[10px] text-[var(--zd-text-muted)] uppercase">Margin</div>
                  <div className="text-xs font-bold text-[var(--zd-stock-in-text)] mt-0.5 tabular-nums">
                    {marginPct}%
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-1">
                <span className="text-[11px] text-[var(--zd-stock-low-text)] font-semibold tabular-nums">
                  Min Guard: {formatUsd(p.min_price_usd)}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => void handleQuickAdjust(p.id, 5)}
                    className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-[var(--zd-green)]/12 hover:bg-[var(--zd-green)]/22 text-[var(--zd-stock-in-text)] border border-[var(--zd-green)]/35 text-xs font-bold cursor-pointer"
                  >
                    +5 Stock
                  </button>
                  <button
                    onClick={() => void handleQuickAdjust(p.id, 10)}
                    className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-[var(--zd-green)]/12 hover:bg-[var(--zd-green)]/22 text-[var(--zd-stock-in-text)] border border-[var(--zd-green)]/35 text-xs font-bold cursor-pointer"
                  >
                    +10 Stock
                  </button>
                </div>
              </div>
            </div>
          )
        })}
      </div>

      {/* Desktop Inventory Table */}
      <div className="hidden md:block bg-[var(--zd-surface)] rounded-2xl border border-[var(--zd-border)] shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-[var(--zd-table-head)] border-b border-[var(--zd-border)] text-[11px] uppercase tracking-wider text-[var(--zd-text-muted)]">
              <tr>
                <th className="px-4 py-3.5">Part / SKU</th>
                <th className="px-4 py-3.5">Bin</th>
                <th className="px-4 py-3.5 text-right">Landed Cost</th>
                <th className="px-4 py-3.5 text-right">Sell USD</th>
                <th className="px-4 py-3.5 text-right">Min Guard</th>
                <th className="px-4 py-3.5 text-right">Margin</th>
                <th className="px-4 py-3.5 text-center">Stock &amp; Quick Restock</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--zd-border)]">
              {filtered.map((p) => {
                const cost = parseFloat(p.cost_usd || '0')
                const sell = parseFloat(p.price_usd)
                const marginPct = sell > 0 ? (((sell - cost) / sell) * 100).toFixed(0) : '0'
                const isLow = p.qty_on_hand <= p.reorder_level

                return (
                  <tr
                    key={p.id}
                    className="hover:bg-[var(--zd-row-hover)] transition-colors"
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        {p.image_url && (
                          <img
                            src={p.image_url}
                            alt={p.name}
                            loading="lazy"
                            className="w-10 h-10 rounded-lg bg-[var(--zd-image-tray)] border border-[var(--zd-border)] object-contain p-1 shrink-0"
                          />
                        )}
                        <div>
                          <div className="font-semibold text-[var(--zd-text)]">{p.name}</div>
                          <div
                            className="text-[11px] text-[var(--zd-text-muted)]"
                            style={{ fontFamily: 'var(--font-mono)' }}
                          >
                            {p.sku} • {p.brand} • {p.category}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className="px-2 py-0.5 rounded bg-[var(--zd-chip-bg)] text-[var(--zd-chip-text)] text-xs font-bold"
                        style={{ fontFamily: 'var(--font-mono)' }}
                      >
                        {p.bin_location}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right text-[var(--zd-text-muted)] tabular-nums">
                      {p.cost_usd ? formatUsd(p.cost_usd) : '—'}
                    </td>
                    <td className="px-4 py-3 text-right font-bold text-[var(--zd-text)] tabular-nums">
                      {formatUsd(p.price_usd)}
                    </td>
                    <td className="px-4 py-3 text-right text-xs text-[var(--zd-stock-low-text)] font-semibold tabular-nums">
                      {formatUsd(p.min_price_usd)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-[var(--zd-green)]/15 text-[var(--zd-stock-in-text)] tabular-nums">
                        {marginPct}%
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-center gap-1.5">
                        <span
                          className={`min-w-9 text-center font-extrabold text-sm px-2 py-0.5 rounded-lg tabular-nums ${
                            p.qty_on_hand <= 0
                              ? 'bg-[var(--zd-red)]/15 text-[var(--zd-stock-out-text)]'
                              : isLow
                              ? 'bg-amber-500/20 text-[var(--zd-stock-low-text)]'
                              : 'bg-[var(--zd-chip-bg)] text-[var(--zd-text)]'
                          }`}
                        >
                          {p.qty_on_hand}
                        </span>
                        <button
                          onClick={() => void handleQuickAdjust(p.id, 5)}
                          className="px-2 py-1 rounded-lg bg-[var(--zd-green)]/12 hover:bg-[var(--zd-green)]/22 text-[var(--zd-stock-in-text)] border border-[var(--zd-green)]/35 text-xs font-bold cursor-pointer"
                          title="Add 5 units"
                        >
                          +5
                        </button>
                        <button
                          onClick={() => void handleQuickAdjust(p.id, 10)}
                          className="px-2 py-1 rounded-lg bg-[var(--zd-green)]/12 hover:bg-[var(--zd-green)]/22 text-[var(--zd-stock-in-text)] border border-[var(--zd-green)]/35 text-xs font-bold cursor-pointer"
                          title="Add 10 units"
                        >
                          +10
                        </button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add New Part Modal (Bottom Sheet on Mobile, Centered Dialog on Desktop) */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-end sm:items-center justify-center sm:p-4">
          <div className="bg-[var(--zd-surface)] border border-[var(--zd-border)] rounded-t-2xl sm:rounded-2xl max-w-lg w-full p-5 sm:p-6 shadow-2xl max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h3
                className="font-extrabold text-[24px] uppercase tracking-wide text-[var(--zd-text)] leading-none"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                Add New Spare Part
              </h3>
              <button
                onClick={() => setShowAddModal(false)}
                className="p-2 text-[var(--zd-text-muted)] hover:text-[var(--zd-text)] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {formError && (
              <div className="mb-3 p-2.5 rounded-lg bg-[var(--zd-red)]/12 border border-[var(--zd-red)]/40 text-[var(--zd-stock-out-text)] text-xs font-medium">
                {formError}
              </div>
            )}

            <form onSubmit={handleCreatePart} className="space-y-3 text-sm pb-4 sm:pb-0">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[var(--zd-text-secondary)] mb-1">
                    SKU
                  </label>
                  <input
                    required
                    value={newPart.sku}
                    onChange={(e) => setNewPart({ ...newPart, sku: e.target.value })}
                    placeholder="e.g. DEN-OF-100"
                    className="w-full px-3 py-2.5 rounded-lg bg-[var(--zd-input)] border border-[var(--zd-border)] text-[var(--zd-text)] placeholder-[var(--zd-text-muted)] text-base sm:text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[var(--zd-text-secondary)] mb-1">
                    Brand
                  </label>
                  <input
                    required
                    value={newPart.brand}
                    onChange={(e) => setNewPart({ ...newPart, brand: e.target.value })}
                    placeholder="e.g. Denso"
                    className="w-full px-3 py-2.5 rounded-lg bg-[var(--zd-input)] border border-[var(--zd-border)] text-[var(--zd-text)] placeholder-[var(--zd-text-muted)] text-base sm:text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--zd-text-secondary)] mb-1">
                  Part Name
                </label>
                <input
                  required
                  value={newPart.name}
                  onChange={(e) => setNewPart({ ...newPart, name: e.target.value })}
                  placeholder="e.g. Front Brake Disc Pair"
                  className="w-full px-3 py-2.5 rounded-lg bg-[var(--zd-input)] border border-[var(--zd-border)] text-[var(--zd-text)] placeholder-[var(--zd-text-muted)] text-base sm:text-sm"
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div className="col-span-2 sm:col-span-1">
                  <label className="block text-xs font-semibold text-[var(--zd-text-secondary)] mb-1">
                    Category
                  </label>
                  <select
                    value={newPart.category}
                    onChange={(e) => setNewPart({ ...newPart, category: e.target.value })}
                    className="w-full px-2.5 py-2.5 rounded-lg bg-[var(--zd-input)] border border-[var(--zd-border)] text-[var(--zd-text)] text-base sm:text-sm"
                  >
                    <option>Filters</option>
                    <option>Brakes</option>
                    <option>Suspension</option>
                    <option>Ignition</option>
                    <option>Drivetrain</option>
                    <option>Belts & Cooling</option>
                    <option>Oils & Fluids</option>
                    <option>Accessories</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[var(--zd-text-secondary)] mb-1">
                    OEM #
                  </label>
                  <input
                    value={newPart.oem_number}
                    onChange={(e) => setNewPart({ ...newPart, oem_number: e.target.value })}
                    placeholder="Optional"
                    className="w-full px-3 py-2.5 rounded-lg bg-[var(--zd-input)] border border-[var(--zd-border)] text-[var(--zd-text)] placeholder-[var(--zd-text-muted)] text-base sm:text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[var(--zd-text-secondary)] mb-1">
                    Bin / Shelf
                  </label>
                  <input
                    required
                    value={newPart.bin_location}
                    onChange={(e) => setNewPart({ ...newPart, bin_location: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-lg bg-[var(--zd-input)] border border-[var(--zd-border)] text-[var(--zd-text)] text-base sm:text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-[var(--zd-text-secondary)] mb-1">
                    Cost ($)
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    required
                    value={newPart.cost_usd}
                    onChange={(e) => setNewPart({ ...newPart, cost_usd: e.target.value })}
                    className="w-full px-2.5 py-2.5 rounded-lg bg-[var(--zd-input)] border border-[var(--zd-border)] text-[var(--zd-text)] text-base sm:text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[var(--zd-text-secondary)] mb-1">
                    Sell ($)
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    required
                    value={newPart.price_usd}
                    onChange={(e) => setNewPart({ ...newPart, price_usd: e.target.value })}
                    className="w-full px-2.5 py-2.5 rounded-lg bg-[var(--zd-input)] border border-[var(--zd-border)] text-[var(--zd-text)] text-base sm:text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[var(--zd-text-secondary)] mb-1">
                    Min ($)
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    required
                    value={newPart.min_price_usd}
                    onChange={(e) => setNewPart({ ...newPart, min_price_usd: e.target.value })}
                    className="w-full px-2.5 py-2.5 rounded-lg bg-[var(--zd-input)] border border-[var(--zd-border)] text-[var(--zd-text)] text-base sm:text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[var(--zd-text-secondary)] mb-1">
                    Opening Qty
                  </label>
                  <input
                    type="number"
                    inputMode="numeric"
                    min="0"
                    required
                    value={newPart.qty_on_hand}
                    onChange={(e) =>
                      setNewPart({ ...newPart, qty_on_hand: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2.5 rounded-lg bg-[var(--zd-input)] border border-[var(--zd-border)] text-[var(--zd-text)] text-base sm:text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[var(--zd-text-secondary)] mb-1">
                    Low-Stock Alert At
                  </label>
                  <input
                    type="number"
                    inputMode="numeric"
                    min="0"
                    required
                    value={newPart.reorder_level}
                    onChange={(e) =>
                      setNewPart({ ...newPart, reorder_level: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2.5 rounded-lg bg-[var(--zd-input)] border border-[var(--zd-border)] text-[var(--zd-text)] text-base sm:text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--zd-text-secondary)] mb-1">
                  Product Image (Preset or Custom URL)
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <select
                    value={newPart.image_url}
                    onChange={(e) => setNewPart({ ...newPart, image_url: e.target.value })}
                    className="w-full px-2.5 py-2.5 rounded-lg bg-[var(--zd-input)] border border-[var(--zd-border)] text-[var(--zd-text)] text-base sm:text-xs"
                  >
                    <option value="/images/parts/oil-filter.jpg">Oil Filter</option>
                    <option value="/images/parts/fuel-filter.jpg">Fuel / Air Filter</option>
                    <option value="/images/parts/brake-pads.jpg">Brake Pads</option>
                    <option value="/images/parts/shock-absorber.jpg">Shock Absorber</option>
                    <option value="/images/parts/suspension-arm.jpg">Control Arm / Ball Joint</option>
                    <option value="/images/parts/spark-plug-coil.jpg">Spark Plug / Ignition Coil</option>
                    <option value="/images/parts/cv-joint.jpg">CV Joint / Wheel Hub</option>
                    <option value="/images/parts/clutch-kit.jpg">Clutch Kit</option>
                    <option value="/images/parts/belt-pump.jpg">Fan Belt / Water Pump</option>
                    <option value="/images/parts/engine-oil.jpg">5L Engine Oil</option>
                    <option value="/images/parts/wiper-blades.jpg">Wiper Blades</option>
                  </select>
                  <input
                    type="text"
                    value={newPart.image_url}
                    onChange={(e) => setNewPart({ ...newPart, image_url: e.target.value })}
                    placeholder="Or paste https://... image URL"
                    className="w-full px-2.5 py-2.5 rounded-lg bg-[var(--zd-input)] border border-[var(--zd-border)] text-[var(--zd-text)] placeholder-[var(--zd-text-muted)] text-base sm:text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--zd-text-secondary)] mb-1">
                  Compatible Vehicles
                </label>
                <div className="max-h-36 overflow-y-auto bg-[var(--zd-input)] border border-[var(--zd-border)] rounded-lg p-2.5 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-[var(--zd-text-secondary)]">
                  {vehicles.map((v) => {
                    const checked = newPart.vehicle_ids.includes(v.id)
                    return (
                      <label key={v.id} className="flex items-center gap-2 py-0.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            const next = e.target.checked
                              ? [...newPart.vehicle_ids, v.id]
                              : newPart.vehicle_ids.filter((id) => id !== v.id)
                            setNewPart({ ...newPart, vehicle_ids: next })
                          }}
                          className="accent-[var(--zd-red)] w-4 h-4"
                        />
                        <span>
                          {v.make} {v.model} {v.chassis_code ? `(${v.chassis_code})` : ''}
                        </span>
                      </label>
                    )
                  })}
                </div>
              </div>

              <button
                type="submit"
                disabled={savingPart}
                className="w-full min-h-[46px] py-2.5 rounded-xl bg-[var(--zd-red)] hover:bg-[var(--zd-red-hover)] text-white font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                {savingPart ? 'Saving...' : 'Save Part to Inventory'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
