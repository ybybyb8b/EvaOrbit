import type { HealthRecord, SymptomEpisode, SymptomFollowUp, SymptomLink, MedicationDoseEvent } from "./types.ts";
import { dateInEvaOrbit } from "./time.ts";

export const changes = {
  better: ["好一些了", "Better"], same: ["没变化", "Unchanged"], worse: ["更严重了", "Worse"],
  recovered: ["已恢复", "Recovered"], reopened: ["再次出现", "Reopened"], note: ["补充记录", "Note"],
};
export const severityLabels = { mild: ["轻度", "Mild"], moderate: ["中度", "Moderate"], severe: ["重度", "Severe"] };
export const severityKeys = ["mild", "moderate", "severe"] as const;
export function severityKey(value: unknown) {
  if (typeof value !== "string") return undefined;
  const raw = value.trim().toLowerCase();
  return severityKeys.find(key => key === raw || severityLabels[key][0] === raw);
}
export function severityText(value: unknown, english: boolean) {
  const key = severityKey(value);
  return key ? severityLabels[key][english ? 1 : 0] : String(value ?? "");
}

export function symptomTimelineCopy(item: Pick<import("./types.ts").TimelineEvent, "eventType" | "metadata" | "detail">, english: boolean) {
  const meta = item.metadata;
  if (item.eventType === "health.symptom") {
    const details = meta.details as HealthRecord["details"] | undefined;
    const severity = severityText(details?.severity, english);
    return { summary: [english ? "Onset" : "首次出现", severity].filter(Boolean).join(" · "),
      detail: item.detail === "symptom" ? "" : item.detail };
  }
  if (item.eventType !== "health.follow_up") return null;
  const change = meta.change as SymptomFollowUp["change"];
  const label = Object.hasOwn(changes, change) ? changes[change][english ? 1 : 0] : (english ? "Follow-up" : "跟进");
  const summary = [label, severityText(meta.severity, english)].filter(Boolean).join(" · ");
  // Old cached events only have a formatted detail. Strip the generated prefix, never translate free text.
  const prefix = [change !== "note" && Object.hasOwn(changes, change) && changes[change][0], severityText(meta.severity, false)].filter(Boolean).join(" · ");
  const detail = typeof meta.followUpNotes === "string" ? meta.followUpNotes :
    prefix && item.detail.startsWith(prefix + " · ") ? item.detail.slice(prefix.length + 3) : item.detail === prefix ? "" : item.detail;
  return { summary, detail };
}
export const relatedTypes = ["visit", "test", "treatment", "medication"];
export const linkKey = (link: SymptomLink) => link.kind + ":" + link.id;
export function validEpisode(episode: SymptomEpisode) {
  const id = (value: number) => Number.isSafeInteger(value) && value > 0;
  return Boolean(episode && Array.isArray(episode.updates) && Array.isArray(episode.links)
    && episode.updates.every(row => row && id(row.id) && typeof row.notes === "string" && typeof row.hasExplicitTime === "boolean"
      && typeof row.occurredAt === "string" && Number.isFinite(Date.parse(row.occurredAt)) && Object.hasOwn(changes, row.change)
      && (row.severity === undefined || severityKey(row.severity)))
    && episode.links.every(link => link && id(link.id) && (link.kind === "record" || link.kind === "dose"))
    && new Set(episode.updates.map(row => row.id)).size === episode.updates.length
    && new Set(episode.links.map(linkKey)).size === episode.links.length);
}
export function followUpText(item: SymptomFollowUp, english = false) {
  const index = english ? 1 : 0;
  return [item.change === "note" ? "" : changes[item.change][index], severityText(item.severity, english), item.notes].filter(Boolean).join(" · ");
}

// The reserved object lives alongside scalar details in the existing JSON column.
// Repository readers expose it separately, never as a free-form form field.
export function readEpisode(value: unknown): { episode?: SymptomEpisode } {
  if (typeof value === "string") {
    try { value = JSON.parse(value); } catch { return {}; }
  }
  const episode = (value as { __eoEpisode?: SymptomEpisode } | null)?.__eoEpisode;
  if (!episode || typeof episode !== "object") return {};
  if (!validEpisode(episode)) throw new Error("Invalid symptom history");
  return { episode: { ...episode, updates: episode.updates.map(row => row.severity ? { ...row, severity: severityKey(row.severity) } : row) } };
}

type Moment = Pick<SymptomFollowUp, "occurredAt" | "hasExplicitTime">;
export function before(a: Moment, b: Moment) {
  if (a.hasExplicitTime && b.hasExplicitTime) return Date.parse(a.occurredAt) < Date.parse(b.occurredAt);
  return dateInEvaOrbit(new Date(a.occurredAt)) < dateInEvaOrbit(new Date(b.occurredAt));
}

export function orderUpdates(items: SymptomFollowUp[]) {
  // On mixed-precision days use entry order so a date anchor never acts like a clock time.
  const uncertain = new Set(items.filter(i => !i.hasExplicitTime).map(i => dateInEvaOrbit(new Date(i.occurredAt))));
  return [...items].sort((a,b) => {
    const day = dateInEvaOrbit(new Date(a.occurredAt));
    return day.localeCompare(dateInEvaOrbit(new Date(b.occurredAt))) ||
      (uncertain.has(day) ? 0 : Date.parse(a.occurredAt) - Date.parse(b.occurredAt)) || a.id - b.id;
  });
}

export function latestProgress(record: HealthRecord) {
  return record.episode?.updates.at(-1);
}

export function relatedItems(records: HealthRecord[], doses: MedicationDoseEvent[]) {
  return [
    ...records.filter(row => relatedTypes.includes(row.type)).map(row => ({
      kind: "record" as const, id: row.id, title: row.title, type: row.type,
      occurredAt: row.occurredAt, hasExplicitTime: row.occurredHasExplicitTime,
      detail: row.summary || String(row.details.result ?? row.details.treatment ?? row.details.provider ?? row.details.dose ?? ""),
    })),
    ...doses.map(row => ({
      kind: "dose" as const, id: row.id, title: row.medicationNameSnapshot, type: "dose" as const,
      occurredAt: row.takenAt, hasExplicitTime: true, detail: [row.doseText, row.notes].filter(Boolean).join(" · "),
    })),
  ];
}
export type RelatedItem = ReturnType<typeof relatedItems>[number];

export function followUpEvents(records: HealthRecord[], range: { from: string; to: string }): import("./types.ts").TimelineEvent[] {
  return records.flatMap(record => (record.episode?.updates ?? [])
    .filter(row => row.occurredAt >= range.from && row.occurredAt < range.to)
    .map(row => ({
      id: `health:${record.id}:follow-up:${row.id}`, sourceType: "health" as const, sourceId: record.id,
      eventType: "health.follow_up", title: record.title, detail: followUpText(row),
      occurredAt: row.occurredAt, hasExplicitTime: row.hasExplicitTime, endAt: null,
      href: `/health/records/${record.id}`, relatedPeople: [], relatedPets: [],
      metadata: { type: "symptom", followUpId: row.id, change: row.change, severity: row.severity, followUpNotes: row.notes },
    })));
}
