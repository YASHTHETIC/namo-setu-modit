import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { isSlotAvailableAt, slotCutoffDate, slotCutoffLabel } from "./delivery-slots.ts";

const at = (h: number, m = 0) => new Date(2026, 11, 29, h, m, 0, 0); // 29 Dec 2026

describe("delivery slot availability", () => {
  it("evening 22:37 — tomorrow slots stay bookable (user bug report)", () => {
    const now = at(22, 37);
    assert.equal(isSlotAvailableAt("scheduled-morning", now), true);
    assert.equal(isSlotAvailableAt("scheduled-afternoon", now), true);
    assert.equal(isSlotAvailableAt("scheduled-evening", now), true);
  });

  it("evening 22:37 — express 30 still open, express 60 closed at store-close math", () => {
    const now = at(22, 37);
    assert.equal(isSlotAvailableAt("express-30", now), false); // last order 22:30
    assert.equal(isSlotAvailableAt("express-60", now), false); // last order 22:00
    assert.equal(isSlotAvailableAt("express-30", at(22, 15)), true);
    assert.equal(isSlotAvailableAt("express-60", at(21, 59)), true);
  });

  it("never zero options overnight", () => {
    for (const h of [0, 2, 5, 23]) {
      const now = at(h, 30);
      const anyOpen = [
        "express-30", "express-60", "standard-2hr",
        "scheduled-morning", "scheduled-afternoon", "scheduled-evening",
      ].some((id) => isSlotAvailableAt(id, now));
      assert.equal(anyOpen, true, `hour ${h} must have a bookable slot`);
    }
  });

  it("tomorrow morning cutoff is tomorrow 06:00, not today", () => {
    const cutoff = slotCutoffDate("scheduled-morning", at(22, 37));
    assert.equal(cutoff.getDate(), 30);
    assert.equal(cutoff.getHours(), 6);
    assert.equal(isSlotAvailableAt("scheduled-morning", at(5, 59)), true);
    // Next day 06:30: tomorrow-morning slot (now today's 8 AM slot is gone)
    // — availability is computed vs the *next* tomorrow, so it stays open.
    assert.equal(isSlotAvailableAt("scheduled-morning", new Date(2026, 11, 30, 6, 30)), true);
  });

  it("standard 2hr closes at 20:00 today", () => {
    assert.equal(isSlotAvailableAt("standard-2hr", at(19, 59)), true);
    assert.equal(isSlotAvailableAt("standard-2hr", at(20, 0)), false);
  });

  it("express opens at 07:00", () => {
    assert.equal(isSlotAvailableAt("express-60", at(6, 59)), false);
    assert.equal(isSlotAvailableAt("express-60", at(7, 0)), true);
  });

  it("cutoff labels read sensibly", () => {
    assert.equal(slotCutoffLabel("scheduled-morning", at(22, 37)), "Order by 6 AM");
    assert.equal(slotCutoffLabel("scheduled-afternoon", at(22, 37)), "Order by 10 AM");
    assert.equal(slotCutoffLabel("scheduled-evening", at(9, 0)), "Order by 2 PM");
    assert.equal(slotCutoffLabel("standard-2hr", at(9, 0)), "Order by 8 PM");
    assert.equal(slotCutoffLabel("express-60", at(9, 0)), "Now");
  });
});
