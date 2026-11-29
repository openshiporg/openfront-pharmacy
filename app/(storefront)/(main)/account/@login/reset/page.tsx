import type { Metadata } from 'next'
import { getCustomer } from '@/features/storefront/lib/data/user'
import { ResetPasswordPage } from '@/features/storefront/screens/ResetPasswordPage'

// Both account slots render for every visit; a signed-in customer's tab is named by the account page, not this one.
export async function generateMetadata(): Promise<Metadata> {
  return (await getCustomer()) ? {} : { title: 'Reset password' }
}

export default async function Page({ searchParams }: { searchParams: Promise<{ token?: string; email?: string }> }) {
  const { token, email } = await searchParams
  return <ResetPasswordPage token={token} email={email} />
}
