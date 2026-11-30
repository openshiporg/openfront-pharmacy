'use client'

import { useEffect, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Callout, Field, Mono, RxButton as Button, TitleLine, humanize, statusTone } from '@/features/platform/components/rx-ui'
import { Input } from '@/components/ui/input'
import { fillLabel, type PharmacyFillWorkbench } from '@/features/pharmacy/fills'
import { loadFillHistoryAction } from '../actions/fillHistory'
import { loadFillPageAction, recordFillPolicyAction, releaseFillAction, reserveFillAction } from '../actions/fills'
import { type ActionValue, unwrapAction } from '@/features/platform/lib/action-result'
import { formatDateTime } from '@/features/platform/lib/dates'
import { OptionSelect } from '@/features/platform/components/OptionSelect'

const EVENT_LABELS: Record<string, string> = { reserved: 'Fill reserved', clinical_reviewed: 'Safety review saved', approved: 'Approved', filled: 'Filled and labelled', dispensed: 'Dispensed', picked_up: 'Picked up', released: 'Released', returned_to_stock: 'Returned to stock' }

export function PrescriptionFillWorkbench({ prescriptionId, workbench, setupOnly = false, onPolicyRecorded, timeZone, itemNames = {} }: { prescriptionId: string; workbench: PharmacyFillWorkbench; setupOnly?: boolean; onPolicyRecorded?: () => void; timeZone?: string | null; itemNames?: Record<string, string> }) {
  const router = useRouter()
  const [reason, setReason] = useState(''), [attested, setAttested] = useState(false)
  const [version, setVersion] = useState(''), [reference, setReference] = useState('')
  const [minutes, setMinutes] = useState(''), [partial, setPartial] = useState('')
  const [releaseReasons, setReleaseReasons] = useState<string[]>([])
  const [histories, setHistories] = useState<Record<string, ActionValue<typeof loadFillHistoryAction>>>({})
  const [extraPages, setExtraPages] = useState<PharmacyFillWorkbench[]>([])
  const [error, setError] = useState(''), [message, setMessage] = useState('')
  const [pending, startTransition] = useTransition()
  // Freeze the entire command after an ambiguous response, not only its key.
  const intent = useRef<{ target: string; run: () => Promise<{ status: string }> } | null>(null)
  useEffect(() => { setExtraPages([]); setHistories({}) }, [workbench])
  const ready = attested && reason.trim().length >= 8
  const run = (target: string, command: () => Promise<{ status: string }>) => {
    if (intent.current && intent.current.target !== target) { setError('The last step has not finished saving. Try it again, or reload the page, before starting another.'); return }
    const selected = intent.current || { target, run: command }
    intent.current = selected
    setError(''); setMessage('')
    startTransition(() => selected.run().then(result => { intent.current = null; if (result.status === 'configured') onPolicyRecorded?.(); setMessage(`Recorded: ${result.status.replaceAll('_', ' ')}.`); router.refresh() }).catch(cause => setError(cause instanceof Error ? cause.message : 'That could not be saved. Try again.')))
  }
  const fills = [...workbench.fills, ...extraPages.flatMap(page => page.fills)]
  const lastPage = extraPages.at(-1) || workbench
  return <section className="space-y-4" aria-label="Fills">
    <div className="grid gap-3 rounded-[6px] bg-muted/40 p-3.5 border border-border sm:p-4">
      <label className="grid gap-1.5 text-sm font-medium">Reason<Input value={reason} onChange={e => setReason(e.target.value)} minLength={8} /></label>
      <label className="flex items-start gap-2.5 text-sm"><input type="checkbox" checked={attested} onChange={e => setAttested(e.target.checked)} className="mt-0.5 size-4" />I am the pharmacist doing this step. My name is saved with it.</label>
    </div>
    {workbench.canConfigure && (setupOnly || !workbench.policyConfigured) && <details className="rounded-[6px] p-4 border border-border"><summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold">Fill policy</summary><div className="mt-3 grid gap-3 text-sm sm:grid-cols-2"><label>Policy version<Input value={version} onChange={e => setVersion(e.target.value)} /></label><label>Policy document or reference<Input value={reference} onChange={e => setReference(e.target.value)} /></label><label>Reservation lifetime (minutes)<Input type="number" min={1} value={minutes} onChange={e => setMinutes(e.target.value)} /></label><label>Partial-fill permission<OptionSelect value={partial} onValueChange={(value) => setPartial(value)}><option value="">Select reviewed policy</option><option value="no">Complete fill only</option><option value="yes">Allow partial fills</option></OptionSelect></label></div><fieldset className="my-3"><legend className="text-sm">Reasons a fill can be returned to stock</legend>{['cancelled', 'no_pickup', 'expired'].map(cause => <label key={cause} className="mr-4 inline-flex gap-2 text-sm"><input type="checkbox" checked={releaseReasons.includes(cause)} onChange={e => setReleaseReasons(current => e.target.checked ? [...current, cause] : current.filter(v => v !== cause))} />{cause.replaceAll('_', ' ')}</label>)}</fieldset><Button disabled={pending || !ready || !version.trim() || !reference.trim() || !Number.isInteger(Number(minutes)) || Number(minutes) < 1 || !partial || !releaseReasons.length} onClick={() => {
      const input = { prescriptionId, organizationId: workbench.organizationId, policy: { version, reference, consumeOn: 'first_dispense', allowPartial: partial === 'yes', reservationMinutes: Number(minutes), releaseReasons }, idempotencyKey: crypto.randomUUID(), reason, attested }
      run('policy', () => unwrapAction(recordFillPolicyAction(input)))
    }}>Save fill policy</Button></details>}
    {!setupOnly && <>
    {!workbench.policyConfigured && <Callout tone="warn" title="Fill policy not configured">A pharmacist with access to the whole pharmacy sets this policy.</Callout>}
    {workbench.items.map(item => <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 rounded-[6px] px-4 py-3 text-sm border border-border">{item.lineage === 'legacy' ? <TitleLine as="h3" titleClassName="text-sm" title="Legacy item" tone="warn" state="Needs review before filling" /> : <TitleLine as="h3" titleClassName="text-sm" title={itemNames[item.id] || 'Prescription item'} />}{item.originalReservable && <Button disabled={pending || !ready || !workbench.policyConfigured} onClick={() => {
      const input = { prescriptionId, prescriptionItemId: item.id, expectedItemVersion: item.itemVersion, idempotencyKey: crypto.randomUUID(), reason, attested }
      run(`reserve:${item.id}`, () => unwrapAction(reserveFillAction(input)))
    }}>Reserve first fill</Button>}</div>)}
    {!fills.length && <p className="text-sm text-muted-foreground">No fills recorded.</p>}
    {fills.map(fill => <article key={fill.id} className="space-y-3 rounded-[6px] p-4 border border-border"><header><TitleLine as="h3" title={`${fillLabel(fill)} · ${humanize(fill.kind)}`} tone={statusTone(fill.status)} state={humanize(fill.status)} />{fill.expiresAt && fill.creditState === 'reserved' && <p className="text-xs text-muted-foreground">Held until {formatDateTime(fill.expiresAt, timeZone)}</p>}</header><dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4"><Field label="Authorized"><Mono>{fill.authorizedQuantity}</Mono></Field><Field label="Dispensed"><Mono>{fill.quantityDispensed}</Mono></Field><Field label="Released"><Mono>{fill.quantityReleased}</Mono></Field><Field label="Reserved"><Mono>{fill.quantityRemaining}</Mono></Field></dl>{!['released', 'dispensed'].includes(fill.status) && <p className="text-xs text-muted-foreground">Reservation expires {formatDateTime(fill.expiresAt, timeZone)} · {fill.allowPartial ? 'Partial fills allowed' : 'Complete fills only'}</p>}
      {!['released', 'dispensed', 'ready'].includes(fill.status) && <div className="flex flex-wrap gap-2">{fill.releaseReasons.map(cause => <Button key={cause} variant="outline" disabled={pending || !ready || (cause === 'expired' && new Date(fill.expiresAt).getTime() > Date.now())} onClick={() => {
        const input = { prescriptionId, fillId: fill.id, expectedVersion: fill.version, cause, idempotencyKey: crypto.randomUUID(), reason, attested }
        run(`release:${fill.id}:${cause}`, () => unwrapAction(releaseFillAction(input)))
      }}>{cause === 'no_pickup' ? 'Release: not picked up' : `Release: ${cause.replaceAll('_', ' ')}`}</Button>)}</div>}
      <ol className="space-y-2 border-t border-dashed pt-3">{(histories[fill.id]?.events || fill.events).map(event => <li key={event.id} className="text-sm"><p className="font-medium capitalize">{EVENT_LABELS[event.action] || humanize(event.action)}{event.quantity > 0 && <Mono className="text-xs font-normal text-muted-foreground"> {event.quantity} units</Mono>}</p><p className="text-xs text-muted-foreground">{event.actorName} · {formatDateTime(event.occurredAt, timeZone)} · {event.reason || 'No note'}</p>{event.orderId && <a className="text-sm font-medium underline underline-offset-4" href={`/dashboard/platform/orders/${event.orderId}`}>Handoff {event.orderNumber || event.orderId}</a>}</li>)}</ol>{(histories[fill.id] ? histories[fill.id].hasMore : fill.hasMoreEvents) && <Button variant="outline" disabled={pending} onClick={() => startTransition(() => unwrapAction(loadFillHistoryAction({ prescriptionId, fillId: fill.id, after: histories[fill.id]?.nextCursor })).then(page => setHistories(current => ({ ...current, [fill.id]: { ...page, events: [...(current[fill.id]?.events || []), ...page.events] } }))).catch(cause => setError(cause instanceof Error ? cause.message : 'Unable to load history')))}>Full history</Button>}
    </article>)}
    <p className="text-xs tabular-nums text-muted-foreground">{fills.length} of {workbench.totalCount}</p>
    {lastPage.hasMore && <Button variant="outline" disabled={pending} onClick={() => startTransition(() => unwrapAction(loadFillPageAction({ prescriptionId, after: lastPage.nextCursor })).then(page => setExtraPages(current => [...current, page])).catch(cause => setError(cause instanceof Error ? cause.message : 'Unable to load more fills')))}>Load older fills</Button>}
    </>}
    {intent.current && error && <Button variant="outline" disabled={pending} onClick={() => run(intent.current!.target, intent.current!.run)}>Try again</Button>}
    {message && <Callout tone="muted">{message}</Callout>}{error && <Callout tone="danger">{error}</Callout>}
  </section>
}
