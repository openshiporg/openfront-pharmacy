import Link from 'next/link'
import { RxButton as Button } from '@/features/platform/components/rx-ui'
import { platformRequest } from '@/features/platform/lib/request'
import type { PharmacyPrescriptionIntakeOptions } from '@/features/pharmacy/contracts'
import { TaskDataReadiness } from '@/features/platform/components/TaskDataReadiness'
import { TaskPage, TaskSection } from '@/features/platform/components/TaskPage'
import { roleCan } from '@/features/platform/lib/page-access'
import { PrescriptionIntakeForm } from '../components/PrescriptionIntakeForm'

export async function PrescriptionIntakePage() {
  const response = await platformRequest<{ pharmacyPrescriptionIntakeOptions: PharmacyPrescriptionIntakeOptions }>(`query { pharmacyPrescriptionIntakeOptions { organizations { id label scopeId detail } locations { id label scopeId detail } patients { id label scopeId detail } prescribers { id label scopeId detail } products { id label scopeId detail } } }`)
  if (!response.success) {
    // The link only shows to roles that can open the credential page; others are told who to ask.
    const canOpenCredentials = await roleCan('canManageUsers', 'canReviewPrescriptions')
    return <TaskPage parent={{ label: 'Prescriptions', href: '/platform/prescriptions' }} title="New prescription" state="Unavailable" tone="warn"><TaskSection title="Pharmacist licence review needed"><p className="text-sm">A prescription can be recorded by staff who manage prescriptions and have a pharmacist licence review on file.</p>{canOpenCredentials ? <Button asChild variant="outline" className="mt-4"><Link href="/dashboard/platform/credentials">Open credential review</Link></Button> : <p className="mt-2 text-sm text-muted-foreground">Ask a pharmacist or the store administrator to record it.</p>}</TaskSection></TaskPage>
  }
  const options = response.data.pharmacyPrescriptionIntakeOptions
  const missing = !options.organizations.length || !options.locations.length || !options.patients.length || !options.prescribers.length || !options.products.length
  return <TaskPage parent={{ label: 'Prescriptions', href: '/platform/prescriptions' }} title="New prescription"><TaskDataReadiness metrics={[{ label: 'Locations', value: options.locations.length }, { label: 'Patients', value: options.patients.length }, { label: 'Prescribers', value: options.prescribers.length }, { label: 'Eligible products', value: options.products.length }]} missingMessage={missing ? 'Add a location, patient, prescriber, and non-controlled product before recording a prescription.' : undefined} /><TaskSection title="Fill policy" action={<Link href="/dashboard/platform/credentials" className="text-[13px] font-medium underline underline-offset-4">Credential review</Link>}><p className="text-sm font-medium">Required before intake</p></TaskSection><TaskSection title="Intake details"><PrescriptionIntakeForm options={options} /></TaskSection></TaskPage>
}
