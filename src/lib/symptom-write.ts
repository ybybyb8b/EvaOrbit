import type { HealthRecord, SymptomEpisode, SymptomFollowUp, SymptomLink } from "./types.ts";
import { before, changes, linkKey, orderUpdates, severityKey } from "./symptom-episode.ts";
import { ValidationError } from "./validation.ts";

function check(value: unknown, message: string): asserts value {
  if (!value) throw new ValidationError(message);
}

export function changeEpisode(record: HealthRecord, raw: unknown): {
  episode: SymptomEpisode;
  checkLink?: SymptomLink;
} & Partial<Pick<HealthRecord, "status" | "endedAt" | "endedHasExplicitTime">> {
  check(record.type === "symptom" && raw && typeof raw === "object", "需要有效的症状记录");
  const input = raw as Record<string, unknown>;
  const episode: SymptomEpisode = record.episode ?? { updates: [], links: [] };
  if (input.action === "link" || input.action === "unlink") {
    check((input.kind === "dose" || input.kind === "record") && Number.isSafeInteger(input.id) && Number(input.id) > 0, "无效的关联");
    const link: SymptomLink = { kind: input.kind, id: Number(input.id) };
    const links = episode.links.filter(existing => linkKey(existing) !== linkKey(link));
    if (input.action === "link") links.push(link);
    return { episode: { ...episode, links }, checkLink: input.action === "link" ? link : undefined };
  }

  if (input.action === "delete") {
    check(episode.updates.some(item => item.id === input.id), "找不到这次跟进");
    return replay(record, episode, episode.updates.filter(item => item.id !== input.id));
  }
  check(input.action === "update", "未知的跟进操作");
  const old = episode.updates.find(item => item.id === input.id);
  check(input.id === undefined || old, "找不到这次跟进");
  check(typeof input.occurredAt === "string" && Number.isFinite(Date.parse(input.occurredAt)) && typeof input.hasExplicitTime === "boolean", "请检查跟进日期");
  check(typeof input.change === "string" && Object.hasOwn(changes, input.change), "请检查变化情况");
  const severity = severityKey(input.severity);
  check(input.severity === undefined || severity, "请检查程度");
  check(typeof input.notes === "string" && input.notes.length <= 5000, "跟进内容不能超过 5000 字");
  check(input.notes.trim() || input.change !== "note" || input.severity, "请选择变化或填写内容");
  check(old || (record.status === "active" ? input.change !== "reopened" : input.change === "reopened"), "请检查症状当前状态");
  const item: SymptomFollowUp = {
    id: old?.id ?? nextId(episode),
    occurredAt: new Date(input.occurredAt).toISOString(), hasExplicitTime: input.hasExplicitTime,
    notes: input.notes.trim(), change: input.change as SymptomFollowUp["change"],
    ...(severity && input.change !== "recovered" ? { severity } : {}),
  };
  check(!before(item, { occurredAt: record.occurredAt, hasExplicitTime: record.occurredHasExplicitTime }), "跟进不能早于症状出现日期");
  return replay(record, episode, [...episode.updates.filter(row => row.id !== item.id), item]);
}

function nextId(episode: SymptomEpisode) {
  return episode.updates.reduce((next, row) => Math.max(next, row.id + 1), episode.nextId ?? 1);
}

function replay(record: HealthRecord, episode: SymptomEpisode, rows: SymptomFollowUp[]) {
  // Older histories did not save the initial end date. A leading reopening is evidence of prior resolution only.
  const baseline = episode.baseline ?? (episode.updates.length
    ? { status: episode.updates[0].change === "reopened" ? "resolved" as const : "active" as const, endedAt: null, endedHasExplicitTime: false }
    : { status: record.status, endedAt: record.endedAt, endedHasExplicitTime: record.endedHasExplicitTime });
  const updates = orderUpdates(rows);
  let state = baseline;
  for (const row of updates) {
    if (row.change === "reopened") {
      check(state.status === "resolved", "这次恢复后有复发记录，请先处理复发记录");
      if (state.endedAt) check(!before(row, { occurredAt: state.endedAt, hasExplicitTime: state.endedHasExplicitTime }), "重新开启不能早于恢复时间");
      state = { status: "active", endedAt: null, endedHasExplicitTime: false };
    } else {
      check(state.status === "active", "恢复后还有跟进，请先处理这些跟进");
      if (row.change === "recovered") state = { status: "resolved", endedAt: row.occurredAt, endedHasExplicitTime: row.hasExplicitTime };
    }
  }
  const lastAt = updates.reduce((last, row) => row.occurredAt > last ? row.occurredAt : last, "");
  const next = updates.reduce((n, row) => Math.max(n, row.id + 1), nextId(episode));
  return {
    episode: { updates, links: episode.links, nextId: next, ...(lastAt ? { lastAt, baseline } : {}) },
    ...state,
  };
}
