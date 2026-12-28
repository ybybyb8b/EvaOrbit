import { test } from "node:test";
import assert from "node:assert/strict";
import { noteTitle } from "./health-entry.ts";
import type { HealthRecord } from "./types.ts";
import { buildHealthDashboard } from "./health-dashboard.ts";
import { changeEpisode } from "./symptom-write.ts";
import { latestProgress, readEpisode, followUpEvents, symptomTimelineCopy } from "./symptom-episode.ts";

test("quick notes derive a short title without splitting surrogate pairs", () => {
  assert.equal(noteTitle("  \n第一行  \n第二行"), "第一行");
  assert.equal(noteTitle("🌙".repeat(40)), "🌙".repeat(36));
  assert.equal(noteTitle("  "), "");
});

function at(day: number) { return `2026-12-0${day}T04:00:00.000Z`; }
const original: HealthRecord = {
  id: 1, title: "症状", type: "symptom", summary: "原始描述", details: {}, status: "active",
  occurredAt: at(1), occurredHasExplicitTime: false, startedAt: null, startedHasExplicitTime: false,
  endedAt: null, endedHasExplicitTime: false, createdAt: at(1), updatedAt: at(1),
};
function apply(record: HealthRecord, change: string, day: number, id?: number): HealthRecord {
  const next = changeEpisode(record, { action: "update", change, id, notes: "", occurredAt: at(day), hasExplicitTime: false });
  return { ...record, ...next } as HealthRecord;
}

test("editing a backfill keeps later progress, explicit times and legacy notes", () => {
  const first = apply(original, "better", 3);
  const second = apply(first, "worse", 2);
  const edited = apply(second, "same", 2, 2);
  assert.equal(edited.summary, original.summary);
  assert.equal(edited.episode?.updates.length, 2);
  assert.equal(latestProgress(edited)?.change, "better");
  assert.equal(edited.episode?.updates[0].change, "same");
  assert.equal(edited.episode?.updates[0].id, 2);
  assert.deepEqual(readEpisode(JSON.stringify({ ...edited.details, __eoEpisode: edited.episode })).episode, edited.episode);
  const events = followUpEvents([edited], { from: at(2), to: at(3) });
  assert.equal(events.length, 1);
  assert.equal(events[0].hasExplicitTime, false);
  assert.equal(events[0].href, "/health/records/1");
  assert.equal(buildHealthDashboard([{ ...original, id: 2, occurredAt: at(2) }, edited]).current[0].id, 1);
});

test("recovery, corrections, reopening and invalid transitions", () => {
  const recovery = apply(original, "recovered", 3);
  assert.equal(recovery.status, "resolved");
  assert.equal(recovery.endedAt, at(3));
  assert.equal(recovery.endedHasExplicitTime, false);
  assert.throws(() => apply(recovery, "worse", 4));
  assert.throws(() => apply(recovery, "reopened", 2));
  assert.throws(() => apply(original, "unknown", 2));
  assert.throws(() => apply(original, "better", 2, 27));
  assert.throws(() => apply({ ...original, occurredAt: at(4) }, "same", 2));
  const corrected = apply(recovery, "better", 3, 1);
  assert.equal(corrected.endedAt, null);
  assert.equal(corrected.status, "active");
  const reopened = apply(recovery, "reopened", 4);
  assert.equal(reopened.status, "active");
  assert.equal(reopened.episode?.updates.length, 2);
});

test("links distinguish doses and records with the same id and remove only the chosen reference", () => {
  const link = (record: HealthRecord, kind: string, action = "link") =>
    ({ ...record, episode: changeEpisode(record, { action, kind, id: 9 }).episode });
  const linked = link(link(link(original, "dose"), "record"), "dose");
  assert.equal(linked.episode.links.length, 2);
  assert.deepEqual(link(linked, "dose", "unlink").episode.links, [{ kind: "record", id: 9 }]);
  assert.throws(() => link(original, "invalid"));
});

function remove(record: HealthRecord, id: number) {
  return { ...record, ...changeEpisode(record, { action: "delete", id }) } as HealthRecord;
}

test("single removal replays state without dropping linked records or reusing event IDs", () => {
  const linked = { ...original, episode: { updates: [], links: [{ kind: "dose" as const, id: 7 }] } };
  const recovered = apply(apply(linked, "better", 2), "recovered", 3);
  const reopened = apply(recovered, "reopened", 4);
  assert.throws(() => remove(reopened, 2));
  assert.throws(() => remove(apply(reopened, "worse", 5), 3));
  const closed = remove(reopened, 3);
  assert.equal(closed.status, "resolved");
  assert.equal(closed.endedAt, at(3));
  const active = remove(closed, 2);
  assert.equal(active.status, "active");
  assert.equal(active.endedAt, null);
  assert.equal(active.episode?.lastAt, at(2));
  const empty = remove(active, 1);
  assert.equal(empty.episode?.lastAt, undefined);
  assert.deepEqual(empty.episode?.links, linked.episode.links);
  assert.equal(latestProgress(apply(empty, "same", 6))?.id, 4);
  assert.throws(() => remove(empty, 1));
  assert.equal(followUpEvents([empty], {from:at(1),to:at(6)}).length, 0);
});

test("removing a reopening restores the original legacy resolution and its time precision", () => {
  const closed = { ...original, status: "resolved" as const, endedAt: at(2), endedHasExplicitTime: true };
  const restored = remove(apply(closed, "reopened", 3), 1);
  assert.equal(restored.status, "resolved");
  assert.equal(restored.endedAt, at(2));
  assert.equal(restored.endedHasExplicitTime, true);
});

test("timeline localizes structured data without translating notes or moving a backfill", () => {
  const updated = changeEpisode(original, { action: "update", change: "worse", notes: "保留原文", severity: "Moderate", occurredAt: at(3), hasExplicitTime: true });
  const [event] = followUpEvents([{ ...original, ...updated } as HealthRecord], {from:at(3),to:at(4)});
  assert.equal(event.occurredAt, at(3));
  assert.deepEqual(symptomTimelineCopy(event, true), {summary:"Worse · Moderate",detail:"保留原文"});
  assert.deepEqual(symptomTimelineCopy(event, false), {summary:"更严重了 · 中度",detail:"保留原文"});
});
