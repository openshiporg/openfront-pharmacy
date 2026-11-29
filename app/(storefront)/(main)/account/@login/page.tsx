import type { Metadata } from 'next'
import { getCustomer } from '@/features/storefront/lib/data/user'
import { LoginPage } from '@/features/storefront/screens/LoginPage'

// Both account slots render for every visit; a signed-in customer's tab is named by the account page, not this one.
export async function generateMetadata(): Promise<Metadata> {
  return (await getCustomer()) ? {} : { title: 'Sign in' }
}

export default async function Page({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  const { from } = await searchParams
  return <LoginPage from={from} />
}
