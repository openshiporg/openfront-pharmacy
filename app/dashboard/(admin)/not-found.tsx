import Link from 'next/link'

export const metadata = { title: 'Page not available' }

/**
 * Shown inside the staff dashboard when a page is outside the signed-in role or the record
 * does not exist, so staff stay in the dashboard instead of landing on the storefront 404.
 */
export default function DashboardNotFound() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 py-16 md:px-6">
      <h1 className="text-xl font-semibold text-foreground">You can&apos;t open this page</h1>
      <p className="text-sm text-muted-foreground">
        Either your role does not include it, or the record is no longer there. If you need it for your work, ask the store administrator to add it to your role.
      </p>
      <div>
        <Link href="/dashboard/platform/overview" className="inline-flex min-h-11 items-center rounded-[6px] bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90">
          Back to Overview
        </Link>
      </div>
    </main>
  )
}
