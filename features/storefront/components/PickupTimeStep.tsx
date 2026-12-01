'use client'

import { useState } from 'react'

import type { PickupTimes } from '@/features/pharmacy/pickup-slots'
import { Notice, Pill, Track } from './rx-ui'

/**
 * Checkout's pickup time. While the pharmacy counter is open the customer takes "as soon as
 * possible" or a later time; while it is closed the next open times are offered and the first is
 * already chosen, so an order can always be placed. The chosen time is a hidden "pickupAt" field.
 */
export function PickupTimeStep({ times }: { times: PickupTimes }) {
  const all = times.groups.flatMap((group) => group.slots)
  const first = all[0]?.value ?? ''
  const [later, setLater] = useState(!times.openNow)
  const [chosen, setChosen] = useState(first)
  // A time that has passed while the page was open falls back to the earliest one still offered.
  const value = all.some((slot) => slot.value === chosen) ? chosen : first
  const scheduling = all.length > 0 && (later || !times.openNow)
  const group = times.groups.find((entry) => entry.slots.some((slot) => slot.value === value)) ?? times.groups[0]
  const clock = group?.slots.find((slot) => slot.value === value)?.label

  if (!all.length) return times.openNow ? <p className="text-sm text-muted-foreground">Ready in about {times.leadMinutes} minutes.</p> : null

  return <div className="grid min-w-0 gap-3" data-testid="pickup-time">
    <input type="hidden" name="pickupAt" value={scheduling ? value : ''} />
    <p className="text-sm font-semibold">Pickup time</p>
    {!times.openNow && <Notice>The pharmacy counter is closed right now. Choose a pickup time and your order will be ready then.</Notice>}
    {times.openNow && <Track label="Pickup time">
      <Pill active={!scheduling} onClick={() => setLater(false)}>As soon as possible</Pill>
      <Pill active={scheduling} onClick={() => setLater(true)}>Schedule for later</Pill>
    </Track>}
    {!scheduling && <p className="text-sm text-muted-foreground">Ready in about {times.leadMinutes} minutes.</p>}
    {scheduling && <>
      <div role="group" aria-label="Pickup day" className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">
        {times.groups.map((entry) => <Pill
          key={entry.label}
          active={entry.label === group?.label}
          className="shrink-0 whitespace-nowrap"
          // Keep the same clock time on the new day when that day offers it.
          onClick={() => setChosen((entry.slots.find((slot) => slot.label === clock) ?? entry.slots[0]).value)}
        >{entry.label}</Pill>)}
      </div>
      <div role="group" aria-label={`Pickup time, ${group?.label ?? ''}`} className="grid max-h-60 grid-cols-[repeat(auto-fill,minmax(6rem,1fr))] gap-2 overflow-y-auto p-0.5">
        {(group?.slots ?? []).map((slot) => <Pill key={slot.value} active={slot.value === value} className="rx-num whitespace-nowrap px-2" onClick={() => setChosen(slot.value)}>{slot.label}</Pill>)}
      </div>
      <p aria-live="polite" className="text-sm text-muted-foreground">
        Pickup {group?.label === 'Today' || group?.label === 'Tomorrow' ? group.label.toLowerCase() : `on ${group?.label ?? ''}`} at <strong className="rx-num text-foreground">{clock}</strong> · times in {times.timeZoneName}
      </p>
    </>}
  </div>
}
