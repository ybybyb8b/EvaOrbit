import assert from "node:assert/strict";
import test from "node:test";
import { associationContextRange, defaultTimelineAssociation, matchTimelineAssociations, parseTimelineAssociation, projectTimelineAssociations, readAssociationPages, type TimelineAssociationRule } from "./timeline-association.ts";
import { buildCalendarTimelineEvents } from "./calendar-timeline.ts";
import { buildTimelineEvents, buildTrainingTimelineEvents, summarizeTimelineDays } from "./timeline.ts";
import { dateRange } from "./time.ts";
import type { CalendarEvent, Tracker, TrackerEntry, TrainingLog } from "./types.ts";

const tracker: Tracker = { id: 3, name: "Shower", icon: "", iconType: "default", iconValue: "", groupName: "", timeType: "point", quickCaptureEnabled: true, statsConfig: {}, createdAt: "", updatedAt: "" };
const calendar: CalendarEvent = { id: 4, title: "洗香香", startAt: "2026-10-30T00:12:00+08:00", endAt: "2026-10-30T00:43:00+08:00", notes: "calendar original", location: "home", timezone: "Asia/Shanghai", isAllDay: false, status: "confirmed", createdAt: "", updatedAt: "" };
const entry: TrackerEntry = { id: 5, trackerId: 3, occurredAt: "2026-10-29T16:43:00.000Z", endAt: null, values: { temperature: 38, happy: true }, note: "tracker original", createdAt: "", updatedAt: "" };
const rule: TimelineAssociationRule = { id: "shower", type: "calendar_tracker", name: "Shower", enabled: true, calendarTitle: "洗香香", titleMatch: "exact", trackerId: 3, timeMatch: "near_end", toleranceMinutes: 5 };
const settings = { ...defaultTimelineAssociation(), rules: [rule] };
const match = (calendars = [calendar], entries = [entry], rules = settings.rules, complete = true) => matchTimelineAssociations({ ...settings, rules }, calendars, entries, [tracker], complete);

test("end proximity merges a single activity and preserves complete original records without mutation", () => {
  const before = JSON.stringify({ calendar, entry, tracker, settings });
  const range = dateRange("2026-10-30"), events = [...buildCalendarTimelineEvents([calendar], range), ...buildTimelineEvents([], [], [entry], [tracker])];
  const result = projectTimelineAssociations(events, match(), range);
  assert.equal(result.length, 1);
  assert.deepEqual(result[0].association, { type: "calendar_tracker", ruleIds: ["shower"], calendar, entry, tracker });
  assert.equal(result[0].occurredAt, new Date(calendar.startAt).toISOString());
  assert.equal(JSON.stringify({ calendar, entry, tracker, settings }), before);
  assert.equal(match([calendar], [{ ...entry, occurredAt: "2026-10-30T00:48:00+08:00" }]).length, 1);
  assert.equal(match([calendar], [{ ...entry, occurredAt: "2026-10-30T00:48:00.001+08:00" }]).length, 0);
});

test("all competing pairs are rejected across rules, independent of input order; duplicate rules do not create competition", () => {
  const second = { ...entry, id: 6 };
  assert.equal(match([calendar], [entry, second]).length, 0);
  const otherCalendar = { ...calendar, id: 7 };
  assert.equal(match([calendar, otherCalendar]).length, 0);
  const alternate = { ...rule, id: "other", trackerId: 8 };
  assert.equal(matchTimelineAssociations({ ...settings, rules: [rule, alternate] }, [calendar], [entry, { ...second, trackerId: 8 }], [tracker, { ...tracker, id: 8 }], true).length, 0);
  assert.deepEqual(match([otherCalendar, calendar], [second, entry]), match([calendar, otherCalendar], [entry, second]));
  assert.deepEqual(match([calendar], [entry], [rule, { ...rule, id: "duplicate" }])[0].ruleIds, ["duplicate", "shower"]);
});

test("title matching is explicit, Unicode aware, object-ID based and respects disabling", () => {
  assert.equal(match([{ ...calendar, title: "洗香香 · home" }]).length, 0);
  assert.equal(match([{ ...calendar, title: "洗香香 · home" }], [entry], [{ ...rule, titleMatch: "prefix" }]).length, 1);
  assert.equal(match([calendar], [entry], [{ ...rule, enabled: false }]).length, 0);
  assert.equal(match([calendar], [{ ...entry, trackerId: 99 }]).length, 0);
  assert.equal(match([{ ...calendar, title: "☀️ Shower" }], [entry], [{ ...rule, calendarTitle: "☀ Shower" }]).length, 1);
});

test("all-day, tentative, cancelled, unknown-time and invalid or long intervals never merge", () => {
  for (const changed of [{ ...calendar, isAllDay: true }, { ...calendar, status: "tentative" as const }, { ...calendar, status: "cancelled" as const }, { ...calendar, startAt: calendar.endAt }, { ...calendar, endAt: "2026-10-30T08:00:00+08:00" }, { ...calendar, startAt: "2026-10-30" }]) assert.equal(match([changed]).length, 0);
  for (const changed of [{ ...entry, occurredAt: "2026-10-30" }, { ...entry, endAt: "bad" }, { ...entry, endAt: entry.occurredAt }, { ...entry, occurredHasExplicitTime: false }, { ...entry, occurredAt: "2026-10-29T00:00:00Z", endAt: entry.occurredAt }]) assert.equal(match([calendar], [changed]).length, 0);
  assert.equal(match([calendar], [entry], [rule], false).length, 0);
});

test("interval modes require the configured evidence rather than any temporal overlap", () => {
  const middle = { ...entry, occurredAt: "2026-10-30T00:20:00+08:00" };
  assert.equal(match([calendar], [middle]).length, 0);
  assert.equal(match([calendar], [middle], [{ ...rule, timeMatch: "within" }]).length, 1);
  const range = { ...entry, occurredAt: calendar.startAt, endAt: calendar.endAt };
  assert.equal(match([calendar], [range], [{ ...rule, timeMatch: "range" }]).length, 1);
  assert.equal(match([calendar], [entry], [{ ...rule, timeMatch: "range" }]).length, 0);
  const short = { ...calendar, startAt: "2026-10-30T00:40:00+08:00" };
  assert.equal(match([short], [{ ...entry, occurredAt: "2026-10-30T00:42:00+08:00", endAt: calendar.endAt }], [{ ...rule, timeMatch: "range" }]).length, 0);
});

test("cross-day/month projection is identical in daily and monthly views, retaining a midnight endpoint's original day", () => {
  const cross = { ...calendar, startAt: "2026-10-31T23:40:00+08:00", endAt: "2026-11-01T00:00:00+08:00" };
  const midnight = { ...entry, occurredAt: "2026-10-31T16:00:00.000Z" };
  const matches = match([cross], [midnight]);
  const month = { from: dateRange("2026-10-01").from, to: dateRange("2026-11-02").from };
  const all = projectTimelineAssociations([...buildCalendarTimelineEvents([cross], month), ...buildTimelineEvents([], [], [midnight], [tracker])], matches, month);
  const summaries = summarizeTimelineDays(all);
  for (const date of ["2026-10-31", "2026-11-01"]) {
    const range = dateRange(date), day = projectTimelineAssociations(buildCalendarTimelineEvents([cross], range), matches, range);
    assert.equal(day.length, 1); assert.equal(summaries[date].count, day.length);
    assert.deepEqual(day[0], all.find(event => event.metadata.timelineDate === date));
  }
  const context = associationContextRange(dateRange("2026-11-01"));
  assert.equal(context.from, dateRange("2026-10-30").from);
});

test("cursor reads continue past short pages and reject repeated cursors or a safety-limit truncation", async () => {
  const seen: number[] = [];
  const complete = await readAssociationPages(async after => { seen.push(after); return after < 3 ? [{ id: after + 1 }] : []; });
  assert.equal(complete.complete, true); assert.deepEqual(seen, [0, 1, 2, 3]);
  assert.equal((await readAssociationPages(async () => [{ id: 1 }])).complete, false);
  const truncated = await readAssociationPages(async after => Array.from({ length: 200 }, (_, i) => ({ id: after + i + 1 })));
  assert.equal(truncated.complete, false); assert.deepEqual(truncated.records, []);
});

test("configuration validation rejects malformed references, unsupported types, duplicate identities and bad revisions", () => {
  assert.deepEqual(parseTimelineAssociation(settings), settings);
  for (const value of [{ ...settings, schemaVersion: 2 }, { ...settings, revision: -1 }, { ...settings, revision: Number.MAX_SAFE_INTEGER }, { ...settings, rules: [rule, rule] }, ...[{ trackerId: 0 }, { type: "food" }, { enabled: "yes" }, { calendarTitle: " " }, { toleranceMinutes: 61 }, { toleranceMinutes: 1.5 }, { timeMatch: "any" }].map(change => ({ ...settings, rules: [{ ...rule, ...change }] }))]) assert.throws(() => parseTimelineAssociation(value));
});

const trainingRule: TimelineAssociationRule = { id: "training", type: "calendar_training", name: "运动", calendarTitle: "运动", titleMatch: "prefix", timeMatch: "within", toleranceMinutes: 5, enabled: true };
const workoutCalendar = { ...calendar, title: "运动 · 全身", startAt: "2026-10-30T10:00:00+08:00", endAt: "2026-10-30T10:45:00+08:00" };
const training: TrainingLog = { id: 9, occurredAt: "2026-10-30T10:02:00+08:00", occurredHasExplicitTime: true, trainingType: "strength", bodyParts: [], teacher: "", course: "核心训练", durationMinutes: 40, notes: "保留实际记录", createdAt: "", updatedAt: "" };
const matchTraining = (logs = [training], calendars = [workoutCalendar], rules: TimelineAssociationRule[] = [trainingRule], entries: TrackerEntry[] = []) => matchTimelineAssociations({ ...settings, rules }, calendars, entries, [tracker], true, logs);

test("calendar and training use the calendar card and preserve the address, duration and notes of the workout", () => {
  assert.deepEqual(parseTimelineAssociation({ ...settings, rules: [rule, trainingRule] }).rules, [rule, trainingRule]);
  const range = dateRange("2026-10-30");
  const raw = [...buildCalendarTimelineEvents([workoutCalendar], range), ...buildTrainingTimelineEvents([training])];
  const before = JSON.stringify({ raw, training, workoutCalendar });
  const combined = projectTimelineAssociations(raw, matchTraining(), range);
  assert.equal(combined.length, 1);
  const merged = combined[0];
  assert.equal(merged.title, workoutCalendar.title);
  assert.equal(merged.endAt, workoutCalendar.endAt);
  assert.equal(merged.association?.type, "calendar_training");
  if (merged.association?.type !== "calendar_training") throw new Error("Training missing");
  assert.equal(merged.association.training.href, "/health?training=9");
  assert.equal(merged.association.training.endAt, "2026-10-30T02:42:00.000Z");
  assert.equal(merged.association.training.metadata.notes, training.notes);
  assert.deepEqual(summarizeTimelineDays(combined)["2026-10-30"], { count: 1, highlighted: true });
  assert.equal(JSON.stringify({ raw, training, workoutCalendar }), before);
});

test("training merges only on a unique timed match, including competition with a Tracker", () => {
  assert.equal(matchTraining([training, { ...training, id: 10 }]).length, 0);
  assert.equal(matchTraining([training], [workoutCalendar, { ...workoutCalendar, id: 89 }]).length, 0);
  for (const log of [{ ...training, occurredHasExplicitTime: false }, { ...training, durationMinutes: null }, { ...training, workoutDeleted: true }, { ...training, occurredAt: "2026-10-30T08:00:00+08:00" }]) assert.equal(matchTraining([log]).length, 0);
  assert.equal(matchTraining([training], [{ ...workoutCalendar, isAllDay: true }]).length, 0);
  assert.equal(matchTraining([training], [{ ...workoutCalendar, title: "会议" }]).length, 0);
  assert.equal(matchTraining([training], [workoutCalendar], [{ ...trainingRule, enabled: false }]).length, 0);
  assert.equal(matchTraining([training], [workoutCalendar], [trainingRule, { ...rule, calendarTitle: workoutCalendar.title }], [{ ...entry, id: training.id, occurredAt: workoutCalendar.endAt }]).length, 0);
  assert.deepEqual(matchTraining([training], [workoutCalendar], [trainingRule, { ...trainingRule, id: "alias" }])[0].ruleIds, ["alias", "training"]);
});

test("linked Apple Health segments match as one saved training and use actual bounds including midnight", () => {
  const cross = { ...workoutCalendar, startAt: "2026-10-31T23:40:00+08:00", endAt: "2026-11-01T00:05:00+08:00" };
  const first = { ...training, id: 11, trainingType: "strength", course: "", occurredAt: cross.startAt, workout: { endAt: "2026-10-31T23:55:00+08:00" } } as TrainingLog;
  const second = { ...training, id: 12, trainingType: "cardio", course: "", occurredAt: "2026-11-01T00:00:00+08:00", workout: { endAt: "2026-11-01T00:08:00+08:00" } } as TrainingLog;
  const saved = { ...training, occurredAt: first.occurredAt, durationMinutes: 120, sessionDetails: { plan: null, workoutLogIds: [12, 11], exercises: [], videos: [] } };
  const pairs = matchTraining([first, second, saved], [cross]);
  assert.equal(pairs.length, 1);
  assert.equal(pairs[0].type === "calendar_training" && pairs[0].training.href, "/health?training=9");
  assert.deepEqual(pairs[0].type === "calendar_training" && pairs[0].workoutSegments, [
    { id: 11, startAt: first.occurredAt, endAt: first.workout?.endAt, trainingType: "strength" },
    { id: 12, startAt: second.occurredAt, endAt: second.workout?.endAt, trainingType: "cardio" },
  ]);
  assert.equal(matchTraining([first, second], [cross]).length, 0);
  assert.equal(matchTraining([first, saved], [cross]).length, 0);
  const range = dateRange("2026-11-01");
  const day = projectTimelineAssociations([...buildCalendarTimelineEvents([cross], range), ...buildTrainingTimelineEvents([second])], pairs, range);
  assert.equal(day.length, 1);
  assert.equal(day[0].metadata.timelineDate, "2026-11-01");
  assert.equal(day[0].association?.type, "calendar_training");
});
