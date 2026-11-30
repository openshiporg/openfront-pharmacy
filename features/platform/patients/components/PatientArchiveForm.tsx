'use client'

import { useState, useTransition, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'

import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Callout, RxButton as Button } from '@/features/platform/components/rx-ui'
import { setPatientArchivedAction } from '../actions'

/** Owner and pharmacist: hide a patient from the patient list and pickers, or bring them back. Records stay. */
export function PatientArchiveForm({ patientId, archived }: { patientId: string; archived: boolean }) {
  const router = useRouter()
  const [error, setError] = useState('')
  const [pending, startTransition] = useTransition()

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    setError('')
    startTransition(async () => {
      const result = await setPatientArchivedAction({ patientId, archived: !archived, reason: String(data.get('reason') || '').trim(), attested: data.get('attested') === 'on' })
      if (!result.success) return setError(result.error)
      toast.success(archived ? 'Patient restored' : 'Patient archived')
      router.refresh()
    })
  }

  return <form onSubmit={submit} className="grid gap-3">
    <p className="text-sm text-muted-foreground">{archived
      ? 'This patient is archived: hidden from the patient list and from new prescriptions. Their prescriptions, fills and payments are kept.'
      : 'Archiving hides this patient from the patient list and from new prescriptions. Their prescriptions, fills and payments are kept, and you can restore them later.'}</p>
    <div className="grid gap-1.5"><Label htmlFor="pa-reason">Reason</Label><Input id="pa-reason" name="reason" minLength={8} required /></div>
    <label className="flex min-h-11 items-center gap-2.5 text-sm"><input type="checkbox" name="attested" required className="size-5" />I am the pharmacist or owner making this change.</label>
    {error && <Callout tone="danger">{error}</Callout>}
    <Button type="submit" variant="outline" disabled={pending} className="w-fit">{pending ? 'Saving…' : archived ? 'Restore patient' : 'Archive patient'}</Button>
  </form>
}
