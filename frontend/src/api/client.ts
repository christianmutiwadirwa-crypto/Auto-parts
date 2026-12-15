import type {
  AuthResponse,
  DashboardSummary,
  ExchangeRate,
  Fitment,
  InterchangeGroup,
  MissedSale,
  Part,
  PublicCatalogResponse,
  Sale,
  User,
  Vehicle,
} from '../types/models'

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '')
const STORAGE_KEY = 'autospares_auth_v1'

export interface StoredAuth {
  access_token: string
  refresh_token: string
  user: User
}

export function getStoredAuth(): StoredAuth | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    return JSON.parse(raw) as StoredAuth
  } catch {
    return null
  }
}

export function saveStoredAuth(auth: StoredAuth | null): void {
  if (!auth) {
    localStorage.removeItem(STORAGE_KEY)
    return
  }
  localStorage.setItem(STORAGE_KEY, JSON.stringify(auth))
}

async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
  requireAuth = true,
  allowRetry = true
): Promise<T> {
  const headers = new Headers(options.headers || {})
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json')
  }

  const stored = getStoredAuth()
  if (requireAuth && stored?.access_token) {
    headers.set('Authorization', `Bearer ${stored.access_token}`)
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  })

  if (res.status === 401 && requireAuth && allowRetry && stored?.refresh_token) {
    const refreshRes = await fetch(`${API_BASE}/api/v1/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: stored.refresh_token }),
    })
    if (refreshRes.ok) {
      const refreshed = (await refreshRes.json()) as AuthResponse
      saveStoredAuth({
        access_token: refreshed.access_token,
        refresh_token: refreshed.refresh_token,
        user: refreshed.user,
      })
      return apiFetch<T>(path, options, requireAuth, false)
    } else {
      saveStoredAuth(null)
    }
  }

  if (!res.ok) {
    let detail = `HTTP ${res.status}`
    try {
      const errBody = await res.json()
      if (errBody?.detail) detail = String(errBody.detail)
    } catch {
      // ignore non-json error body
    }
    throw new Error(detail)
  }

  if (res.status === 204) {
    return undefined as T
  }
  return (await res.json()) as T
}

export async function loginApi(username: string, password: string): Promise<AuthResponse> {
  const data = await apiFetch<AuthResponse>(
    '/api/v1/auth/login',
    {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    },
    false
  )
  saveStoredAuth({
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    user: data.user,
  })
  return data
}

export async function fetchPublicCatalog(): Promise<PublicCatalogResponse> {
  return apiFetch<PublicCatalogResponse>('/api/v1/public/catalog', {}, false)
}

export interface SyncPushResponse {
  server_time: string
  results: Array<{
    event_id: string
    status: 'SYNCED' | 'DUPLICATE_IGNORED' | 'REJECTED'
    error?: string | null
  }>
}

export interface SyncPullResponse {
  server_time: string
  parts: Part[]
  vehicles: Vehicle[]
  fitments: Fitment[]
  interchange_groups: InterchangeGroup[]
  exchange_rates: ExchangeRate[]
  sales: Sale[]
  missed_sales: MissedSale[]
}

export async function syncPushApi(
  events: Array<{ event_id: string; event_type: string; payload: Record<string, unknown> }>
): Promise<SyncPushResponse> {
  return apiFetch<SyncPushResponse>('/api/v1/sync/push', {
    method: 'POST',
    body: JSON.stringify({ events }),
  })
}

export async function syncPullApi(since?: string | null): Promise<SyncPullResponse> {
  const qs = since ? `?since=${encodeURIComponent(since)}` : ''
  return apiFetch<SyncPullResponse>(`/api/v1/sync/pull${qs}`)
}

export async function fetchDashboardSummary(
  range: 'today' | 'week' | 'month' | 'all' = 'today'
): Promise<DashboardSummary> {
  return apiFetch<DashboardSummary>(`/api/v1/dashboard/summary?range=${range}`)
}

export async function updateExchangeRatesApi(
  rates: Array<{ currency_code: string; rate_to_usd: string }>
): Promise<ExchangeRate[]> {
  return apiFetch<ExchangeRate[]>('/api/v1/exchange-rates', {
    method: 'PUT',
    body: JSON.stringify(rates),
  })
}

export interface CreatePartPayload {
  sku: string
  name: string
  category: string
  brand: string
  oem_number?: string | null
  description?: string | null
  image_url?: string | null
  bin_location: string
  qty_on_hand: number
  reorder_level: number
  cost_usd: string
  price_usd: string
  min_price_usd: string
  interchange_group_id?: string | null
  is_public_visible?: boolean
  fitments?: Array<{ vehicle_id: string; fitment_notes?: string | null }>
}

export async function createPartApi(payload: CreatePartPayload): Promise<Part> {
  return apiFetch<Part>('/api/v1/parts', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export async function updatePartApi(
  partId: string,
  payload: Partial<CreatePartPayload>
): Promise<Part> {
  return apiFetch<Part>(`/api/v1/parts/${partId}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  })
}

export async function deletePartApi(partId: string): Promise<void> {
  return apiFetch<void>(`/api/v1/parts/${partId}`, { method: 'DELETE' })
}
