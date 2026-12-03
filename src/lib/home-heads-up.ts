import type { DrinkLimitStatus, Subscription } from "./types.ts";

export type HomeHeadsUp =
  | { kind: "drink"; id: number; name: string; count: number; limit: number; period: DrinkLimitStatus["limit"]["period"]; state: DrinkLimitStatus["state"]; priority: number }
  | { kind: "subscription"; id: number; name: string; days: number; date: string; amountMinor: number | null; currency: string; manual: boolean; priority: number };

/** Current reminders only; calendar browsing must not change their reference date. */
export function buildHomeHeadsUp(limits: DrinkLimitStatus[], subscriptions: Subscription[], today: string): HomeHeadsUp[] {
  const drinks: HomeHeadsUp[] = limits.filter(({ limit, count, state }) => limit.enabled && limit.limitValue > 0 && count > 0 && state !== "within_limit")
    .map(({ limit, count, state }) => ({ kind: "drink", id: limit.id, name: limit.name, count, limit: limit.limitValue, period: limit.period, state,
      priority: state === "exceeded_limit" ? 0 : state === "reached_limit" ? 2 : 4 }));
  const renewals: HomeHeadsUp[] = subscriptions.flatMap(item => {
    if (item.status !== "active" || item.autoRenew || !item.reminderEnabled) return [];
    const manual = item.mode === "manual";
    const date = manual ? item.expiresOn ?? item.nextRenewalOn : item.nextRenewalOn;
    const days = Math.round((Date.parse(date) - Date.parse(today)) / 86400000);
    if (!Number.isFinite(days) || days < 0 || days > item.reminderDaysBefore) return [];
    return [{ kind: "subscription", id: item.id, name: item.name, days, date, manual,
      amountMinor: manual ? item.latestPayment?.amountMinor ?? null : item.currentAmountMinor,
      currency: manual ? item.latestPayment?.currency ?? item.currency : item.currency, priority: days === 0 ? 1 : days === 1 ? 3 : 5 }];
  });
  return [...drinks, ...renewals].sort((a, b) => a.priority - b.priority || (a.kind === "subscription" && b.kind === "subscription" ? a.days - b.days : 0) || a.id - b.id);
}
