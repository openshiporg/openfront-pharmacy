import { platformRequest } from '@/features/platform/lib/request'
import type { PharmacyIntegrationStatusProjection } from '@/features/pharmacy/contracts'
import { OperationalPage } from '@/features/platform/components/OperationalPage'
import { ConfigureProviderButton } from '../components/ConfigureProviderButton'

const PROVIDER_TYPES: Record<string, string> = { erx: 'Electronic prescriptions', insurance: 'Insurance claims', tax: 'Sales tax', wholesaler: 'Wholesaler ordering', payment: 'Card payments', shipping: 'Delivery' }

export async function IntegrationBoundaryPage() {
  const response = await platformRequest<{ pharmacyIntegrationStatus: PharmacyIntegrationStatusProjection[] }>(`query { pharmacyIntegrationStatus { id name code providerType status externalValidationComplete hasValidationReference organizationName } }`)
  const items = response.success ? response.data.pharmacyIntegrationStatus.map((provider) => ({
    id: provider.id,
    title: provider.name,
    subtitle: PROVIDER_TYPES[provider.providerType] || provider.providerType,
    status: provider.status,
    details: [
      { label: 'Pharmacy', value: provider.organizationName },
      { label: 'Connection check', value: provider.externalValidationComplete ? 'Done' : 'Not done yet' },
      { label: 'Reference on file', value: provider.hasValidationReference ? 'Yes' : 'No' },
    ],
    actions: ['erx', 'insurance'].includes(provider.providerType) ? <ConfigureProviderButton providerId={provider.id} name={provider.name} providerType={provider.providerType} /> : undefined,
  })) : []
  return <OperationalPage title="Integration providers" description="Manage integration providers." items={items} emptyMessage="No integration providers yet" error={response.success ? undefined : response.error} attentionStatuses={['inactive', 'disabled', 'error', 'validation_required']} />
}
