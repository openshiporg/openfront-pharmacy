import type { MetadataRoute } from 'next'
import { headers } from 'next/headers'

import { originFromHeaders } from '@/features/keystone/mcp-oauth/core'

/** Search engines may read the shop; the staff dashboard, accounts and checkout stay out. */
export default async function robots(): Promise<MetadataRoute.Robots> {
  const requestHeaders = await headers()
  const origin = originFromHeaders(requestHeaders)
  return {
    rules: [{ userAgent: '*', allow: '/', disallow: ['/dashboard', '/api', '/account', '/cart', '/checkout', '/order-status'] }],
    ...(origin ? { sitemap: `${origin}/sitemap.xml` } : {}),
  }
}
