import Link from 'next/link'
import { platformRequest } from '@/features/platform/lib/request'
import type { PatientSafeProjection } from '@/features/pharmacy/contracts'
import { OperationalPage } from '@/features/platform/components/OperationalPage'
import { label } from '@/features/platform/components/rx-ui'
import { formatDay } from '@/features/platform/lib/dates'
import { getStoreTimeZone } from '@/features/platform/lib/store-time-zone'

export async function PatientDirectoryPage({ searchParams }: { searchParams?: Promise<{ archived?: string }> }) {
  const showArchived = (await searchParams)?.archived === '1'
  const timeZone = await getStoreTimeZone()
  const response = await platformRequest<{ pharmacyPatientDirectory: PatientSafeProjection[] }>(`query Directory($archived: Boolean) { pharmacyPatientDirectory(archived: $archived) { id patientNumber displayName archived status preferredContactMethod identityVerificationStatus hasIdentityEvidence organizationNames prescriptionCount activeConsentCount latestConsentAt } }`, { archived: showArchived })
  const rows = response.success ? response.data.pharmacyPatientDirectory : []
  // One pharmacy: its name on every row says nothing.
  const manyPharmacies = new Set(rows.flatMap((patient) => patient.organizationNames)).size > 1
  const items = rows.map((patient) => ({
    id: patient.id,
    href: `/dashboard/platform/patients/${patient.id}`,
    title: patient.displayName,
    subtitle: patient.patientNumber,
    status: patient.archived ? 'archived' : patient.status,
    details: [
      ...(manyPharmacies ? [{ label: 'Pharmacy', value: patient.organizationNames.join(', ') || 'None' }] : []),
      { label: 'Preferred contact', value: patient.preferredContactMethod === 'sms' ? 'Text message' : label(patient.preferredContactMethod) },
      { label: 'Identity check', value: patient.hasIdentityEvidence ? label(patient.identityVerificationStatus) : 'Not recorded' },
      { label: 'Prescriptions', value: String(patient.prescriptionCount) },
      { label: 'Active consents', value: String(patient.activeConsentCount) },
      { label: 'Latest consent', value: patient.latestConsentAt ? formatDay(patient.latestConsentAt, timeZone) : 'None' },
    ],
  }))
  return <OperationalPage title={showArchived ? "Archived patients" : "Patients"} description={showArchived ? "Patients hidden from the list and from new prescriptions. Their records are kept." : "Manage patient profiles, safety history, and consent."} toolbar={<Link href={showArchived ? "/dashboard/platform/patients" : "/dashboard/platform/patients?archived=1"} className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline-offset-4 hover:underline">{showArchived ? "Back to patients" : "Archived patients"}</Link>} items={items} emptyMessage={showArchived ? "No archived patients" : "No patients yet"} error={response.success ? undefined : response.error} attentionStatuses={['inactive', 'merged', 'restricted']} primaryAction={{ href: '/dashboard/platform/patients/create', label: 'Create patient' }} />
}
