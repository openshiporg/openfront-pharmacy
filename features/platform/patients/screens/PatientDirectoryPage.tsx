import { platformRequest } from '@/features/platform/lib/request'
import type { PatientSafeProjection } from '@/features/pharmacy/contracts'
import { OperationalPage } from '@/features/platform/components/OperationalPage'
import { label } from '@/features/platform/components/rx-ui'
import { formatDay } from '@/features/platform/lib/dates'
import { getStoreTimeZone } from '@/features/platform/lib/store-time-zone'

export async function PatientDirectoryPage() {
  const timeZone = await getStoreTimeZone()
  const response = await platformRequest<{ pharmacyPatientDirectory: PatientSafeProjection[] }>(`query { pharmacyPatientDirectory { id patientNumber displayName status preferredContactMethod identityVerificationStatus hasIdentityEvidence organizationNames prescriptionCount activeConsentCount latestConsentAt } }`)
  const rows = response.success ? response.data.pharmacyPatientDirectory : []
  // One pharmacy: its name on every row says nothing.
  const manyPharmacies = new Set(rows.flatMap((patient) => patient.organizationNames)).size > 1
  const items = rows.map((patient) => ({
    id: patient.id,
    href: `/dashboard/platform/patients/${patient.id}`,
    title: patient.displayName,
    subtitle: patient.patientNumber,
    status: patient.status,
    details: [
      ...(manyPharmacies ? [{ label: 'Pharmacy', value: patient.organizationNames.join(', ') || 'None' }] : []),
      { label: 'Preferred contact', value: patient.preferredContactMethod === 'sms' ? 'Text message' : label(patient.preferredContactMethod) },
      { label: 'Identity check', value: patient.hasIdentityEvidence ? label(patient.identityVerificationStatus) : 'Not recorded' },
      { label: 'Prescriptions', value: String(patient.prescriptionCount) },
      { label: 'Active consents', value: String(patient.activeConsentCount) },
      { label: 'Latest consent', value: patient.latestConsentAt ? formatDay(patient.latestConsentAt, timeZone) : 'None' },
    ],
  }))
  return <OperationalPage title="Patients" description="Manage patient profiles, safety history, and consent." items={items} emptyMessage="No patients yet" error={response.success ? undefined : response.error} attentionStatuses={['inactive', 'merged', 'restricted']} primaryAction={{ href: '/dashboard/platform/patients/create', label: 'Create patient' }} />
}
