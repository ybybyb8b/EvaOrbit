import "server-only";

import { buildHistorySuggestions } from "../history-suggestions";
import { getRepository } from "../repositories";
import type { TrainingLog } from "../types";
import type { NewTrainingLog, TrainingLogListInput, TrainingLogPatch } from "../repositories/types";
import { HttpError } from "../errors";
import { dateRange } from "../time";
import { buildTrainingPresets } from "../training-presets";
import { trainingExerciseSuggestions } from "../training-session";
import type { TrainingPlanWrite, TrainingPlanCompletion } from "../training-plan";
import { filterTrainingSuggestions, parseTrainingSuggestionChange } from "../training-suggestions";
import { trainingRecordsWithoutSources, trainingWorkoutSession } from "../training-workout";

export async function getTrainingPlan() { return (await getRepository()).getTrainingPlan(); }
export async function saveTrainingPlan(input: TrainingPlanWrite) { return (await getRepository()).saveTrainingPlan(input); }
export async function completeTrainingPlan(input: TrainingPlanCompletion) { return (await getRepository()).completeTrainingPlan(input); }

function monthRange(month: string) {
  const [year, monthNumber] = month.split("-").map(Number);
  const next = new Date(Date.UTC(year, monthNumber, 1, 12));
  return { from: dateRange(`${month}-01`).from, to: dateRange(next.toISOString().slice(0, 7) + "-01").from };
}

export async function listTrainingLogs(input: TrainingLogListInput & { date?: string; month?: string; unlinkedWorkouts?: boolean } = {}) {
  const { date, month, unlinkedWorkouts, ...query } = input;
  const range = date ? dateRange(date) : month ? monthRange(month) : null;
  const repo = await getRepository();
  const logs = await repo.listTrainingLogs(range ? { ...query, ...range } : query);
  if (!query.pendingDetails && !unlinkedWorkouts) return logs;
  const workouts = logs.filter(log => log.workout && !log.planCompleted);
  if (!workouts.length) return [];
  return trainingRecordsWithoutSources(workouts, await repo.listTrainingLogs({ workoutSourceIds: workouts.map(log => log.id) }));
}

export async function getTrainingLog(id: number) { return (await getRepository()).getTrainingLog(id); }
export async function getTrainingDetailsRecord(id: number) {
  const repo = await getRepository();
  const source = await repo.getTrainingLog(id);
  return source?.workout ? trainingWorkoutSession(await repo.listTrainingLogs({ workoutSourceIds: [id] }), id) ?? source : source;
}
export async function createTrainingLog(input: NewTrainingLog) { return (await getRepository()).createTrainingLog(input); }
export async function updateTrainingLog(id: number, input: TrainingLogPatch) {
  const repository = await getRepository();
  const existing = await repository.getTrainingLog(id);
  if (!existing) return null;
  if (input.sessionDetails !== undefined) {
    const linked = existing.sessionDetails?.workoutLogIds;
    const nextLinks = input.sessionDetails?.workoutLogIds;
    if (nextLinks?.length && JSON.stringify(nextLinks) !== JSON.stringify(linked)) throw new HttpError("请在新建训练时选择关联运动", 400);
    if (linked?.length) input = { ...input, sessionDetails: { ...(input.sessionDetails ?? { plan: existing.sessionDetails?.plan ?? null, exercises: [], videos: [] }), workoutLogIds: linked } };
  }
  if (existing.workout) {
    if (existing.workoutDeleted) throw new HttpError("Workout was deleted in Apple Health", 409);
    if (["occurredAt", "occurredHasExplicitTime", "trainingType", "durationMinutes"].some(key => input[key as keyof TrainingLogPatch] !== undefined)) throw new HttpError("Workout source is read only", 400);
  }
  return repository.updateTrainingLog(id, input);
}
export async function deleteTrainingLog(id: number) {
  const repository = await getRepository();
  if ((await repository.getTrainingLog(id))?.workout) throw new HttpError("Delete this workout in Apple Health", 409);
  return repository.deleteTrainingLog(id);
}

export async function getTrainingInputSuggestions(preloadedLogs?: Promise<TrainingLog[]>) {
  const repository = await getRepository();
  const [logs, exclusions] = await Promise.all([preloadedLogs ?? repository.listTrainingLogs({ limit: 100 }), repository.listTrainingSuggestionExclusions()]);
  return filterTrainingSuggestions({
    teachers: buildHistorySuggestions(logs, (log) => log.teacher, (log) => log.occurredAt),
    courses: buildHistorySuggestions(logs, (log) => log.course, (log) => log.occurredAt),
    presets: buildTrainingPresets(logs),
    exercises: buildHistorySuggestions(logs.flatMap(log => (log.sessionDetails?.exercises ?? []).map(exercise => ({ name: exercise.name, at: log.occurredAt }))), item => item.name, item => item.at),
    ...trainingExerciseSuggestions(logs),
  }, exclusions);
}

export async function changeTrainingSuggestion(input: unknown) {
  const { kind, value, hidden } = parseTrainingSuggestionChange(input);
  await (await getRepository()).setTrainingSuggestionExcluded({ kind, value }, hidden);
  return getTrainingInputSuggestions();
}
