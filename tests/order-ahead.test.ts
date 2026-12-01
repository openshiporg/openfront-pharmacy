// Order ahead: the pickup times the pharmacy counter offers, and what the server accepts.
// Run: npx tsx tests/order-ahead.test.ts
import assert from "node:assert/strict";
import { checkPickupTime, pickupSlots, pickupOpenNow, pickupTimes, weekWithClosedDates } from "../features/pharmacy/pickup-slots";
import { normalizeWeeklyHours, weeklyHoursError, DEFAULT_WEEK } from "../features/pharmacy/hours";
const zone = "America/New_York"; const week = DEFAULT_WEEK; // Sun closed, Mon-Fri 9-19, Sat 9-17
const local = (d: Date) => new Intl.DateTimeFormat("en-US", { timeZone: zone, weekday: "short", hour: "numeric", minute: "2-digit" }).format(d);
let now = new Date("2026-11-30T19:32:00Z"); // Mon 2:32pm
assert.equal(pickupOpenNow(week, zone, [], now), true);
let slots = pickupSlots(week, zone, [], now);
assert.equal(local(slots[0]), "Mon 3:15 PM");
assert.equal(local(slots.filter(s => local(s).startsWith("Mon")).at(-1)!), "Mon 6:45 PM");
assert.equal(checkPickupTime(week, zone, [], "", now).ok && (checkPickupTime(week, zone, [], "", now) as any).pickupAt, null);
now = new Date("2026-12-01T01:30:00Z"); // Mon 8:30pm closed
assert.equal(pickupOpenNow(week, zone, [], now), false);
slots = pickupSlots(week, zone, [], now);
assert.equal(local(slots[0]), "Tue 9:30 AM");
assert.equal(local((checkPickupTime(week, zone, [], null, now) as any).pickupAt), "Tue 9:30 AM");
assert.equal(checkPickupTime(week, zone, [], "2026-12-01T13:00:00.000Z", now).ok, false); // 8am, before open
assert.equal(checkPickupTime(week, zone, [], slots[3].toISOString(), now).ok, true);
assert.equal(local(pickupSlots(week, zone, ["2026-12-01"], now)[0]), "Wed 9:30 AM");
assert.equal(weekWithClosedDates(week, zone, ["2026-12-01"], now)[2], null);
const t = pickupTimes(week, zone, [], now); assert.equal(t.groups[0].label, "Tomorrow"); assert.equal(t.timeZoneName, "Eastern Time");
assert.ok(!t.groups.some(g => g.label.startsWith("Sun")));
assert.deepEqual(normalizeWeeklyHours({ store: week, pharmacy: week, closedDates: ["2026-12-25"] })?.closedDates, ["2026-12-25"]);
assert.equal(normalizeWeeklyHours({ store: week, pharmacy: week })?.closedDates, undefined);
assert.match(weeklyHoursError({ store: week, pharmacy: week, closedDates: ["12/25"] }) || "", /Closed dates/);
console.log("pharmacy slots ok");
