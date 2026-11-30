import { StoreThemeProvider } from '@/features/storefront/components/StoreTheme'
import type { Metadata } from 'next'
import { connection } from 'next/server'

import { getStorefront } from '@/features/storefront/lib/data/store'
import { rxFontClass } from '@/features/storefront/lib/fonts'
import { storeBrandStyle } from '@/features/storefront/lib/rx-brand'
import { MainLayout } from '@/features/storefront/screens/MainLayout'
import { StoreNotFound } from '@/features/storefront/screens/StoreNotFound'
import './(storefront)/vega.css'

// The tab reads "Page not found | Store name" like every other storefront page.
export async function generateMetadata(): Promise<Metadata> {
  const name = (await getStorefront())?.brand.displayName || 'Pharmacy'
  return { title: `Page not found | ${name}` }
}

// Unmatched URLs get the storefront's own 404 with its header and footer, not the bare Next.js page.
export default async function NotFound() {
  // Rendered per request: the store's brand and cart come from the database, never at build time.
  await connection()
  const storefront = await getStorefront()
  return <StoreThemeProvider><div className={`storefront-brand ${rxFontClass}`} style={storeBrandStyle(storefront?.brand.logoColor)}>
    <MainLayout><StoreNotFound /></MainLayout>
  </div></StoreThemeProvider>
}
