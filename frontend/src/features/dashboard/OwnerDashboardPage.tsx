import { useEffect, useState } from 'react'
import {
  AlertTriangle,
  DollarSign,
  Flame,
  Package,
  Receipt,
  RefreshCw,
  TrendingUp,
  Wallet,
} from 'lucide-react'
import { fetchDashboardSummary } from '../../api/client'
import type { DashboardSummary } from '../../types/models'
import { formatUsd, PAYMENT_LABELS } from '../../utils/currency'

type RangeOption = 'today' | 'week' | 'month' | 'all'

export function OwnerDashboardPage() {
  const [range, setRange] = useState<RangeOption>('all')
  const [summary, setSummary] = useState<DashboardSummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = (selectedRange: RangeOption) => {
    setLoading(true)
    setError(null)
    fetchDashboardSummary(selectedRange)
      .then(setSummary)
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load dashboard'))
      .finally(() => setLoading(false))
  }

  useEffect(() => {
    load(range)
  }, [range])

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Header + Full-Width Mobile Time Range Picker */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--zd-red)]">
            Executive Overview
          </span>
          <h1
            className="text-[28px] sm:text-[32px] font-extrabold uppercase tracking-[0.015em] text-[var(--zd-text)] leading-none mt-1"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Owner Cash-Up &amp; Profit Control
          </h1>
          <p className="text-xs text-[var(--zd-text-muted)] mt-1">
            Live revenue, gross profit margins, payment split, and customer demand intelligence.
          </p>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <div className="grid grid-cols-4 sm:inline-flex flex-1 sm:flex-none bg-[var(--zd-surface)] border border-[var(--zd-border)] rounded-xl p-1">
            {(
              [
                ['today', 'Today'],
                ['week', '7 Days'],
                ['month', '30 Days'],
                ['all', 'All'],
              ] as Array<[RangeOption, string]>
            ).map(([val, label]) => (
              <button
                key={val}
                onClick={() => setRange(val)}
                className={`min-h-[38px] px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  range === val
                    ? 'bg-[var(--zd-red)] text-white'
                    : 'text-[var(--zd-text-muted)] hover:bg-[var(--zd-surface-alt)] hover:text-[var(--zd-text)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <button
            onClick={() => load(range)}
            className="min-w-[42px] min-h-[42px] flex items-center justify-center rounded-xl bg-[var(--zd-surface)] border border-[var(--zd-border)] hover:border-[var(--zd-border-strong)] text-[var(--zd-text-secondary)] cursor-pointer shrink-0"
            title="Refresh"
            aria-label="Refresh dashboard"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-[var(--zd-red)]/12 border border-[var(--zd-red)]/40 text-[var(--zd-stock-out-text)] text-sm font-medium">
          {error}
        </div>
      )}

      {summary && (
        <>
          {/* Mobile-First Executive KPI Grid */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div
              className="col-span-2 lg:col-span-1 bg-[var(--zd-anchor-bg)] text-[var(--zd-anchor-text)] border border-[#ed443b]/40 rounded-2xl p-4 shadow-sm"
              style={{
                backgroundImage:
                  'radial-gradient(ellipse at 0% 0%, rgba(237, 68, 59, 0.2), transparent 65%)',
              }}
            >
              <div className="flex items-center justify-between text-xs text-[#c6cbce] font-medium">
                <span>Total Revenue</span>
                <DollarSign className="w-4 h-4 text-[#ed443b]" />
              </div>
              <div
                className="text-[36px] font-extrabold text-white mt-1.5 leading-none tabular-nums"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {formatUsd(summary.total_revenue_usd)}
              </div>
              <div className="text-xs text-[var(--zd-anchor-muted)] mt-2">
                {summary.sales_count} receipts • {summary.items_sold_count} parts sold
              </div>
            </div>

            <div className="bg-[var(--zd-surface)] rounded-2xl border border-[var(--zd-border)] p-3.5 sm:p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs text-[var(--zd-text-muted)] font-medium gap-1">
                <span className="truncate">Gross Profit</span>
                <TrendingUp className="w-4 h-4 text-[var(--zd-green)] shrink-0" />
              </div>
              <div
                className="text-[30px] sm:text-[36px] font-extrabold text-[var(--zd-stock-in-text)] mt-1.5 leading-none tabular-nums"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {formatUsd(summary.estimated_profit_usd)}
              </div>
              <div className="text-[11px] sm:text-xs text-[var(--zd-text-muted)] mt-2">
                Margin:{' '}
                <strong className="text-[var(--zd-text)]">{summary.margin_percent}%</strong>
              </div>
            </div>

            <div className="bg-[var(--zd-surface)] rounded-2xl border border-[var(--zd-border)] p-3.5 sm:p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs text-[var(--zd-text-muted)] font-medium gap-1">
                <span className="truncate">Stock Value</span>
                <Package className="w-4 h-4 text-sky-500 shrink-0" />
              </div>
              <div
                className="text-[30px] sm:text-[36px] font-extrabold text-[var(--zd-text)] mt-1.5 leading-none tabular-nums"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {formatUsd(summary.inventory_value_cost_usd)}
              </div>
              <div className="text-[11px] sm:text-xs text-[var(--zd-text-muted)] mt-2">
                Retail:{' '}
                <strong className="text-[var(--zd-text)]">
                  {formatUsd(summary.inventory_value_retail_usd)}
                </strong>
              </div>
            </div>

            <div className="col-span-2 lg:col-span-1 bg-[var(--zd-surface)] rounded-2xl border border-[var(--zd-border)] p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs text-[var(--zd-text-muted)] font-medium">
                <span>Action Alerts</span>
                <AlertTriangle className="w-4 h-4 text-amber-500" />
              </div>
              <div className="flex items-baseline gap-4 mt-1.5">
                <div>
                  <span
                    className="text-[34px] sm:text-[36px] font-extrabold text-[var(--zd-stock-low-text)] leading-none tabular-nums"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    {summary.low_stock_count}
                  </span>
                  <span className="text-xs text-[var(--zd-text-muted)] ml-1.5">low stock</span>
                </div>
                <div className="text-[var(--zd-border-strong)]">|</div>
                <div>
                  <span
                    className="text-[34px] sm:text-[36px] font-extrabold text-[var(--zd-stock-out-text)] leading-none tabular-nums"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    {summary.missed_sales_count}
                  </span>
                  <span className="text-xs text-[var(--zd-text-muted)] ml-1.5">missed</span>
                </div>
              </div>
              <div className="text-xs text-[var(--zd-text-muted)] mt-2">
                Guides your next restock order
              </div>
            </div>
          </div>

          {/* Middle Grid: Payment Breakdown + Top Missed Demand */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5">
            {/* Payment Method Cash-Up */}
            <div className="bg-[var(--zd-surface)] rounded-2xl border border-[var(--zd-border)] p-4 sm:p-5 shadow-xs space-y-4">
              <h2
                className="font-extrabold text-[22px] uppercase tracking-[0.02em] text-[var(--zd-text)] flex items-center gap-2 leading-none"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                <Wallet className="w-5 h-5 text-[var(--zd-red)] shrink-0" />
                Cash-Up by Payment Channel
              </h2>

              {summary.payment_breakdown.length === 0 ? (
                <p className="text-xs text-[var(--zd-text-muted)] py-6 text-center">
                  No sales recorded in this period.
                </p>
              ) : (
                <div className="space-y-3.5">
                  {summary.payment_breakdown.map((pb) => {
                    const rev = parseFloat(summary.total_revenue_usd) || 1
                    const pct = Math.min(100, Math.round((parseFloat(pb.total_usd) / rev) * 100))
                    return (
                      <div key={pb.payment_method} className="space-y-1.5">
                        <div className="flex justify-between text-xs gap-2">
                          <span className="font-semibold text-[var(--zd-text)] truncate">
                            {PAYMENT_LABELS[pb.payment_method] || pb.payment_method}{' '}
                            <span className="text-[var(--zd-text-muted)] font-normal">
                              ({pb.count})
                            </span>
                          </span>
                          <span className="font-bold text-[var(--zd-text)] tabular-nums shrink-0">
                            {formatUsd(pb.total_usd)}{' '}
                            <span className="text-[var(--zd-text-muted)] font-medium">
                              ({pct}%)
                            </span>
                          </span>
                        </div>
                        <div className="w-full h-2 rounded-full bg-[var(--zd-chip-bg)] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[var(--zd-red)]"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>

            {/* Top Missed Demand Intelligence */}
            <div className="bg-[var(--zd-surface)] rounded-2xl border border-[var(--zd-border)] p-4 sm:p-5 shadow-xs space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2
                  className="font-extrabold text-[22px] uppercase tracking-[0.02em] text-[var(--zd-text)] flex items-center gap-2 leading-none"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  <Flame className="w-5 h-5 text-[var(--zd-red)] shrink-0" />
                  Top Missed Demand
                </h2>
                <span className="text-[10.5px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-[var(--zd-red)]/14 text-[var(--zd-stock-out-text)] border border-[var(--zd-red)]/35 shrink-0">
                  Buy Next Trip
                </span>
              </div>

              {summary.top_missed_demands.length === 0 ? (
                <p className="text-xs text-[var(--zd-text-muted)] py-6 text-center">
                  No open missed-sale logs yet.
                </p>
              ) : (
                <div className="divide-y divide-[var(--zd-border)]">
                  {summary.top_missed_demands.map((d, idx) => (
                    <div key={idx} className="py-2.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="font-semibold text-sm text-[var(--zd-text)] break-words">
                          {d.part_query}
                        </div>
                        <div className="text-xs text-[var(--zd-text-muted)] truncate">
                          {d.vehicle_query}
                        </div>
                      </div>
                      <span className="px-2.5 py-1 rounded-full bg-[var(--zd-red)]/14 text-[var(--zd-stock-out-text)] border border-[var(--zd-red)]/35 text-xs font-extrabold shrink-0 tabular-nums">
                        {d.request_count}× asked
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Bottom Grid: Low Stock Alerts + Recent Sales */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5">
            <div className="bg-[var(--zd-surface)] rounded-2xl border border-[var(--zd-border)] p-4 sm:p-5 shadow-xs space-y-3">
              <h2
                className="font-extrabold text-[22px] uppercase tracking-[0.02em] text-[var(--zd-text)] flex items-center gap-2 leading-none"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0" />
                Low-Stock Restock List
              </h2>
              {summary.low_stock_items.length === 0 ? (
                <p className="text-xs text-[var(--zd-text-muted)] py-4">
                  All inventory above reorder thresholds.
                </p>
              ) : (
                <div className="divide-y divide-[var(--zd-border)] text-xs">
                  {summary.low_stock_items.map((item) => (
                    <div key={item.id} className="py-2.5 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-[var(--zd-text)] break-words">
                          {item.name}
                        </div>
                        <div
                          className="text-[11px] text-[var(--zd-text-muted)] mt-0.5 truncate"
                          style={{ fontFamily: 'var(--font-mono)' }}
                        >
                          {item.sku} • Bin{' '}
                          <strong className="text-[var(--zd-text)]">{item.bin_location}</strong>{' '}
                          (≤ {item.reorder_level})
                        </div>
                      </div>
                      <span
                        className={`px-2.5 py-1 rounded-lg font-extrabold shrink-0 tabular-nums ${
                          item.qty_on_hand <= 0
                            ? 'bg-[var(--zd-red)]/15 text-[var(--zd-stock-out-text)]'
                            : 'bg-amber-500/18 text-[var(--zd-stock-low-text)]'
                        }`}
                      >
                        {item.qty_on_hand} left
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-[var(--zd-surface)] rounded-2xl border border-[var(--zd-border)] p-4 sm:p-5 shadow-xs space-y-3">
              <h2
                className="font-extrabold text-[22px] uppercase tracking-[0.02em] text-[var(--zd-text)] flex items-center gap-2 leading-none"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                <Receipt className="w-5 h-5 text-[var(--zd-text-muted)] shrink-0" />
                Recent Receipts
              </h2>
              {summary.recent_sales.length === 0 ? (
                <p className="text-xs text-[var(--zd-text-muted)] py-4">
                  No receipts recorded yet.
                </p>
              ) : (
                <div className="divide-y divide-[var(--zd-border)] text-xs">
                  {summary.recent_sales.map((s) => (
                    <div key={s.id} className="py-2.5 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-[var(--zd-text)] truncate">
                          <span style={{ fontFamily: 'var(--font-mono)' }}>{s.receipt_number}</span>{' '}
                          •{' '}
                          <span className="text-[var(--zd-text-muted)] font-normal">
                            {s.item_count} item{s.item_count === 1 ? '' : 's'}
                          </span>
                        </div>
                        <div className="text-[var(--zd-text-muted)] mt-0.5 truncate">
                          {PAYMENT_LABELS[s.payment_method] || s.payment_method} •{' '}
                          {new Date(s.sold_at).toLocaleString()}
                        </div>
                      </div>
                      <div className="text-right tabular-nums shrink-0">
                        <div className="font-bold text-[var(--zd-text)]">
                          {formatUsd(s.total_usd)}
                        </div>
                        {s.currency_paid !== 'USD' && (
                          <div className="text-[11px] text-[var(--zd-text-muted)]">
                            {s.currency_paid} {parseFloat(s.total_paid_local).toFixed(2)}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  )
}
