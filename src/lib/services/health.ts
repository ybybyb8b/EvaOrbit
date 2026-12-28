import "server-only";

import { ValidationError } from "../validation";
import { ConflictError } from "../errors";
import { changeEpisode } from "../symptom-write";
import { before, relatedItems, relatedTypes, severityKey } from "../symptom-episode";
import type { HealthRecord } from "../types";
import { getRepository } from "../repositories";
import type { HealthRecordListInput, NewHealthRecord } from "../repositories/types";

export async function listHealthRecords(input: HealthRecordListInput = {}) {
  return (await getRepository()).listHealthRecords(input);
}

export async function getHealthRecord(id: number) {
  return (await getRepository()).getHealthRecord(id);
}

export async function createHealthRecord(input: NewHealthRecord) {
  const severity = severityKey(input.details.severity);
  if (input.type === "symptom" && severity) input = { ...input, details: { ...input.details, severity } };
  return (await getRepository()).createHealthRecord(input);
}

export async function linkedHealthItems(record: HealthRecord) {
  const repo = await getRepository();
  return (await Promise.all((record.episode?.links ?? []).map(async link => {
    if (link.kind === "dose") {
      const dose = await repo.getMedicationDoseEvent(link.id);
      return dose ? relatedItems([], [dose]) : [];
    }
    const row = await repo.getHealthRecord(link.id);
    return row ? relatedItems([row], []) : [];
  }))).flat();
}

export async function updateHealthRecord(id: number, input: Record<string, unknown>, expectedVersion?: unknown) {
  const repository = await getRepository();
  const existing = await repository.getHealthRecord(id);
  if (!existing) return null;
  if ((input.type ?? existing.type) === "symptom" && input.details && typeof input.details === "object") {
    const severity = severityKey((input.details as HealthRecord["details"]).severity);
    if (severity) input = { ...input, details: { ...input.details, severity } };
  }
  if (expectedVersion !== undefined && expectedVersion !== existing.updatedAt) throw new ConflictError("记录已更新，请刷新后重试");
  if (input.episodeAction !== undefined) {
    if (!expectedVersion) throw new ValidationError("缺少记录版本");
    const { episode, checkLink, ...patch } = changeEpisode(existing, input.episodeAction);
    if (checkLink) {
      const valid = checkLink.kind === "dose" ? await repository.getMedicationDoseEvent(checkLink.id)
        : relatedTypes.includes((await repository.getHealthRecord(checkLink.id))?.type ?? "");
      if (!valid) throw new ValidationError("关联记录不存在或类型不支持");
    }
    input = { ...patch, details: { ...existing.details, __eoEpisode: episode } };
  } else if (existing.episode) {
    if (input.type && input.type !== "symptom") throw new ValidationError("已有关联或跟进的症状不能更改类型");
    if (existing.episode.updates.length) {
      if ((input.status && input.status !== existing.status) || (input.endedAt !== undefined && input.endedAt !== existing.endedAt)
        || (input.endedHasExplicitTime !== undefined && input.endedHasExplicitTime !== existing.endedHasExplicitTime))
        throw new ValidationError("请通过跟进更新恢复状态");
      const start = { occurredAt: String(input.occurredAt ?? existing.occurredAt), hasExplicitTime: Boolean(input.occurredHasExplicitTime ?? existing.occurredHasExplicitTime) };
      if (existing.episode.updates.some(row => before(row, start))) throw new ValidationError("症状出现日期不能晚于跟进日期");
    }
    if (input.details) input = { ...input, details: { ...input.details, __eoEpisode: existing.episode } };
  }
  const startedAt = input.startedAt === undefined ? existing.startedAt : input.startedAt as string | null;
  const endedAt = input.endedAt === undefined ? existing.endedAt : input.endedAt as string | null;
  if (startedAt && endedAt && endedAt < startedAt) {
    throw new ValidationError("结束时间不能早于开始时间");
  }
  return repository.updateHealthRecord(id, { ...input, expectedVersion: existing.updatedAt });
}

export async function deleteHealthRecord(id: number) {
  return (await getRepository()).deleteHealthRecord(id);
}
