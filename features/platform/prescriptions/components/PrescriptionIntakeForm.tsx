'use client'

import { useMemo, useState, useTransition } from 'react'
import { RxButton as Button } from '@/features/platform/components/rx-ui'
import { Input } from '@/components/ui/input'
import type { PharmacyPrescriptionIntakeOptions } from '@/features/pharmacy/contracts'
import { intakePrescriptionAction } from '../actions'
import { unwrapAction } from '@/features/platform/lib/action-result'
import { OptionSelect } from '@/features/platform/components/OptionSelect'
import { PlatformDateInput } from '@/features/platform/components/PlatformDateTime'

// Days are counted from the pharmacy's own calendar day (the location option's detail), not the browser's or UTC.
function relativeDateInput(days: number, today?: string | null) {
  const base = today && /^\d{4}-\d{2}-\d{2}$/.test(today) ? Date.parse(`${today}T12:00:00.000Z`) : Date.now()
  return new Date(base + days * 86_400_000).toISOString().slice(0, 10)
}

export function PrescriptionIntakeForm({ options }: { options: PharmacyPrescriptionIntakeOptions }) {
  const [organizationId, setOrganizationId] = useState(options.organizations[0]?.id || '')
  const locations = useMemo(() => options.locations.filter((entry) => entry.scopeId === organizationId), [options.locations, organizationId])
  const [locationId, setLocationId] = useState(locations[0]?.id || '')
  const [patientId, setPatientId] = useState(options.patients.find((entry) => entry.scopeId === organizationId)?.id || '')
  const [prescriberId, setPrescriberId] = useState((options.prescribers.find((entry) => entry.scopeId === organizationId && entry.detail === 'validated') || options.prescribers.find((entry) => entry.scopeId === organizationId))?.id || '')
  const products = options.products.filter((entry) => entry.scopeId === locationId)
  const [productId, setProductId] = useState(products[0]?.id || '')
  const [prescriptionNumber, setPrescriptionNumber] = useState('')
  const [source, setSource] = useState('paper')
  const pharmacyDay = options.locations.find((entry) => entry.id === locationId)?.detail || locations[0]?.detail
  const [writtenAt, setWrittenAt] = useState(relativeDateInput(0, pharmacyDay))
  const [expiresAt, setExpiresAt] = useState(relativeDateInput(180, pharmacyDay))
  const [medicationName, setMedicationName] = useState('')
  const [sig, setSig] = useState('')
  const [quantity, setQuantity] = useState(1)
  const [refills, setRefills] = useState(0)
  const [reason, setReason] = useState('')
  const [attested, setAttested] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [pending, startTransition] = useTransition()

  function submit() {
    setMessage(''); setError('')
    startTransition(() => unwrapAction(intakePrescriptionAction({
      organizationId, locationId, patientId, prescriberId, prescriptionNumber, source, writtenAt, expiresAt,
      items: [{ productId, medicationName, sig, quantity, refillsAuthorized: refills, substitutionAllowed: false }],
      reason, attested,
    })).then((result) => setMessage(`Prescription recorded (${String(result.status).replaceAll('_', ' ')}).`)).catch((cause) => setError(cause instanceof Error ? cause.message : 'The prescription could not be recorded. Try again.')))
  }

  const ready = organizationId && locationId && patientId && prescriberId && productId && prescriptionNumber.trim() && source && writtenAt && expiresAt && new Date(expiresAt).getTime() > new Date(writtenAt).getTime() && medicationName.trim() && sig.trim() && quantity > 0 && reason.trim().length >= 8 && attested
  return <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
    {options.organizations.length > 1 && <label className="text-sm">Organization<OptionSelect value={organizationId} onValueChange={(value) => { setOrganizationId(value); setLocationId(''); setPatientId(''); setPrescriberId(''); setProductId('') }} className="mt-2">{options.organizations.map((entry) => <option key={entry.id} value={entry.id}>{entry.label}</option>)}</OptionSelect></label>}
    <label className="text-sm">Location<OptionSelect value={locationId} onValueChange={(value) => { setLocationId(value); setProductId('') }} className="mt-2"><option value="">Select</option>{locations.map((entry) => <option key={entry.id} value={entry.id}>{entry.label}</option>)}</OptionSelect></label>
    <label className="text-sm">Patient<OptionSelect value={patientId} onValueChange={(value) => setPatientId(value)} className="mt-2"><option value="">Select</option>{options.patients.filter((entry) => entry.scopeId === organizationId).map((entry) => <option key={entry.id} value={entry.id}>{entry.label} · {entry.detail}</option>)}</OptionSelect></label>
    <label className="text-sm">Prescriber<OptionSelect value={prescriberId} onValueChange={(value) => setPrescriberId(value)} className="mt-2"><option value="">Select</option>{options.prescribers.filter((entry) => entry.scopeId === organizationId).map((entry) => <option key={entry.id} value={entry.id}>{entry.label}{entry.detail === 'validated' ? '' : ' · licence not checked'}</option>)}</OptionSelect>{prescriberId && options.prescribers.find((entry) => entry.id === prescriberId)?.detail !== 'validated' && <span className="mt-1 block text-xs text-amber-700 dark:text-amber-400">This prescriber&apos;s licence has not been checked. Record it under Credential review before saving.</span>}</label>
    <label className="text-sm">Prescription number<Input value={prescriptionNumber} onChange={(event) => setPrescriptionNumber(event.target.value)} className="mt-2" /></label>
    <label className="text-sm">Source<OptionSelect value={source} onValueChange={(value) => setSource(value)} className="mt-2"><option value="paper">Paper</option><option value="phone">Phone</option></OptionSelect><span className="mt-1 block text-xs text-muted-foreground">Paper and phone prescriptions are entered here. Electronic prescriptions are not received yet.</span></label>
    <label className="text-sm">Written date<PlatformDateInput value={writtenAt} max={relativeDateInput(0, pharmacyDay)} onChange={(value) => setWrittenAt(value)} className="mt-2" /></label>
    <label className="text-sm">Expiration date<PlatformDateInput value={expiresAt} min={writtenAt || relativeDateInput(0, pharmacyDay)} onChange={(value) => setExpiresAt(value)} className="mt-2" /></label>
    <label className="text-sm">Product<OptionSelect value={productId} onValueChange={(value) => { setProductId(value); const selected = products.find((entry) => entry.id === value); if (selected) setMedicationName(selected.label) }} className="mt-2"><option value="">Select</option>{products.map((entry) => <option key={entry.id} value={entry.id}>{entry.label} · {entry.detail}</option>)}</OptionSelect></label>
    <label className="text-sm">Medication as written<Input value={medicationName} onChange={(event) => setMedicationName(event.target.value)} className="mt-2" /></label>
    <label className="text-sm">Directions<Input value={sig} onChange={(event) => setSig(event.target.value)} className="mt-2" /></label>
    <label className="text-sm">Quantity<Input type="number" min={1} value={quantity} onChange={(event) => setQuantity(Number(event.target.value))} className="mt-2" /></label>
    <label className="text-sm">Authorized refills<Input type="number" min={0} value={refills} onChange={(event) => setRefills(Number(event.target.value))} className="mt-2" /></label>
    <label className="text-sm sm:col-span-2">How it was verified<Input value={reason} onChange={(event) => setReason(event.target.value)} placeholder="e.g. Paper prescription seen at the counter" className="mt-2" /></label>
    <label className="flex items-start gap-3 text-sm sm:col-span-2"><input type="checkbox" checked={attested} onChange={(event) => setAttested(event.target.checked)} className="mt-1" /><span>I am the pharmacist who checked this prescription and its dates against the original. My name is saved with it.</span></label>
    <div className="sm:col-span-2"><Button disabled={pending || !ready} onClick={submit}>Save prescription</Button></div>
    {message && <p className="rounded-[5px] bg-teal-50 p-3 text-sm text-teal-800 sm:col-span-2">{message}</p>}
    {error && <p className="rounded-[5px] bg-red-50 p-3 text-sm text-red-800 sm:col-span-2">{error}</p>}
  </div>
}
