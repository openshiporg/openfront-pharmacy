// Order ahead for pharmacy pickup, the way Toast, Square and the chain pharmacies' order-ahead
// counters offer it: "as soon as possible" while the pharmacy counter is open, or a 15-minute
// pickup time inside counter hours, after the lead time, on any of the next seven days. When the
// counter is closed the first open times are offered instead of a dead end.

import type { DayHours } from './hours'

export const PICKUP_SLOT_MINUTES = 15
/** Time the counter needs to put an order together. */
export const PICKUP_LEAD_MINUTES = 30
/** Today plus the next six days: every weekday is offered once. */
export const PICKUP_DAYS = 7
const DATE = /^\d{4}-\d{2}-\d{2}$/

/** "2026-12-25, 2027-01-01" (commas, spaces or new lines) to sorted real calendar dates; null when any entry is not one. */
export function parseClosedDates(value: unknown): string[] | null {
  if (value === null || value === undefined) return []
  const entries = Array.isArray(value) ? value.map(String) : String(value).split(/[\s,;]+/)
  const dates = new Set<string>()
  for (const raw of entries) {
    const entry = raw.trim()
    if (!entry) continue
    if (!DATE.test(entry)) return null
    const [year, month, day] = entry.split('-').map(Number)
    const check = new Date(Date.UTC(year, month - 1, day))
    if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) return null
    dates.add(entry)
  }
  return dates.size > 60 ? null : [...dates].sort()
}

function safeZone(timeZone?: string | null) {
  try {
    if (timeZone) {
      new Intl.DateTimeFormat('en-US', { timeZone }).format(new Date())
      return timeZone
    }
  } catch {
    // An invalid saved zone falls back to the location default.
  }
  return 'America/New_York'
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

function clockReader(timeZone: string) {
  const formatter = new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  return (at: Date) => {
    const parts = Object.fromEntries(formatter.formatToParts(at).map((part) => [part.type, part.value]))
    return { date: `${parts.year}-${parts.month}-${parts.day}`, day: Math.max(0, WEEKDAYS.indexOf(parts.weekday)), time: `${parts.hour}:${parts.minute}` }
  }
}

function openAt(week: DayHours[], closed: Set<string>, clock: { date: string; day: number; time: string }) {
  if (closed.has(clock.date)) return false
  const hours = week[clock.day]
  return Boolean(hours && clock.time >= hours.open && clock.time < hours.close)
}

/** Whether the counter is open right now, so an order can be made "as soon as possible". */
export function pickupOpenNow(week: DayHours[], timeZone: string | null | undefined, closedDates: string[] = [], now = new Date()) {
  return openAt(week, new Set(closedDates), clockReader(safeZone(timeZone))(now))
}

/**
 * Every pickup time a customer can choose, earliest first: on the 15-minute grid, at least the lead
 * time from now, with the counter open both at that time and one lead time before it (so the order
 * can be put together after the counter opens).
 */
export function pickupSlots(week: DayHours[], timeZone: string | null | undefined, closedDates: string[] = [], now = new Date()): Date[] {
  if (!week.some(Boolean)) return []
  const read = clockReader(safeZone(timeZone))
  const closed = new Set(closedDates)
  const step = PICKUP_SLOT_MINUTES * 60_000
  const lead = PICKUP_LEAD_MINUTES * 60_000
  const days = new Set<string>()
  const slots: Date[] = []
  for (let at = Math.ceil((now.getTime() + lead) / step) * step; at - now.getTime() <= (PICKUP_DAYS + 1) * 86_400_000; at += step) {
    const clock = read(new Date(at))
    days.add(clock.date)
    if (days.size > PICKUP_DAYS) break
    if (!openAt(week, closed, clock) || !openAt(week, closed, read(new Date(at - lead)))) continue
    slots.push(new Date(at))
  }
  return slots
}

/** A customer who picked the first time and then typed a card number is not turned away for those minutes. */
const GRACE_MINUTES = 10

/** With no time chosen: as soon as possible (null) while the counter is open, else the first open time. */
export function defaultPickupTime(week: DayHours[], timeZone: string | null | undefined, closedDates: string[] = [], now = new Date()): Date | null {
  if (pickupOpenNow(week, timeZone, closedDates, now)) return null
  return pickupSlots(week, timeZone, closedDates, now)[0] ?? null
}

export type PickupTimeCheck = { ok: true; pickupAt: Date | null } | { ok: false; message: string }

/**
 * Server rule for the pickup time sent with an order. Empty means as soon as possible while the
 * counter is open; while it is closed the first open time is given, so an order is never refused
 * for being placed out of hours.
 */
export function checkPickupTime(week: DayHours[], timeZone: string | null | undefined, closedDates: string[], value: unknown, now = new Date()): PickupTimeCheck {
  if (value == null || value === '') {
    return { ok: true, pickupAt: defaultPickupTime(week, timeZone, closedDates, now) }
  }
  const at = new Date(String(value))
  if (typeof value !== 'string' || Number.isNaN(at.getTime())) return { ok: false, message: 'Choose a valid pickup time.' }
  const earlier = new Date(now.getTime() - GRACE_MINUTES * 60_000)
  if (at.getTime() <= now.getTime() || !pickupSlots(week, timeZone, closedDates, earlier).some((slot) => slot.getTime() === at.getTime())) {
    return { ok: false, message: 'That pickup time is no longer available. Choose another time.' }
  }
  return { ok: true, pickupAt: at }
}

// Advance a local YYYY-MM-DD calendar date independently of the length of that day.
function calendarDate(date: string, offset: number) {
  const value = new Date(date + 'T00:00:00Z')
  value.setUTCDate(value.getUTCDate() + offset)
  return value.toISOString().slice(0, 10)
}

/** "Today", "Tomorrow" or "Sat, Dec 5", on the location's calendar. */
export function pickupDayLabel(at: Date | string, timeZone: string | null | undefined, now = new Date()) {
  const zone = safeZone(timeZone)
  const read = clockReader(zone)
  const key = read(new Date(at)).date
  const today = read(now).date
  if (key === today) return 'Today'
  if (key === calendarDate(today, 1)) return 'Tomorrow'
  return new Intl.DateTimeFormat('en-US', { timeZone: zone, weekday: 'short', month: 'short', day: 'numeric' }).format(new Date(at))
}

export function pickupClockLabel(at: Date | string, timeZone: string | null | undefined) {
  return new Intl.DateTimeFormat('en-US', { timeZone: safeZone(timeZone), hour: 'numeric', minute: '2-digit' }).format(new Date(at))
}

/** "Eastern Time", for "Times in Eastern Time": never the raw "America/New_York". */
export function timeZoneName(timeZone: string | null | undefined, now = new Date()) {
  const zone = safeZone(timeZone)
  try {
    const name = new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'longGeneric' }).formatToParts(now).find((part) => part.type === 'timeZoneName')?.value
    if (name && !/^(GMT|UTC)/.test(name)) return name
  } catch {
    // Fall through to the city.
  }
  return `${(zone.split('/').pop() || zone).replace(/_/g, ' ')} time`
}

export type PickupGroup = { label: string; slots: Array<{ value: string; label: string }> }

/** The slots by day, as the checkout shows them. */
export function groupPickupSlots(slots: Date[], timeZone: string | null | undefined, now = new Date()): PickupGroup[] {
  const groups: PickupGroup[] = []
  for (const slot of slots) {
    const label = pickupDayLabel(slot, timeZone, now)
    const entry = { value: slot.toISOString(), label: pickupClockLabel(slot, timeZone) }
    const group = groups.find((item) => item.label === label)
    if (group) group.slots.push(entry)
    else groups.push({ label, slots: [entry] })
  }
  return groups
}

/** What checkout offers: whether "as soon as possible" can be chosen, and the times by day. */
export function pickupTimes(week: DayHours[], timeZone: string | null | undefined, closedDates: string[] = [], now = new Date()) {
  return {
    openNow: pickupOpenNow(week, timeZone, closedDates, now),
    leadMinutes: PICKUP_LEAD_MINUTES,
    timeZoneName: timeZoneName(timeZone, now),
    groups: groupPickupSlots(pickupSlots(week, timeZone, closedDates, now), timeZone, now),
  }
}
export type PickupTimes = ReturnType<typeof pickupTimes>

/**
 * A week with the closed dates of the next seven days written in as closed, so "Open now", the
 * hours table and checkout all say the same thing on a holiday.
 */
export function weekWithClosedDates(week: DayHours[], timeZone: string | null | undefined, closedDates: string[] = [], now = new Date()): DayHours[] {
  if (!closedDates.length) return week
  const read = clockReader(safeZone(timeZone))
  const closed = new Set(closedDates)
  const result = [...week]
  for (let offset = 0; offset < PICKUP_DAYS; offset += 1) {
    const clock = read(new Date(now.getTime() + offset * 86_400_000))
    if (closed.has(clock.date)) result[clock.day] = null
  }
  return result
}
