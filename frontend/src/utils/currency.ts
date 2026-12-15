import type { ExchangeRate, Sale, ShopPublicInfo, Vehicle } from '../types/models'

export function formatUsd(amount: number | string): string {
  const num = typeof amount === 'string' ? parseFloat(amount) : amount
  if (Number.isNaN(num)) return '$0.00'
  return `$${num.toFixed(2)}`
}

export function getRate(rates: ExchangeRate[], code: 'ZiG' | 'ZAR'): number {
  const found = rates.find((r) => r.currency_code === code)
  return found ? parseFloat(found.rate_to_usd) : code === 'ZiG' ? 26.8 : 18.4
}

export function formatLocalCurrency(
  usdAmount: number | string,
  currency: 'USD' | 'ZiG' | 'ZAR',
  rates: ExchangeRate[]
): string {
  const usd = typeof usdAmount === 'string' ? parseFloat(usdAmount) : usdAmount
  if (Number.isNaN(usd)) return '$0.00'
  if (currency === 'USD') return `$${usd.toFixed(2)}`
  const rate = getRate(rates, currency)
  const local = usd * rate
  return currency === 'ZiG'
    ? `ZiG ${local.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    : `R ${local.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

export function formatVehicleLabel(v: Vehicle): string {
  const chassis = v.chassis_code ? ` [${v.chassis_code}]` : ''
  return `${v.make} ${v.model} (${v.year_from}–${v.year_to})${chassis}`
}

export function buildCatalogWhatsAppUrl(
  shop: ShopPublicInfo,
  part: { name: string; sku: string; brand: string; price_usd: string | null },
  selectedVehicle?: Vehicle | null
): string {
  const phone = shop.whatsapp_phone.replace(/[^0-9]/g, '')
  const lines = [
    `Hello ${shop.shop_name}! 👋`,
    `I'd like to confirm availability / order:`,
    `• Part: ${part.name} (${part.brand})`,
    `• SKU: ${part.sku}`,
  ]
  if (selectedVehicle) {
    lines.push(`• Vehicle: ${formatVehicleLabel(selectedVehicle)}`)
  }
  if (part.price_usd) {
    lines.push(`• Listed Price: $${parseFloat(part.price_usd).toFixed(2)} USD`)
  }
  lines.push(`Is this ready for pickup today?`)
  return `https://wa.me/${phone}?text=${encodeURIComponent(lines.join('\n'))}`
}

export function buildReceiptWhatsAppUrl(sale: Sale, shopName = 'ZimDrive Auto Spares'): string {
  const phone = (sale.customer_phone || '').replace(/[^0-9]/g, '')
  const dateStr = new Date(sale.sold_at).toLocaleString('en-ZW', {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
  const lines = [
    `*${shopName} — Digital Receipt*`,
    `Receipt #: ${sale.receipt_number}`,
    `Date: ${dateStr}`,
    sale.customer_name ? `Customer: ${sale.customer_name}` : null,
    `--------------------------------`,
    ...sale.items.map(
      (item) =>
        `${item.quantity}x ${item.part_name} (${item.part_sku}) — $${(
          parseFloat(item.unit_price_usd) * item.quantity
        ).toFixed(2)}`
    ),
    `--------------------------------`,
    `Total (USD): $${parseFloat(sale.total_usd).toFixed(2)}`,
    sale.currency_paid !== 'USD'
      ? `Paid (${sale.currency_paid} @ ${parseFloat(sale.exchange_rate_used).toFixed(2)}): ${sale.currency_paid} ${parseFloat(sale.total_paid_local).toFixed(2)}`
      : null,
    `Payment Method: ${sale.payment_method.replace('_', ' ')}`,
    `Thank you for your business! 🚗`,
  ].filter(Boolean)

  const base = phone ? `https://wa.me/${phone}` : 'https://wa.me/'
  return `${base}?text=${encodeURIComponent(lines.join('\n'))}`
}

export const PAYMENT_LABELS: Record<string, string> = {
  CASH_USD: 'Cash (USD)',
  CASH_ZIG: 'Cash (ZiG)',
  ECOCASH: 'EcoCash',
  INNBUCKS: 'InnBucks',
  CREDIT: 'Mechanic Credit',
}
