import { normalizedCalendarPrefix } from "./calendar-interpretation.ts";
import { buildCalendarTimelineEvents } from "./calendar-timeline.ts";
import { buildTrainingTimelineEvents, compareTimelineEvents } from "./timeline.ts";
import { dateInEvaOrbit, dateRange, shiftDate } from "./time.ts";
import type { CalendarEvent, TimelineEvent, Tracker, TrackerEntry, TrainingLog } from "./types.ts";

type RuleBase = {
  id: string;
  name: string;
  enabled: boolean;
  calendarTitle: string;
  titleMatch: "exact" | "prefix";
  timeMatch: "near_end" | "within" | "range";
  toleranceMinutes: number;
};
export type TimelineAssociationRule = RuleBase & ({ type: "calendar_tracker"; trackerId: number } | { type: "calendar_training" });
export type TimelineAssociationSettings = { schemaVersion: 1; revision: number; rules: TimelineAssociationRule[] };
type WorkoutSegment = { id: number; startAt: string; endAt: string; trainingType: TrainingLog["trainingType"] };

export type TimelineAssociation = { ruleIds: string[]; calendar: CalendarEvent } & (
  { type: "calendar_tracker"; tracker: Tracker; entry: TrackerEntry } |
  { type: "calendar_training"; training: TimelineEvent; workoutSegments?: WorkoutSegment[] }
);
export const defaultTimelineAssociation = (): TimelineAssociationSettings => ({ schemaVersion: 1, revision: 0, rules: [] });

export function parseTimelineAssociation(value: unknown): TimelineAssociationSettings {
  const object = (input: unknown): Record<string, unknown> => {
    if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("Timeline 关联规则格式不正确");
    return input as Record<string, unknown>;
  };
  const text = (input: unknown, max: number) => {
    if (typeof input !== "string" || !input.trim() || input.trim().length > max || /[\u0000-\u001f]/u.test(input)) throw new Error("规则名称或标题格式不正确");
    return input.trim();
  };
  const body = object(value);
  if (body.schemaVersion !== 1 || !Number.isSafeInteger(body.revision) || Number(body.revision) < 0 || Number(body.revision) >= Number.MAX_SAFE_INTEGER) throw new Error("关联规则版本不正确");
  if (!Array.isArray(body.rules) || body.rules.length > 200) throw new Error("最多支持 200 条关联规则");
  const rules = body.rules.map(input => {
    const rule = object(input), id = text(rule.id, 80), name = text(rule.name, 80), calendarTitle = text(rule.calendarTitle, 120);
    if (!/^[a-zA-Z0-9_-]+$/u.test(id) || (rule.type !== "calendar_tracker" && rule.type !== "calendar_training") || typeof rule.enabled !== "boolean" || !["exact", "prefix"].includes(String(rule.titleMatch)) || !["near_end", "within", "range"].includes(String(rule.timeMatch)) || !Number.isInteger(rule.toleranceMinutes) || Number(rule.toleranceMinutes) < 0 || Number(rule.toleranceMinutes) > 60 || !normalizedCalendarPrefix(calendarTitle)) throw new Error("关联对象或时间条件不正确");
    const common = { id, name, enabled: rule.enabled, calendarTitle, titleMatch: rule.titleMatch, timeMatch: rule.timeMatch, toleranceMinutes: rule.toleranceMinutes } as RuleBase;
    if (rule.type === "calendar_training") return { ...common, type: "calendar_training" } as const;
    if (!Number.isSafeInteger(rule.trackerId) || Number(rule.trackerId) <= 0) throw new Error("关联的 Tracker 不正确");
    return { ...common, type: "calendar_tracker", trackerId: Number(rule.trackerId) } as const;
  });
  if (new Set(rules.map(rule => rule.id)).size !== rules.length) throw new Error("关联规则 ID 重复");
  return { schemaVersion: 1, revision: Number(body.revision), rules };
}

// A six-hour activity plus at most one-hour tolerance needs less than two
// adjacent days even when checking a competing window on the other side.
export function associationContextRange(range: { from: string; to: string }) {
  return { from: dateRange(shiftDate(dateInEvaOrbit(new Date(range.from)), -2)).from, to: dateRange(shiftDate(dateInEvaOrbit(new Date(range.to)), 2)).from };
}

/** Stable ID cursors, including an empty final page, prove completeness. */
export async function readAssociationPages<T extends { id: number }>(read: (afterId: number, limit: number) => Promise<T[]>): Promise<{ records: T[]; complete: boolean }> {
  const records: T[] = [];
  let cursor = 0;
  // ponytail: bound reads to 10,000 rows per source; fail open to separate
  // Timeline rows rather than guessing uniqueness from a truncated set.
  for (let page = 0; page <= 50; page++) {
    const rows = await read(cursor, 200);
    if (!rows.length) return { records, complete: true };
    if (page === 50 || rows.some((row, index) => !Number.isSafeInteger(row.id) || row.id <= (index ? rows[index - 1].id : cursor))) return { records: [], complete: false };
    records.push(...rows);
    cursor = rows.at(-1)!.id;
  }
  return { records: [], complete: false };
}

const timedInstant = (value: string) => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/u.test(value) && Number.isFinite(Date.parse(value));

function timeMatches(rule: TimelineAssociationRule, calendar: CalendarEvent, entry: { occurredAt: string; endAt: string | null; occurredHasExplicitTime?: boolean }) {
  const start = Date.parse(calendar.startAt), end = Date.parse(calendar.endAt), point = Date.parse(entry.occurredAt), finish = entry.endAt ? Date.parse(entry.endAt) : point;
  if (!timedInstant(entry.occurredAt) || (entry.endAt && !timedInstant(entry.endAt)) || !Number.isFinite(point) || !Number.isFinite(finish) || finish < point || finish - point > 6 * 3600_000 || (entry.endAt && finish === point) || entry.occurredHasExplicitTime === false) return false;
  const tolerance = rule.toleranceMinutes * 60_000;
  if (rule.timeMatch === "near_end") return Math.abs(finish - end) <= tolerance;
  if (rule.timeMatch === "within") return point >= start - tolerance && finish <= end + tolerance;
  return Boolean(entry.endAt) && Math.abs(start - point) <= tolerance && Math.abs(end - finish) <= tolerance && Math.max(0, Math.min(end, finish) - Math.max(start, point)) / Math.max(end - start, finish - point) >= 0.8;
}

/** Use measured bounds for linked workouts, never the estimated length of their saved plan. */
function trainingCandidates(logs: TrainingLog[]) {
  const records = new Map(logs.filter(log => !log.workoutDeleted).map(log => [log.id, log]));
  const measured = (log: TrainingLog | undefined) => {
    const end = log?.workout?.endAt;
    if (!log || !end || !timedInstant(log.occurredAt) || !timedInstant(end) || Date.parse(end) <= Date.parse(log.occurredAt)) return null;
    return { startAt: log.occurredAt, endAt: end };
  };
  return buildTrainingTimelineEvents(logs).flatMap<{ training: TimelineEvent; workoutSegments?: WorkoutSegment[] }>(item => {
    const log = records.get(Number(item.sourceId))!;
    const notes = log.notes.trim();
    const event = notes && notes !== log.trainingContent ? { ...item, metadata: { ...item.metadata, notes } } : item;
    const ids = log.sessionDetails?.workoutLogIds;
    if (ids?.length) {
      const workoutSegments: WorkoutSegment[] = [];
      for (const id of new Set(ids)) {
        const source = records.get(id);
        const bounds = measured(source);
        if (!source || !bounds) return [];
        workoutSegments.push({ id, ...bounds, trainingType: source.trainingType });
      }
      workoutSegments.sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt) || a.id - b.id);
      const start = Date.parse(workoutSegments[0].startAt);
      const end = Math.max(...workoutSegments.map(segment => Date.parse(segment.endAt)));
      return [{ training: { ...event, occurredAt: new Date(start).toISOString(), endAt: new Date(end).toISOString(), hasExplicitTime: true, metadata: { ...event.metadata, workoutLogIds: ids } }, workoutSegments }];
    }
    if (!event.hasExplicitTime || !timedInstant(event.occurredAt)) return [];
    if (log.workout) return measured(log) ? [{ training: event }] : [];
    if (!log.durationMinutes || log.durationMinutes < 0 || log.durationMinutes > 360) return [];
    return [{ training: { ...event, endAt: new Date(Date.parse(event.occurredAt) + log.durationMinutes * 60_000).toISOString() } }];
  });
}

const recordKey = (association: TimelineAssociation) => association.type === "calendar_tracker" ? `tracker:${association.entry.id}` : association.training.id;

export function matchTimelineAssociations(settings: TimelineAssociationSettings, calendars: CalendarEvent[], entries: TrackerEntry[], trackers: Tracker[], complete: boolean, logs: TrainingLog[] = []): TimelineAssociation[] {
  if (!complete) return [];
  const trackerMap = new Map(trackers.map(tracker => [tracker.id, tracker]));
  const pairs = new Map<string, TimelineAssociation>();
  const indexes = new Map<string, Array<{ entry: TrackerEntry; time: number }>>();
  function candidates(rule: Extract<TimelineAssociationRule, { type: "calendar_tracker" }>, start: number, end: number) {
    const key = `${rule.trackerId}:${rule.timeMatch === "near_end" ? "end" : "start"}`;
    let index = indexes.get(key);
    if (!index) {
      index = entries.filter(entry => entry.trackerId === rule.trackerId).map(entry => ({ entry, time: Date.parse(rule.timeMatch === "near_end" ? entry.endAt ?? entry.occurredAt : entry.occurredAt) })).filter(item => Number.isFinite(item.time)).sort((a, b) => a.time - b.time);
      indexes.set(key, index);
    }
    const tolerance = rule.toleranceMinutes * 60_000, lower = (rule.timeMatch === "near_end" ? end : start) - tolerance, upper = (rule.timeMatch === "range" ? start : end) + tolerance;
    let left = 0, right = index.length;
    while (left < right) { const middle = (left + right) >>> 1; if (index[middle].time < lower) left = middle + 1; else right = middle; }
    const result: TrackerEntry[] = [];
    for (; left < index.length && index[left].time <= upper; left++) result.push(index[left].entry);
    return result;
  }
  const workouts = settings.rules.some(rule => rule.enabled && rule.type === "calendar_training") ? trainingCandidates(logs) : [];
  function add(pair: TimelineAssociation, rule: TimelineAssociationRule) {
    const key = `${pair.calendar.id}:${recordKey(pair)}`, existing = pairs.get(key);
    if (existing) { if (!existing.ruleIds.includes(rule.id)) existing.ruleIds.push(rule.id); }
    else pairs.set(key, pair);
  }
  for (const calendar of calendars) {
    const start = Date.parse(calendar.startAt), end = Date.parse(calendar.endAt);
    if (calendar.status !== "confirmed" || calendar.isAllDay || !timedInstant(calendar.startAt) || !timedInstant(calendar.endAt) || end <= start || end - start > 6 * 3600_000) continue;
    for (const rule of settings.rules) {
      const title = normalizedCalendarPrefix(calendar.title), expected = normalizedCalendarPrefix(rule.calendarTitle);
      if (!rule.enabled || (rule.titleMatch === "exact" ? title !== expected : !title.startsWith(expected))) continue;
      if (rule.type === "calendar_training") {
        for (const workout of workouts) {
          if (timeMatches(rule, calendar, workout.training)) add({ type: rule.type, ruleIds: [rule.id], calendar, ...workout }, rule);
        }
      } else {
        const tracker = trackerMap.get(rule.trackerId);
        if (!tracker) continue;
        for (const entry of candidates(rule, start, end)) {
          if (entry.trackerId === tracker.id && timeMatches(rule, calendar, entry)) add({ type: rule.type, ruleIds: [rule.id], calendar, tracker, entry }, rule);
        }
      }
    }
  }
  const calendarCounts = new Map<number, number>(), entryCounts = new Map<string, number>();
  for (const pair of pairs.values()) {
    calendarCounts.set(pair.calendar.id, (calendarCounts.get(pair.calendar.id) ?? 0) + 1);
    entryCounts.set(recordKey(pair), (entryCounts.get(recordKey(pair)) ?? 0) + 1);
  }
  return [...pairs.values()].filter(pair => calendarCounts.get(pair.calendar.id) === 1 && entryCounts.get(recordKey(pair)) === 1).map(pair => ({ ...pair, ruleIds: pair.ruleIds.sort() }));
}

/** Projection only. Each member keeps its complete unmodified source record. */
export function projectTimelineAssociations(events: TimelineEvent[], matches: TimelineAssociation[], range: { from: string; to: string }): TimelineEvent[] {
  if (!matches.length) return events;
  const calendarIds = new Set(matches.map(pair => pair.calendar.id));
  const matchKeys = (pair: TimelineAssociation) => pair.type === "calendar_tracker" ? [recordKey(pair)] : [
    recordKey(pair),
    ...(Array.isArray(pair.training.metadata.workoutLogIds) ? pair.training.metadata.workoutLogIds.map(id => "training:" + id) : []),
  ];
  const recordIds = new Set(matches.flatMap(matchKeys));
  const originalRecords = new Map(events.filter(event => event.sourceType === "training").map(event => [event.id, event]));
  const output = events.filter(event => !(event.sourceType === "calendar" && calendarIds.has(Number(event.sourceId))) &&
    !((event.sourceType === "tracker" || event.sourceType === "training") && recordIds.has(`${event.sourceType}:${event.sourceId}`)));
  for (const association of matches) {
    const { calendar } = association;
    const entry = association.type === "calendar_tracker" ? association.entry : association.training;
    const slices = buildCalendarTimelineEvents([calendar], range);
    // Retain dates of original rows outside the calendar interval, including
    // an exclusive midnight end and linked workout segments on the next day.
    const dates = association.type === "calendar_training"
      ? matchKeys(association).map(key => originalRecords.get(key)?.occurredAt).filter((value): value is string => Boolean(value))
      : [entry.occurredAt];
    for (const timestamp of new Set([...dates, entry.occurredAt])) {
      const ms = Date.parse(timestamp);
      if (ms < Date.parse(range.from) || ms >= Date.parse(range.to)) continue;
      const entryDay = dateInEvaOrbit(new Date(timestamp));
      if (slices.some(slice => slice.metadata.timelineDate === entryDay)) continue;
      const slice = buildCalendarTimelineEvents([calendar], { from: calendar.startAt, to: new Date(Date.parse(calendar.endAt) + 86_400_000).toISOString() })[0];
      if (slice) slices.push({ ...slice, metadata: { ...slice.metadata, timelineDate: entryDay } });
    }
    for (const slice of slices) output.push({ ...slice, id: `association:calendar:${calendar.id}:${association.type === "calendar_tracker" ? `tracker_entry:${association.entry.id}` : association.training.id}:${slice.metadata.timelineDate}`, association });
  }
  return output.sort(compareTimelineEvents);
}
