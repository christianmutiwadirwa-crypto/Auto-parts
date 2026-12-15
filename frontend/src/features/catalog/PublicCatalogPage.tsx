import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  MapPin,
  MessageCircle,
  Repeat,
  Search,
  Sparkles,
  Wrench,
} from 'lucide-react'
import { fetchPublicCatalog } from '../../api/client'
import { ThemeToggleButton } from '../../context/ThemeContext'
import type { PublicCatalogResponse, PublicPart, Vehicle } from '../../types/models'
import {
  buildCatalogWhatsAppUrl,
  formatLocalCurrency,
  formatUsd,
  formatVehicleLabel,
} from '../../utils/currency'

const categoryImageFallbacks: Record<string, string> = {
  brakes: '/images/parts/brake-pads.jpg',
  clutch: '/images/parts/clutch-kit.jpg',
  engine: '/images/parts/engine-oil.jpg',
  filter: '/images/parts/oil-filter.jpg',
  electrical: '/images/parts/spark-plug-coil.jpg',
  suspension: '/images/parts/suspension-arm.jpg',
  steering: '/images/parts/cv-joint.jpg',
  wiper: '/images/parts/wiper-blades.jpg',
}

function getCategoryImage(category: string, parts: PublicPart[]): string {
  const normalized = category.toLowerCase()
  const matchingPart = parts.find((part) => part.category === category && part.image_url)
  if (matchingPart?.image_url) return matchingPart.image_url

  const keyword = Object.keys(categoryImageFallbacks).find((key) => normalized.includes(key))
  return categoryImageFallbacks[keyword ?? 'engine']
}

export function PublicCatalogPage() {
  const navigate = useNavigate()
  const [data, setData] = useState<PublicCatalogResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [query, setQuery] = useState('')
  const [selectedMake, setSelectedMake] = useState('')
  const [selectedVehicleId, setSelectedVehicleId] = useState('')
  const [selectedCategory, setSelectedCategory] = useState('All')

  // Stealth staff access: Ctrl+Shift+L on desktop, or 5 rapid taps on footer logo on mobile
  const tapCountRef = useRef(0)
  const tapTimerRef = useRef<number | null>(null)

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'l') {
        e.preventDefault()
        navigate('/staff')
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [navigate])

  const handleFooterBrandTap = (e: React.MouseEvent) => {
    tapCountRef.current += 1
    if (tapTimerRef.current) window.clearTimeout(tapTimerRef.current)
    if (tapCountRef.current >= 5) {
      e.preventDefault()
      tapCountRef.current = 0
      navigate('/staff')
      return
    }
    tapTimerRef.current = window.setTimeout(() => {
      tapCountRef.current = 0
    }, 2500)
  }

  useEffect(() => {
    let active = true
    fetchPublicCatalog()
      .then((res) => {
        if (active) setData(res)
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load catalog')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  const vehiclesMap = useMemo(() => {
    const map = new Map<string, Vehicle>()
    data?.vehicles.forEach((v) => map.set(v.id, v))
    return map
  }, [data])

  const makes = useMemo(() => {
    if (!data) return []
    return Array.from(new Set(data.vehicles.map((v) => v.make))).sort()
  }, [data])

  const modelsForMake = useMemo(() => {
    if (!data) return []
    return data.vehicles.filter((v) => !selectedMake || v.make === selectedMake)
  }, [data, selectedMake])

  const categories = useMemo(() => {
    if (!data) return ['All']
    return ['All', ...Array.from(new Set(data.parts.map((p) => p.category))).sort()]
  }, [data])

  const selectedVehicle = selectedVehicleId ? vehiclesMap.get(selectedVehicleId) ?? null : null

  const filteredParts = useMemo(() => {
    if (!data) return []
    const q = query.trim().toLowerCase()

    return data.parts.filter((part) => {
      if (selectedCategory !== 'All' && part.category !== selectedCategory) return false

      if (selectedVehicleId) {
        if (!part.vehicle_ids.includes(selectedVehicleId)) return false
      } else if (selectedMake) {
        const matchesMake = part.vehicle_ids.some(
          (vid) => vehiclesMap.get(vid)?.make === selectedMake
        )
        if (!matchesMake) return false
      }

      if (!q) return true

      const vehicleText = part.vehicle_ids
        .map((vid) => {
          const v = vehiclesMap.get(vid)
          return v ? `${v.make} ${v.model} ${v.chassis_code ?? ''} ${v.engine_code ?? ''}` : ''
        })
        .join(' ')
        .toLowerCase()

      const haystack =
        `${part.name} ${part.sku} ${part.brand} ${part.oem_number ?? ''} ${part.category} ${vehicleText}`.toLowerCase()
      return q.split(/\s+/).every((token) => haystack.includes(token))
    })
  }, [data, query, selectedCategory, selectedMake, selectedVehicleId, vehiclesMap])

  const getInStockAlternatives = (part: PublicPart): PublicPart[] => {
    if (!data || !part.interchange_group_id) return []
    return data.parts.filter(
      (p) =>
        p.id !== part.id &&
        p.interchange_group_id === part.interchange_group_id &&
        p.stock_status !== 'OUT_OF_STOCK'
    )
  }

  const resetFilters = () => {
    setQuery('')
    setSelectedMake('')
    setSelectedVehicleId('')
    setSelectedCategory('All')
  }

  const whatsappUrl = data
    ? `https://wa.me/${data.shop.whatsapp_phone.replace(/[^0-9]/g, '')}?text=${encodeURIComponent(
        `Hello ${data.shop.shop_name}, I'm looking for a spare part.`
      )}`
    : null

  return (
    <div className="catalog-page">
      <div className="catalog-announcement">
        <span className="catalog-announcement-dot" />
        {data?.shop.shop_city || 'Mutare, Zimbabwe'} <span>·</span> Quality parts, ready when you are
      </div>

      <header className="catalog-header">
        <div className="catalog-header-inner">
          <Link to="/" className="catalog-brand" aria-label="ZimDrive home">
            <span className="catalog-brand-mark">
              <Wrench aria-hidden="true" />
            </span>
            <span className="catalog-brand-copy">
              <strong>{data?.shop.shop_name || 'ZimDrive Auto Spares'}</strong>
              <small>
                <MapPin aria-hidden="true" />
                {data?.shop.shop_city || 'Mutare, Zimbabwe'}
              </small>
            </span>
          </Link>

          <nav className="catalog-nav" aria-label="Main navigation">
            <a href="#catalog">Shop all</a>
            <a href="#categories">Categories</a>
            <a href="#vehicle-finder">Find my vehicle</a>
          </nav>

          <div className="catalog-header-actions">
            <ThemeToggleButton className="catalog-theme-toggle" />
            {whatsappUrl && (
              <a className="catalog-whatsapp-button" href={whatsappUrl} target="_blank" rel="noreferrer">
                <MessageCircle aria-hidden="true" />
                <span>WhatsApp us</span>
              </a>
            )}
          </div>
        </div>
        <nav className="catalog-mobile-bar" aria-label="Quick navigation">
          <a href="#vehicle-finder">Find my car</a>
          <a href="#categories">Categories</a>
          <a href="#catalog">Shop parts</a>
        </nav>
      </header>

      <main>
        <section className="catalog-hero">
          <div className="catalog-hero-content">
            <div className="catalog-eyebrow">
              <span />
              Your local parts pit stop
            </div>
            <h1>
              Find the right part.
              <br />
              <span>Get back out there.</span>
            </h1>
            <p>
              Real parts for the cars you drive. Tell us your vehicle and we&apos;ll help match the fit.
            </p>
            <div className="catalog-hero-actions">
              <a href="#catalog" className="catalog-primary-button">
                Shop parts <ArrowRight aria-hidden="true" />
              </a>
              <a href="#vehicle-finder" className="catalog-secondary-button">
                Find by vehicle
              </a>
            </div>
            <div className="catalog-trust-points">
              <span>
                <CheckCircle2 aria-hidden="true" /> Local stock
              </span>
              <span>
                <CheckCircle2 aria-hidden="true" /> Fitment help
              </span>
              <span>
                <CheckCircle2 aria-hidden="true" /> WhatsApp orders
              </span>
            </div>
          </div>
          <div className="catalog-hero-location">
            <MapPin aria-hidden="true" />
            {data?.shop.shop_city || 'Mutare'}
          </div>
        </section>

        <section id="categories" className="catalog-section catalog-categories-section">
          <div className="catalog-section-heading">
            <div>
              <span className="catalog-section-kicker">Browse the shop</span>
              <h2>Shop by category</h2>
            </div>
            {selectedCategory !== 'All' && (
              <button type="button" className="catalog-text-button" onClick={resetFilters}>
                View all parts <ArrowRight aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="catalog-category-grid">
            {categories
              .filter((category) => category !== 'All')
              .slice(0, 4)
              .map((category) => (
                <button
                  type="button"
                  key={category}
                  className={`catalog-category-card ${
                    selectedCategory === category ? 'is-selected' : ''
                  }`}
                  style={{ backgroundImage: `url("${getCategoryImage(category, data?.parts ?? [])}")` }}
                  onClick={() => {
                    setSelectedCategory(category)
                    document.getElementById('catalog')?.scrollIntoView({ behavior: 'smooth' })
                  }}
                >
                  <span>{category}</span>
                  <ChevronRight aria-hidden="true" />
                </button>
              ))}
            {categories.length <= 1 && !loading && (
              <div className="catalog-empty-categories">Categories will appear as parts are added.</div>
            )}
            {loading &&
              Array.from({ length: 4 }, (_, index) => (
                <div className="catalog-category-skeleton" key={index} />
              ))}
          </div>
        </section>

        <section id="vehicle-finder" className="catalog-finder-section">
          <div className="catalog-finder-intro">
            <div className="catalog-finder-icon">
              <Search aria-hidden="true" />
            </div>
            <div>
              <span className="catalog-section-kicker">Find an exact match</span>
              <h2>Parts for your vehicle</h2>
              <p>Search by your car, part name, SKU, OEM number or chassis code.</p>
            </div>
          </div>

          <div className="catalog-finder-controls">
            <label>
              <span>Make</span>
              <select
                value={selectedMake}
                onChange={(e) => {
                  setSelectedMake(e.target.value)
                  setSelectedVehicleId('')
                }}
              >
                <option value="">All car makes</option>
                {makes.map((make) => (
                  <option key={make} value={make}>
                    {make}
                  </option>
                ))}
              </select>
            </label>

            <label>
              <span>Model / chassis</span>
              <select
                value={selectedVehicleId}
                onChange={(e) => setSelectedVehicleId(e.target.value)}
              >
                <option value="">All models / chassis codes</option>
                {modelsForMake.map((vehicle) => (
                  <option key={vehicle.id} value={vehicle.id}>
                    {formatVehicleLabel(vehicle)}
                  </option>
                ))}
              </select>
            </label>

            <label className="catalog-search-field">
              <span>Part search</span>
              <span className="catalog-search-input">
                <Search aria-hidden="true" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Oil filter, GP5, OEM number..."
                />
              </span>
            </label>
            <a href="#catalog" className="catalog-find-button">
              Find parts <ArrowRight aria-hidden="true" />
            </a>
          </div>

          {data && data.exchange_rates.length > 0 && (
            <div className="catalog-rates">
              <span>Today&apos;s rates</span>
              {data.exchange_rates.map((rate) => (
                <span key={rate.currency_code}>
                  1 USD = {parseFloat(rate.rate_to_usd).toFixed(2)} {rate.currency_code}
                </span>
              ))}
            </div>
          )}
        </section>

        <section id="catalog" className="catalog-section catalog-products-section">
          <div className="catalog-section-heading catalog-products-heading">
            <div>
              <span className="catalog-section-kicker">From our shelves</span>
              <h2>{selectedCategory === 'All' ? 'Popular parts' : selectedCategory}</h2>
              <p>
                {loading
                  ? 'Loading the live shop catalog...'
                  : `Showing ${filteredParts.length} ${filteredParts.length === 1 ? 'part' : 'parts'}${
                      selectedVehicle ? ` for ${formatVehicleLabel(selectedVehicle)}` : ''
                    }`}
              </p>
            </div>
            <div className="catalog-filter-controls">
              <div className="catalog-category-tabs" aria-label="Filter by category">
                {categories.map((category) => (
                  <button
                    type="button"
                    key={category}
                    className={selectedCategory === category ? 'is-active' : ''}
                    onClick={() => setSelectedCategory(category)}
                  >
                    {category}
                  </button>
                ))}
              </div>
              {(query || selectedMake || selectedVehicleId || selectedCategory !== 'All') && (
                <button type="button" className="catalog-clear-button" onClick={resetFilters}>
                  Clear filters
                </button>
              )}
            </div>
          </div>

          {loading && (
            <div className="catalog-product-grid">
              {Array.from({ length: 6 }, (_, index) => (
                <div className="catalog-product-skeleton" key={index}>
                  <div />
                  <span />
                  <span />
                </div>
              ))}
            </div>
          )}

          {error && (
            <div className="catalog-message catalog-error">
              <strong>We couldn&apos;t load the live parts catalog.</strong>
              <span>{error}. Please try again in a moment or contact the shop on WhatsApp.</span>
              {whatsappUrl && (
                <a href={whatsappUrl} target="_blank" rel="noreferrer">
                  <MessageCircle aria-hidden="true" /> Contact the shop
                </a>
              )}
            </div>
          )}

          {!loading && !error && filteredParts.length === 0 && (
            <div className="catalog-message catalog-no-results">
              <Sparkles aria-hidden="true" />
              <h3>Didn&apos;t see that exact part listed?</h3>
              <p>
                We source hard-to-find parts daily. Send us your car model or a photo of the old part
                on WhatsApp and our counter will check immediately.
              </p>
              {data && (
                <a
                  href={`https://wa.me/${data.shop.whatsapp_phone.replace(/[^0-9]/g, '')}?text=${encodeURIComponent(
                    `Hello ${data.shop.shop_name}! I'm looking for "${query || 'a spare part'}"${
                      selectedVehicle ? ` for ${formatVehicleLabel(selectedVehicle)}` : ''
                    }. Can you check stock?`
                  )}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  <MessageCircle aria-hidden="true" />
                  Ask counter on WhatsApp
                </a>
              )}
            </div>
          )}

          {!loading && !error && filteredParts.length > 0 && (
            <div className="catalog-product-grid">
              {filteredParts.map((part) => {
                const alternatives =
                  part.stock_status === 'OUT_OF_STOCK' ? getInStockAlternatives(part) : []
                const fittedVehicles = part.vehicle_ids
                  .map((vehicleId) => vehiclesMap.get(vehicleId))
                  .filter((vehicle): vehicle is Vehicle => Boolean(vehicle))

                return (
                  <article className="catalog-product-card" key={part.id}>
                    <div className="catalog-product-image">
                      {part.image_url ? (
                        <img src={part.image_url} alt={part.name} loading="lazy" />
                      ) : (
                        <Wrench aria-hidden="true" />
                      )}
                      <span className="catalog-product-category">
                        {part.brand} <i /> {part.category}
                      </span>
                      <span className={`catalog-stock-badge stock-${part.stock_status.toLowerCase()}`}>
                        {part.stock_status === 'IN_STOCK' && <CheckCircle2 aria-hidden="true" />}
                        {part.stock_status === 'IN_STOCK'
                          ? 'In stock'
                          : part.stock_status === 'LOW_STOCK'
                            ? 'Low stock'
                            : 'Call to confirm'}
                      </span>
                    </div>

                    <div className="catalog-product-content">
                      <h3>{part.name}</h3>
                      <div className="catalog-product-codes">
                        <span>SKU {part.sku}</span>
                        {part.oem_number && <span>OEM {part.oem_number}</span>}
                      </div>

                      {part.description && <p className="catalog-product-description">{part.description}</p>}

                      {fittedVehicles.length > 0 && (
                        <div className="catalog-fitment-tags">
                          {fittedVehicles.slice(0, 3).map((vehicle) => (
                            <span key={vehicle.id}>
                              {vehicle.make} {vehicle.model}
                              {vehicle.chassis_code ? ` (${vehicle.chassis_code})` : ''}
                            </span>
                          ))}
                          {fittedVehicles.length > 3 && (
                            <span className="catalog-more-fitments">
                              +{fittedVehicles.length - 3} more
                            </span>
                          )}
                        </div>
                      )}

                      {alternatives.length > 0 && (
                        <div className="catalog-alternatives">
                          <strong>
                            <Repeat aria-hidden="true" />
                            Direct-fit alternatives in stock
                          </strong>
                          {alternatives.map((alternative) => (
                            <span key={alternative.id}>
                              {alternative.brand} ({alternative.sku})
                              {alternative.price_usd && formatUsd(alternative.price_usd)}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="catalog-product-footer">
                      <div className="catalog-price">
                        {part.price_usd ? (
                          <>
                            <strong>
                              {formatUsd(part.price_usd)}
                              <small>USD</small>
                            </strong>
                            {data?.shop.show_public_prices && (
                              <span>
                                ≈ {formatLocalCurrency(part.price_usd, 'ZiG', data.exchange_rates)}
                              </span>
                            )}
                          </>
                        ) : (
                          <strong className="catalog-quote-price">Request a quote</strong>
                        )}
                      </div>

                      {data && (
                        <a
                          className="catalog-order-button"
                          href={buildCatalogWhatsAppUrl(data.shop, part, selectedVehicle)}
                          target="_blank"
                          rel="noreferrer"
                        >
                          <MessageCircle aria-hidden="true" />
                          Order on WhatsApp
                        </a>
                      )}
                    </div>
                  </article>
                )
              })}
            </div>
          )}
        </section>
      </main>

      <footer className="catalog-footer">
        <div>
          <Link to="/" onClick={handleFooterBrandTap} className="catalog-footer-brand">
            <span className="catalog-brand-mark">
              <Wrench aria-hidden="true" />
            </span>
            <strong>{data?.shop.shop_name || 'ZimDrive Auto Spares'}</strong>
          </Link>
          <span>{data?.shop.shop_address || data?.shop.shop_city}</span>
        </div>
        <span>Quality parts. Good advice. Back on the road.</span>
      </footer>
    </div>
  )
}
