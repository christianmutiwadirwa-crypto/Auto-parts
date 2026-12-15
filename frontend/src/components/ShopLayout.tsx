import React from 'react'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import {
  AlertCircle,
  CloudOff,
  ExternalLink,
  LayoutDashboard,
  LogOut,
  MapPin,
  Package,
  RefreshCw,
  ShoppingCart,
  Wrench,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { ThemeToggleButton } from '../context/ThemeContext'

function cleanDisplayName(raw?: string): string {
  if (!raw) return ''
  return raw.replace(/\s*\((Counter Clerk|Owner)\)\s*$/i, '').trim()
}

export function ShopLayout({ children }: { children: React.ReactNode }) {
  const { user, syncStatus, logout, triggerSync } = useAuth()
  const navigate = useNavigate()

  const handleLogout = async () => {
    await logout()
    navigate('/staff')
  }

  const navClass = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-2 px-3.5 py-2 rounded-lg text-[13px] font-semibold transition-colors ${
      isActive
        ? 'bg-[var(--zd-red)] text-white shadow-sm'
        : 'text-[#c8cdd0] hover:bg-white/10 hover:text-white'
    }`

  const showSyncAlert =
    !syncStatus.isOnline || syncStatus.pendingCount > 0 || syncStatus.failedCount > 0

  return (
    <div className="min-h-screen flex flex-col bg-[var(--zd-bg)] text-[var(--zd-text)] transition-colors duration-200">
      <header className="bg-[var(--zd-header)] text-white border-b border-white/10 sticky top-0 z-30 no-print">
        <div className="max-w-[1220px] mx-auto px-4 sm:px-6 h-[70px] flex items-center justify-between gap-4">
          <div className="flex items-center gap-6">
            <Link to="/pos" className="flex items-center gap-2.5 shrink-0">
              <div className="w-9 h-9 rounded-lg bg-[var(--zd-red)] flex items-center justify-center text-white">
                <Wrench className="w-[18px] h-[18px]" />
              </div>
              <div className="leading-none hidden sm:block">
                <div
                  className="font-extrabold text-[19px] tracking-[0.02em] uppercase text-white"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  ZimDrive Auto Spares
                </div>
                <div className="text-[11px] text-[#a4aaae] flex items-center gap-1 mt-1 font-medium">
                  <MapPin className="w-3 h-3 text-[var(--zd-red)]" />
                  Mutare Branch
                </div>
              </div>
            </Link>

            <nav className="flex items-center gap-1.5">
              <NavLink to="/pos" className={navClass}>
                <ShoppingCart className="w-4 h-4" />
                <span>Counter POS</span>
              </NavLink>
              {user?.role === 'owner' && (
                <>
                  <NavLink to="/inventory" className={navClass}>
                    <Package className="w-4 h-4" />
                    <span className="hidden md:inline">Inventory &amp; FX</span>
                    <span className="md:hidden">Stock</span>
                  </NavLink>
                  <NavLink to="/dashboard" className={navClass}>
                    <LayoutDashboard className="w-4 h-4" />
                    <span className="hidden md:inline">Owner Cash-Up</span>
                    <span className="md:hidden">Cash-Up</span>
                  </NavLink>
                </>
              )}
              <Link
                to="/"
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-[13px] font-semibold text-[#a4aaae] hover:bg-white/10 hover:text-white transition-colors"
                title="Open Customer Storefront"
              >
                <ExternalLink className="w-4 h-4" />
                <span className="hidden lg:inline">Storefront</span>
              </Link>
            </nav>
          </div>

          <div className="flex items-center gap-2.5">
            {showSyncAlert && (
              <button
                onClick={() => void triggerSync(false)}
                disabled={syncStatus.isSyncing}
                title={syncStatus.lastError || 'Click to retry sync'}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                  syncStatus.failedCount > 0
                    ? 'bg-[#ed443b]/15 text-[#ff7b74] border-[#ed443b]/40'
                    : !syncStatus.isOnline
                    ? 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                    : 'bg-sky-500/15 text-sky-300 border-sky-500/35'
                }`}
              >
                {syncStatus.isSyncing ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : syncStatus.failedCount > 0 ? (
                  <AlertCircle className="w-3.5 h-3.5" />
                ) : (
                  <CloudOff className="w-3.5 h-3.5" />
                )}
                <span className="hidden sm:inline">
                  {syncStatus.isSyncing
                    ? 'Syncing...'
                    : !syncStatus.isOnline
                    ? `Offline${syncStatus.pendingCount ? ` (${syncStatus.pendingCount} saved)` : ''}`
                    : syncStatus.failedCount > 0
                    ? 'Sync attention needed'
                    : `Saving (${syncStatus.pendingCount})`}
                </span>
              </button>
            )}

            <ThemeToggleButton />

            <div className="hidden md:flex items-center gap-2.5 pl-2.5 border-l border-white/10">
              <div className="text-right leading-tight">
                <div className="text-[13px] font-semibold text-white">
                  {cleanDisplayName(user?.full_name)}
                </div>
                <div className="text-[10.5px] uppercase tracking-[0.1em] text-[#ed443b] font-bold mt-0.5">
                  {user?.role === 'owner' ? 'Shop Owner' : 'Counter Clerk'}
                </div>
              </div>
            </div>

            <button
              onClick={handleLogout}
              className="p-2 rounded-lg text-[#a4aaae] hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              title="Sign Out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-[1220px] w-full mx-auto px-4 sm:px-6 py-6">{children}</main>
    </div>
  )
}
