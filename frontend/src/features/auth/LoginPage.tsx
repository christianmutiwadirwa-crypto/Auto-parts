import React, { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, KeyRound, MapPin, ShieldCheck, UserCheck, Wrench } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { ThemeToggleButton } from '../../context/ThemeContext'

export function LoginPage() {
  const { login } = useAuth()
  const navigate = useNavigate()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setLoading(true)
    try {
      const user = await login(username, password)
      navigate(user.role === 'owner' ? '/dashboard' : '/pos')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed')
    } finally {
      setLoading(false)
    }
  }

  const quickLogin = async (u: string, p: string) => {
    setUsername(u)
    setPassword(p)
    setError(null)
    setLoading(true)
    try {
      const user = await login(u, p)
      navigate(user.role === 'owner' ? '/dashboard' : '/pos')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div
      className="min-h-screen bg-[var(--zd-bg)] text-[var(--zd-text)] flex flex-col justify-center items-center px-4 py-10 transition-colors duration-200"
      style={{
        backgroundImage:
          'radial-gradient(ellipse at 50% 0%, rgba(237, 68, 59, 0.12), transparent 55%)',
      }}
    >
      <div className="w-full max-w-md">
        <div className="flex items-center justify-between mb-6">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-sm text-[var(--zd-text-muted)] hover:text-[var(--zd-text)] transition-colors font-medium"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Customer Storefront
          </Link>
          <ThemeToggleButton className="!bg-[var(--zd-header)] !border-[var(--zd-border)]" />
        </div>

        <div className="bg-[var(--zd-surface)] rounded-2xl shadow-xl overflow-hidden border border-[var(--zd-border)]">
          <div className="bg-[var(--zd-header)] px-6 py-6 border-b border-white/10 text-white">
            <div className="flex items-center gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-[var(--zd-red)] flex items-center justify-center text-white shrink-0">
                <Wrench className="w-5 h-5" />
              </div>
              <div>
                <h1
                  className="text-[26px] font-extrabold tracking-[0.02em] uppercase leading-none text-white"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  ZimDrive Staff Portal
                </h1>
                <p className="text-xs text-[#a4aaae] flex items-center gap-1 mt-1">
                  <MapPin className="w-3.5 h-3.5 text-[var(--zd-red)]" />
                  Mutare Branch • Counter &amp; Management
                </p>
              </div>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="p-6 space-y-4">
            {error && (
              <div className="p-3 rounded-lg bg-[var(--zd-red)]/12 border border-[var(--zd-red)]/40 text-[var(--zd-stock-out-text)] text-sm font-medium">
                {error}
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--zd-text-secondary)] mb-1.5">
                Username
              </label>
              <input
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Enter staff username"
                className="w-full px-3.5 py-2.5 rounded-lg bg-[var(--zd-input)] border border-[var(--zd-border)] text-[var(--zd-text)] placeholder-[var(--zd-text-muted)] focus:outline-none focus:border-[var(--zd-red)] focus:ring-2 focus:ring-[var(--zd-red)]/25 text-base sm:text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--zd-text-secondary)] mb-1.5">
                Password
              </label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-3.5 py-2.5 rounded-lg bg-[var(--zd-input)] border border-[var(--zd-border)] text-[var(--zd-text)] placeholder-[var(--zd-text-muted)] focus:outline-none focus:border-[var(--zd-red)] focus:ring-2 focus:ring-[var(--zd-red)]/25 text-base sm:text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 px-4 rounded-lg bg-[var(--zd-red)] hover:bg-[var(--zd-red-hover)] text-white font-bold text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-50 cursor-pointer"
            >
              <KeyRound className="w-4 h-4" />
              {loading ? 'Signing in...' : 'Sign In to Counter'}
            </button>

            <div className="pt-4 border-t border-[var(--zd-border)]">
              <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--zd-text-muted)] mb-2.5">
                Quick Access (Demo Accounts)
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void quickLogin('owner', 'owner123')}
                  className="p-3 rounded-xl border border-[var(--zd-red)]/35 bg-[var(--zd-red)]/10 hover:bg-[var(--zd-red)]/16 text-left transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-1.5 text-[var(--zd-text)] font-semibold text-xs">
                    <ShieldCheck className="w-4 h-4 text-[var(--zd-red)]" />
                    Shop Owner
                  </div>
                  <div className="text-[11px] text-[var(--zd-text-secondary)] mt-0.5">
                    Cash-Up, Profit &amp; Stock
                  </div>
                </button>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void quickLogin('clerk', 'clerk123')}
                  className="p-3 rounded-xl border border-[var(--zd-border)] bg-[var(--zd-surface-alt)] hover:border-[var(--zd-border-strong)] text-left transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-1.5 text-[var(--zd-text)] font-semibold text-xs">
                    <UserCheck className="w-4 h-4 text-[var(--zd-text-muted)]" />
                    Counter Clerk
                  </div>
                  <div className="text-[11px] text-[var(--zd-text-muted)] mt-0.5">
                    POS &amp; Part Lookup
                  </div>
                </button>
              </div>
            </div>
          </form>
        </div>
      </div>
    </div>
  )
}
