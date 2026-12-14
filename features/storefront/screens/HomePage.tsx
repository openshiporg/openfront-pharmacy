import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import { ArrowRight, ArrowRightLeft, History, PackageSearch, Phone, Store, Truck } from 'lucide-react'

import type { PublicPharmacyLocationProjection } from '@/features/pharmacy/contracts'
import { CategoryIcon } from '../components/CategoryIcon'
import { OpenNow } from '../components/LocationHours'
import { LocationPicker } from '../components/LocationPicker'
import { ProductCard } from '../components/ProductCard'
import { ProductGrid } from '../components/ProductGrid'
import { Dot, buttonClass } from '../components/rx-ui'
import { categoryLabel } from '../lib/categories'
import { retrieveCart } from '../lib/data/cart'
import { fetchCatalogPage, getStorefront, getStorefrontCatalog, getStorefrontCategories, type Storefront } from '../lib/data/store'
import { categoryHref } from '../modules/layout/templates/nav/links'
import { StoreUnavailable } from './MainLayout'

export async function generateMetadata(): Promise<Metadata> {
  const storefront = await getStorefront()
  if (!storefront) return { title: 'Pharmacy' }
  const { displayName, tagline } = storefront.brand
  return { title: { absolute: tagline ? `${displayName} - ${tagline}` : displayName }, description: tagline || undefined }
}

export function NoLocations({ storefront }: { storefront: Storefront }) {
  const phone = storefront.brand.supportPhone
  const email = storefront.brand.supportEmail
  return <section className="mx-auto max-w-xl px-4 py-24 text-center">
    <h1 className="rx-display text-[2.25rem]">No pharmacy locations are open online</h1>
    {(phone || email) && <p className="mt-4 text-muted-foreground">{phone && <a href={`tel:${phone}`} className="rx-num font-medium text-foreground">{phone}</a>}{phone && email && ' · '}{email && <a href={`mailto:${email}`} className="font-medium text-foreground">{email}</a>}</p>}
  </section>
}

/** Location picker and product grid for the selected location (the shop page). */
export async function StoreCatalog({ storefront, title, eyebrow, category = null, search = '' }: { storefront: Storefront; title?: string; eyebrow?: string; category?: string | null; search?: string }) {
  const location = storefront.location!
  const categories = await getStorefrontCategories(location.id)
  const activeCategory = categories.some((entry) => entry.value === category) ? category : null
  const [catalog, cart] = await Promise.all([
    search ? fetchCatalogPage({ locationId: location.id, category: activeCategory, search, first: 50 }).then((page) => page.success ? page.data : null) : getStorefrontCatalog(location.id, activeCategory),
    retrieveCart(),
  ])
  const lockedReason = cart?.items.length ? 'Empty your cart to change pharmacy.' : null
  return <>
    <LocationPicker key={`picker-${location.id}`} location={location} locations={storefront.locations} hasMore={storefront.hasMoreLocations} nextCursor={storefront.nextLocationCursor} lockedReason={lockedReason} />
    {!location.onlineOrderingEnabled && <p role="status" className="mt-6 px-4 text-sm text-muted-foreground sm:px-8 xl:px-16"><span className="inline-flex items-baseline gap-2"><Dot tone="warn" />Online ordering is off at {location.name}. Call the pharmacy to order.</span></p>}
    {catalog
      ? <ProductGrid key={`${location.id}:${activeCategory || ''}:${search}`} locationId={location.id} orderingEnabled={location.onlineOrderingEnabled} initialPage={catalog} initialSearch={search} title={title} eyebrow={eyebrow} categories={categories} activeCategory={activeCategory} />
      : <p role="alert" className="px-4 py-14 text-sm text-destructive sm:px-8 xl:px-16">Products could not be loaded. Try again.</p>}
  </>
}

function serviceLine(location: PublicPharmacyLocationProjection) {
  if (!location.onlineOrderingEnabled) return { icon: Store, title: 'Online ordering is off at this pharmacy' }
  if (location.pickupEnabled && location.deliveryEnabled) return { icon: Truck, title: 'Pickup or delivery' }
  if (location.deliveryEnabled) return { icon: Truck, title: 'Delivery available' }
  return { icon: Store, title: location.pickupEnabled ? 'Order online, pick up in store' : location.name }
}

export async function HomePage() {
  const storefront = await getStorefront()
  if (!storefront) return <StoreUnavailable />
  if (!storefront.location) return <NoLocations storefront={storefront} />
  const { brand, location } = storefront
  const phone = location.phone || brand.supportPhone
  const [categories, catalog] = await Promise.all([getStorefrontCategories(location.id), getStorefrontCatalog(location.id)])
  const featured = (catalog?.items ?? []).filter((product) => product.imageUrl).slice(0, 4)
  const service = serviceLine(location)
  const headline = brand.tagline || brand.displayName

  const actions = [
    { label: 'Transfer prescription', href: '/prescriptions#transfer', icon: ArrowRightLeft },
    { label: 'Prescription history', href: '/account#account-prescriptions', icon: History },
    { label: 'Track an order', href: '/order-status', icon: PackageSearch },
  ]

  return <div className="mx-auto max-w-7xl px-4 pb-14 pt-4 sm:px-8 lg:pt-8">
    <section aria-labelledby="home-title" className="rx-welcome grid overflow-hidden rounded-3xl md:grid-cols-2">
      <div className="flex flex-col items-start justify-center px-6 py-7 sm:p-9 xl:px-14 xl:py-9">
        <p className="flex items-center gap-2 text-sm font-medium text-primary sm:text-base"><service.icon aria-hidden="true" className="size-5" />{service.title}</p>
        <h1 id="home-title" className="rx-editorial mt-4 max-w-[12ch] text-balance text-[2.9rem] sm:text-[3.5rem] xl:text-[4.25rem]">{headline}</h1>
        <p className="mt-4 max-w-[39ch] text-base leading-relaxed text-foreground/80 lg:text-lg">Manage prescriptions and shop for everyday essentials at {location.name}.</p>
        <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2 sm:gap-x-7">
          <Link href="/account#account-prescriptions" className={buttonClass}>Refill prescription</Link>
          <Link href="/products" className="inline-flex min-h-12 items-center gap-2 font-semibold text-primary hover:underline">Shop OTC<ArrowRight aria-hidden="true" className="size-4" /></Link>
        </div>
      </div>
      <div className="relative min-h-48 overflow-hidden sm:min-h-64 md:rounded-l-[45%_90%]">
        <Image src={brand.heroUrl || '/storefront/hero-pharmacist.jpg'} alt="" fill priority sizes="(max-width: 768px) 100vw, 610px" className="object-cover object-[50%_31%]" />
      </div>
    </section>

    {/* Phone only: today's hours and the phone number on one line. */}
    {(location.hours || phone) && <p className="flex min-h-11 items-center justify-between gap-3 pt-2 lg:hidden">
      {location.hours ? <OpenNow week={location.hours.pharmacy} timezone={location.timezone} label="Pharmacy" /> : <span />}
      {phone && <a href={`tel:${phone}`} className="inline-flex min-h-11 shrink-0 items-center gap-1.5 text-[14px] font-medium text-primary"><Phone aria-hidden="true" strokeWidth={1.7} className="size-4" />Call</a>}
    </p>}

    <nav aria-label="Pharmacy services" className="mt-3 grid divide-y divide-border border-y border-border sm:mt-6 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
      {actions.map(({ label, icon: Icon, href }) => <Link key={href} href={href} className="group flex items-center gap-3 py-3 font-medium hover:text-primary sm:px-4 sm:py-5 lg:px-7 lg:text-lg">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[var(--rx-wash)] text-primary lg:size-12"><Icon aria-hidden="true" strokeWidth={1.6} className="size-5 lg:size-6" /></span>
        {label}<ArrowRight aria-hidden="true" className="ml-auto size-5 shrink-0 text-primary transition-transform group-hover:translate-x-1" />
      </Link>)}
    </nav>
    {featured.length > 0 && <section aria-labelledby="featured-title" className="pt-8 sm:pt-12">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="featured-title" className="rx-editorial text-[1.75rem] sm:text-[2.6rem]">Featured products</h2>
        <Link href="/products" className="rx-serif inline-flex min-h-11 items-center gap-1.5 whitespace-nowrap text-[15px] text-primary hover:underline lg:text-[17px]">View all<span className="hidden lg:inline"> products</span><ArrowRight aria-hidden="true" className="hidden size-4 lg:block" /></Link>
      </div>
      <ul className="mt-4 grid grid-cols-2 gap-4 lg:mt-6 lg:grid-cols-4 lg:gap-6">
        {featured.map((product) => <li key={product.id} className="flex min-w-0"><ProductCard product={product} locationId={location.id} orderingEnabled={location.onlineOrderingEnabled} className="w-full" /></li>)}
      </ul>
    </section>}

    {categories.length > 0 && <nav aria-labelledby="departments-title" className="pt-10 sm:pt-14">
      <h2 id="departments-title" className="rx-editorial text-[1.75rem] sm:text-[2.6rem]">Shop by department</h2>
      <ul className="mt-5 grid grid-cols-2 gap-x-6 sm:grid-cols-3 lg:grid-cols-4">
        {categories.map((entry) => <li key={entry.value} className="border-b border-[var(--rx-rule)]"><Link href={categoryHref(entry.value)} className="flex min-h-12 items-center !justify-start gap-2.5 text-[15px] leading-tight"><CategoryIcon category={entry.value} />{categoryLabel(entry.value)}</Link></li>)}
      </ul>
    </nav>}
  </div>
}

export default HomePage
