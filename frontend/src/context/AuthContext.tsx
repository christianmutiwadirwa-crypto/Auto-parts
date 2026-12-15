import React, { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { getStoredAuth, loginApi, saveStoredAuth } from '../api/client'
import { clearLocalShopData } from '../db/database'
import { getSyncSnapshot, runCloudSync, type SyncStatusSnapshot } from '../db/syncEngine'
import type { User } from '../types/models'

interface AuthContextValue {
  user: User | null
  syncStatus: SyncStatusSnapshot
  login: (username: string, password: string) => Promise<User>
  logout: () => Promise<void>
  triggerSync: (forceFull?: boolean) => Promise<void>
  refreshSyncStatus: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

const DEFAULT_SYNC: SyncStatusSnapshot = {
  isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
  isSyncing: false,
  pendingCount: 0,
  failedCount: 0,
  lastSyncedAt: null,
  lastError: null,
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(() => getStoredAuth()?.user ?? null)
  const [syncStatus, setSyncStatus] = useState<SyncStatusSnapshot>(DEFAULT_SYNC)

  const refreshSyncStatus = useCallback(async () => {
    const snap = await getSyncSnapshot()
    setSyncStatus(snap)
  }, [])

  const triggerSync = useCallback(async (forceFull = false) => {
    setSyncStatus((prev) => ({ ...prev, isSyncing: true }))
    const snap = await runCloudSync(forceFull)
    setSyncStatus(snap)
  }, [])

  const login = useCallback(async (username: string, password: string) => {
    const res = await loginApi(username, password)
    setUser(res.user)
    // Clear previous role's cached data (e.g. switching owner <-> clerk) and pull fresh
    await clearLocalShopData()
    const snap = await runCloudSync(true)
    setSyncStatus(snap)
    return res.user
  }, [])

  const logout = useCallback(async () => {
    saveStoredAuth(null)
    setUser(null)
    await clearLocalShopData()
    setSyncStatus(DEFAULT_SYNC)
  }, [])

  useEffect(() => {
    if (!user) return

    void triggerSync(false)

    const onOnline = () => {
      void triggerSync(false)
    }
    const onOffline = () => {
      void refreshSyncStatus()
    }

    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)

    const interval = window.setInterval(() => {
      if (navigator.onLine) {
        void triggerSync(false)
      } else {
        void refreshSyncStatus()
      }
    }, 30000)

    return () => {
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
      window.clearInterval(interval)
    }
  }, [user, triggerSync, refreshSyncStatus])

  return (
    <AuthContext.Provider
      value={{ user, syncStatus, login, logout, triggerSync, refreshSyncStatus }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}
