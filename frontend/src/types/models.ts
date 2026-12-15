export type UserRole = 'owner' | 'clerk'

export interface User {
  id: string
  username: string
  full_name: string
  role: UserRole
  is_active: boolean
}

export interface AuthResponse {
  access_token: string
  refresh_token: string
  token_type: string
  user: User
}

export interface InterchangeGroup {
  id: string
  code: string
  description: string
  updated_at: string
}

export interface Vehicle {
  id: string
  make: string
  model: string
  year_from: number
  year_to: number
  chassis_code: string | null
  engine_code: string | null
  updated_at?: string
}

export interface Fitment {
  id: string
  part_id: string
  vehicle_id: string
  fitment_notes: string | null
  updated_at: string
}

export interface Part {
  id: string
  sku: string
  name: string
  category: string
  brand: string
  oem_number: string | null
  description: string | null
  image_url: string | null
  bin_location: string
  qty_on_hand: number
  reorder_level: number
  cost_usd: string | null
  price_usd: string
  min_price_usd: string
  interchange_group_id: string | null
  is_public_visible: boolean
  updated_at: string
  deleted_at: string | null
}

export interface ExchangeRate {
  currency_code: 'ZiG' | 'ZAR' | string
  rate_to_usd: string
  updated_at: string
}

export type CurrencyCode = 'USD' | 'ZiG' | 'ZAR'
export type PaymentMethod = 'CASH_USD' | 'CASH_ZIG' | 'ECOCASH' | 'INNBUCKS' | 'CREDIT'

export interface SaleItem {
  id?: string
  part_id: string
  part_sku: string
  part_name: string
  quantity: number
  unit_price_usd: string
  unit_cost_usd?: string | null
}

export interface Sale {
  id: string
  receipt_number: string
  clerk_id?: string | null
  customer_name: string | null
  customer_phone: string | null
  currency_paid: CurrencyCode
  exchange_rate_used: string
  payment_method: PaymentMethod
  total_usd: string
  total_paid_local: string
  sold_at: string
  synced_at?: string | null
  is_pending_sync?: boolean
  items: SaleItem[]
}

export interface MissedSale {
  id: string
  clerk_id?: string | null
  vehicle_query: string
  part_query: string
  customer_phone: string | null
  notes?: string | null
  status: 'OPEN' | 'ORDERED' | 'RESOLVED'
  logged_at: string
  synced_at?: string | null
  is_pending_sync?: boolean
}

export interface SyncOutboxEvent {
  event_id: string
  event_type: 'SALE_CREATED' | 'MISSED_SALE_LOGGED' | 'STOCK_ADJUSTED'
  payload: Record<string, unknown>
  status: 'PENDING' | 'FAILED'
  error?: string | null
  created_at: string
}

export interface PublicPart {
  id: string
  sku: string
  name: string
  category: string
  brand: string
  oem_number: string | null
  description: string | null
  image_url: string | null
  stock_status: 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK'
  price_usd: string | null
  interchange_group_id: string | null
  vehicle_ids: string[]
}

export interface ShopPublicInfo {
  shop_name: string
  shop_city: string
  shop_address: string
  whatsapp_phone: string
  show_public_prices: boolean
}

export interface PublicCatalogResponse {
  shop: ShopPublicInfo
  exchange_rates: ExchangeRate[]
  vehicles: Vehicle[]
  parts: PublicPart[]
  interchange_groups: InterchangeGroup[]
}

export interface DashboardSummary {
  range: string
  total_revenue_usd: string
  estimated_profit_usd: string
  margin_percent: string
  sales_count: number
  items_sold_count: number
  inventory_value_cost_usd: string
  inventory_value_retail_usd: string
  low_stock_count: number
  missed_sales_count: number
  payment_breakdown: Array<{
    payment_method: string
    count: number
    total_usd: string
  }>
  low_stock_items: Array<{
    id: string
    sku: string
    name: string
    bin_location: string
    qty_on_hand: number
    reorder_level: number
  }>
  top_missed_demands: Array<{
    part_query: string
    vehicle_query: string
    request_count: number
    last_requested_at: string
  }>
  recent_sales: Array<{
    id: string
    receipt_number: string
    payment_method: string
    currency_paid: string
    total_usd: string
    total_paid_local: string
    item_count: number
    sold_at: string
  }>
}
