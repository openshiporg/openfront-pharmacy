import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ChevronRight, Phone, ShieldCheck, Store, Truck } from 'lucide-react'

import { AddProductButton } from '../components/AddProductButton'
import { ProductCard } from '../components/ProductCard'
import { OpenNow } from '../components/LocationHours'
import { ProductImage } from '../components/ProductImage'
import { Notice } from '../components/rx-ui'
import { prescriptionRequirementLabel, publicCatalogAvailability } from '../lib/catalog-availability'
import { categoryLabel } from '../lib/categories'
import { fetchCatalogPage, getStorefrontProduct } from '../lib/data/store'
import { formatAddress, formatMoney } from '../lib/money'
import { categoryHref } from '../modules/layout/templates/nav/links'

type Props = { params: Promise<{ handle: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { handle } = await params
  const result = await getStorefrontProduct(decodeURIComponent(handle))
  if (!result) return { title: 'Product not found' }
  return { title: result.product.title, description: result.product.description || undefined }
}

function Section({ icon: Icon, title, children }: { icon: typeof Phone; title: string; children: React.ReactNode }) {
  return <section className="py-5">
    <h2 className="rx-serif flex items-center gap-2.5 text-[20px]"><Icon aria-hidden="true" strokeWidth={1.7} className="size-5 text-primary" />{title}</h2>
    <div className="mt-2 pl-[30px] text-[15px] leading-relaxed text-foreground/85">{children}</div>
  </section>
}

export async function ProductPage({ params }: Props) {
  const { handle } = await params
  const result = await getStorefrontProduct(decodeURIComponent(handle))
  if (!result) notFound()
  const { product, location, storefront } = result
  const availability = publicCatalogAvailability(product)
  const requirement = prescriptionRequirementLabel(product.prescriptionRequirement)
  const price = formatMoney(product.priceAmount, product.currencyCode)
  const canBuy = location.onlineOrderingEnabled && availability.canOrder
  const relatedPage = product.category ? await fetchCatalogPage({ locationId: location.id, category: product.category, first: 5 }).catch(() => null) : null
  let related = relatedPage?.success ? relatedPage.data.items.filter((entry) => entry.id !== product.id) : []
  if (related.length < 4) {
    const more = await fetchCatalogPage({ locationId: location.id, first: 8 }).catch(() => null)
    if (more?.success) related = [...related, ...more.data.items.filter((entry) => entry.id !== product.id && !related.some((existing) => existing.id === entry.id))]
  }
  related = related.slice(0, 4)
  const phone = location.phone || storefront.brand.supportPhone
  const address = formatAddress(location.address)
  const methods = [location.pickupEnabled && { key: 'pickup', label: 'Pickup', icon: Store }, location.deliveryEnabled && { key: 'delivery', label: 'Delivery', icon: Truck }].filter(Boolean) as Array<{ key: string; label: string; icon: typeof Store }>

  return <div className="mx-auto max-w-7xl px-4 pb-28 pt-2 sm:px-8 sm:pb-16 lg:pt-5">
    <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-[14px] text-muted-foreground">
      <Link href="/products" className="inline-flex min-h-10 items-center hover:text-primary">Shop</Link>
      {product.category && <><ChevronRight aria-hidden="true" className="size-3.5 shrink-0" /><Link href={categoryHref(product.category)} className="inline-flex min-h-10 items-center truncate hover:text-primary">{categoryLabel(product.category)}</Link></>}
    </nav>

    <div className="mt-3 grid gap-6 md:grid-cols-2 md:gap-10 lg:mt-5 lg:items-center xl:gap-20">
      <div className="rx-photo relative aspect-[4/3] overflow-hidden rounded-3xl sm:aspect-square">
        <ProductImage src={product.imageUrl} alt={product.title} fallbackLabel={product.title} sizes="(max-width: 768px) 100vw, 560px" />
        {requirement && <span className="rx-plate absolute left-3 top-3 px-2 py-0.5 text-[13px] font-semibold">{requirement}</span>}
      </div>
      <div className="min-w-0">
        <p className="text-sm font-medium text-primary">{storefront.brand.displayName}</p>
        <h1 className="rx-editorial mt-2 text-4xl lg:text-5xl">{product.title}</h1>
        <p className="mt-2 inline-flex items-center gap-1.5 text-[14px] text-muted-foreground"><span className={`size-2 rounded-full ${availability.canOrder ? 'bg-emerald-600' : 'bg-muted-foreground/50'}`} aria-hidden="true" />{availability.canOrder ? 'In stock' : 'Unavailable'}<span className="text-foreground/30">·</span>SKU <span className="rx-num">{product.sku}</span></p>
        <p className="rx-display rx-num mt-5 text-3xl">{price}</p>
        {product.description && <p className="mt-4 text-base leading-relaxed text-foreground/85">{product.description}</p>}

        <div className="mt-5 hidden sm:block">
          {canBuy
            ? <AddProductButton locationId={location.id} productId={product.id} align="start" withQuantity className="w-full" />
            : <Notice>{location.onlineOrderingEnabled ? 'Unavailable at this pharmacy.' : 'Online ordering is off at this pharmacy. Call to order.'}</Notice>}
        </div>

        {methods.length > 0 && <div className="mt-6 rounded-2xl bg-[var(--rx-wash)] p-5">
          <ul className="flex flex-wrap gap-5">{methods.map((method) => <li key={method.key} className="flex items-center gap-2 font-semibold"><method.icon aria-hidden="true" strokeWidth={1.7} className="size-5 text-primary" />{method.label}</li>)}</ul>
          <Link href="/prescriptions#location" className="mt-3 block text-[15px] hover:underline">{location.name}</Link>
          {address && <p className="text-sm text-muted-foreground">{address}</p>}
          {location.hours && <OpenNow week={location.hours.pharmacy} timezone={location.timezone} label="Pharmacy" />}
        </div>}
      </div>
    </div>

    <div className="mt-8 grid border-y border-border sm:grid-cols-2 sm:gap-10">
      <Section icon={ShieldCheck} title="Prescription">{requirement ? `${requirement}. The pharmacy reviews this item before it is released.` : 'No prescription needed.'}</Section>
      <Section icon={Phone} title="Questions">Ask a pharmacist before use if you take other medicines or have a health condition.{phone && <> Call <a href={`tel:${phone}`} className="rx-num font-medium text-primary hover:underline">{phone}</a>.</>}</Section>
    </div>

    {related.length > 0 && <aside aria-labelledby="related-title" className="mt-10">
      <h2 id="related-title" className="rx-editorial text-3xl sm:text-4xl">Related products</h2>
      <ul className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-4 lg:gap-6">
        {related.map((entry) => <li key={entry.id} className="flex min-w-0"><ProductCard product={entry} locationId={location.id} orderingEnabled={location.onlineOrderingEnabled} className="w-full" /></li>)}
      </ul>
    </aside>}

    {/* Keeps the end of the page (footer, theme switch, emergency line) clear of the phone buy bar below. */}
    <style>{`@media (max-width: 639px) { .storefront-brand footer { padding-bottom: calc(76px + env(safe-area-inset-bottom)); } }`}</style>
    <div className="fixed inset-x-0 bottom-0 z-40 border-t border-[var(--rx-rule)] bg-card px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:hidden">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0"><p className="truncate text-[15px] font-semibold">{product.title}</p><p className="rx-num text-[15px] text-primary">{price}</p></div>
        {canBuy ? <AddProductButton locationId={location.id} productId={product.id} label="Add to cart" className="min-h-11 px-5 text-[16px]" /> : <span className="text-sm text-muted-foreground">Unavailable</span>}
      </div>
    </div>
  </div>
}

export default ProductPage
