/**
 * Delivery-slot availability — pure time logic (single source of truth for
 * the store and the checkout UI; no more duplicated inline hour checks).
 *
 * Model (store operates 7:00–23:00):
 * - Express 30/60: orderable while the promised delivery still lands by
 *   store close (30-min last order 22:30, 60-min last order 22:00).
 * - Standard 2 hrs (today): order by 20:00 so it lands by 22:00.
 * - Tomorrow slots: the slot datetime is TOMORROW at its start hour;
 *   orderable until 2 hours before the slot (prep lead). This fixes the
 *   old bug where "Tomorrow Afternoon" closed at 2pm *today*, leaving
 *   every slot dead by evening (user report 2026-12-29, 22:37).
 * There is always at least one bookable slot: overnight, tomorrow's
 * morning slot remains open until its 6 AM cutoff.
 */

export type SlotId =
  | "express-30"
  | "express-60"
  | "standard-2hr"
  | "scheduled-morning"
  | "scheduled-afternoon"
  | "scheduled-evening";

const EXPRESS_OPEN_MIN = 7 * 60; // 07:00
const STORE_CLOSE_MIN = 23 * 60; // 23:00 — deliveries must land by close
const STANDARD_LAST_ORDER_MIN = 20 * 60; // today 20:00 → lands 22:00
const SCHEDULED_LEAD_HOURS = 2;

// Tomorrow slot start hours (24h).
const SCHEDULED_START_HOUR: Partial<Record<SlotId, number>> = {
  "scheduled-morning": 8,
  "scheduled-afternoon": 12,
  "scheduled-evening": 16,
};

function atMinutes(day: Date, minutes: number): Date {
  const d = new Date(day);
  d.setHours(0, 0, 0, 0);
  d.setMinutes(minutes);
  return d;
}

function tomorrowAt(day: Date, hour: number): Date {
  const d = new Date(day);
  d.setDate(d.getDate() + 1);
  d.setHours(hour, 0, 0, 0);
  return d;
}

/** The moment after which this slot can no longer be ordered. */
export function slotCutoffDate(slotId: string, now: Date): Date {
  if (slotId === "express-30") return atMinutes(now, STORE_CLOSE_MIN - 30);
  if (slotId === "express-60") return atMinutes(now, STORE_CLOSE_MIN - 60);
  if (slotId === "standard-2hr") return atMinutes(now, STANDARD_LAST_ORDER_MIN);
  const startHour = SCHEDULED_START_HOUR[slotId as SlotId];
  if (startHour !== undefined) {
    const start = tomorrowAt(now, startHour);
    start.setHours(start.getHours() - SCHEDULED_LEAD_HOURS);
    return start;
  }
  return new Date(now.getTime() + 24 * 60 * 60 * 1000);
}

export function isSlotAvailableAt(slotId: string, now: Date): boolean {
  const minutes = now.getHours() * 60 + now.getMinutes();
  if (slotId === "express-30" || slotId === "express-60") {
    return minutes >= EXPRESS_OPEN_MIN && now < slotCutoffDate(slotId, now);
  }
  return now < slotCutoffDate(slotId, now);
}

function formatHour(d: Date): string {
  const h = d.getHours();
  const suffix = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return d.getMinutes() === 0 ? `${h12} ${suffix}` : `${h12}:${String(d.getMinutes()).padStart(2, "0")} ${suffix}`;
}

/** Human cutoff label, e.g. "Order by 6 AM" / "Order by 8 PM". */
export function slotCutoffLabel(slotId: string, now: Date = new Date()): string {
  if (slotId.startsWith("express")) return "Now";
  return `Order by ${formatHour(slotCutoffDate(slotId, now))}`;
}
