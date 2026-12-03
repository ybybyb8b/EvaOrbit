import assert from "node:assert/strict";
import test from "node:test";
import { buildHomeHeadsUp } from "./home-heads-up.ts";
import { calculateLimitStatus } from "./nutrition.ts";
import type { DrinkLimit, DrinkLog, Subscription } from "./types.ts";

test("heads-up thresholds, manual renewal window and urgency order", () => {
  const limit = { id: 1, name: "奶茶", targetType: "milk_tea", period: "monthly", limitValue: 5, enabled: true } as DrinkLimit;
  const drinks = (count: number) => calculateLimitStatus(limit, Array.from({ length: count }, () => ({ drinkType: "milk_tea", name: "奶茶" } as DrinkLog)));
  const subscription = { id: 2, name: "iCloud+", status: "active", mode: "recurring", autoRenew: false, reminderEnabled: true, reminderDaysBefore: 3, nextRenewalOn: "2026-12-06", currentAmountMinor: 600, currency: "CNY" } as Subscription;
  const build = (count: number, items: Subscription[] = []) => buildHomeHeadsUp([drinks(count)], items, "2026-12-03");
  assert.deepEqual(build(3), []);
  assert.equal(build(4)[0].kind, "drink");
  assert.equal(build(5)[0].priority, 2);
  assert.equal(build(6)[0].priority, 0);
  assert.equal(build(0, [subscription])[0].kind, "subscription");
  assert.equal(build(0, [{ ...subscription, nextRenewalOn: "2026-12-07" }]).length, 0);
  assert.equal(build(0, [{ ...subscription, nextRenewalOn: "2026-12-02" }]).length, 0);
  for (const changes of [{ autoRenew: true }, { reminderEnabled: false }, { status: "paused" as const }, { status: "ended" as const }]) {
    assert.deepEqual(build(0, [{ ...subscription, ...changes }]), []);
  }
  const today = { ...subscription, nextRenewalOn: "2026-12-03" };
  const manual = { ...subscription, mode: "manual" as const, expiresOn: "2026-12-04", latestPayment: { amountMinor: 9900, currency: "CNY" } as Subscription["latestPayment"] };
  const manualReminder = build(0, [manual])[0];
  assert.equal(manualReminder.kind === "subscription" && manualReminder.amountMinor, 9900);
  assert.deepEqual(build(0, [{ ...manual, autoRenew: true }]), []);
  assert.deepEqual(build(6, [today]).map(item => item.kind), ["drink", "subscription"]);
  assert.deepEqual(build(4, [today]).map(item => item.kind), ["subscription", "drink"]);
  assert.deepEqual(buildHomeHeadsUp([{ ...drinks(4), limit: { ...limit, enabled: false } }], [], "2026-12-03"), []);
});
