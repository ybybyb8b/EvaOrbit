import type { TrainingLog } from "./types";

const activityNames: Record<string, [string, string]> = {
  cycling: ["骑行", "Cycling"], functionalStrengthTraining: ["功能性力量训练", "Functional strength"], hiking: ["徒步", "Hiking"],
  rowing: ["划船", "Rowing"], running: ["跑步", "Running"], traditionalStrengthTraining: ["传统力量训练", "Strength training"],
  swimming: ["游泳", "Swimming"], walking: ["步行", "Walking"], yoga: ["瑜伽", "Yoga"],
  pilates: ["普拉提", "Pilates"], highIntensityIntervalTraining: ["高强度间歇训练", "HIIT"], coreTraining: ["核心训练", "Core training"],
  elliptical: ["椭圆机", "Elliptical"], stairClimbing: ["爬楼机", "Stair climbing"], mixedCardio: ["混合有氧", "Mixed cardio"],
  dance: ["舞蹈", "Dance"], cooldown: ["放松", "Cooldown"], flexibility: ["柔韧性训练", "Flexibility"],
};

export function workoutActivityLabel(log: TrainingLog, english = false) {
  const type = log.workout?.workout?.activityType;
  return type === undefined ? "" : activityNames[log.workout?.workout?.activityName ?? ""]?.[english ? 1 : 0] ?? `${english ? "Workout" : "运动"} (${type})`;
}

export function workoutStatus(log: TrainingLog, english = false) {
  const count = log.sessionDetails?.workoutLogIds?.length;
  if (count) return english ? `${count} linked Apple Watch workouts` : `已关联 ${count} 项 Apple Watch 运动`;
  if (!log.workout) return english ? "Manual" : "手动记录";
  if (log.workoutDeleted) return english ? "Deleted in Apple Health" : "已在 Apple Health 删除";
  return log.detailsCompletedAt ? "Apple Health" : english ? "Apple Health · Add details" : "Apple Health · 待补充";
}

export function linkedTrainingWorkoutFacts(workouts: TrainingLog[]) {
  if (!workouts.length) return null;
  const first = workouts.reduce((earliest, workout) => Date.parse(workout.occurredAt) < Date.parse(earliest.occurredAt) ? workout : earliest);
  const seconds = workouts.reduce((sum, workout) => sum + (workout.workout?.workout?.durationSeconds ?? (workout.durationMinutes ?? 0) * 60), 0);
  return {
    occurredAt: first.occurredAt,
    occurredHasExplicitTime: first.occurredHasExplicitTime,
    trainingType: workouts.every(workout => workout.trainingType === first.trainingType) ? first.trainingType : "mixed" as const,
    durationMinutes: seconds > 0 ? Math.max(1, Math.round(seconds / 60)) : null,
  };
}

export function trainingWorkoutSession(logs: TrainingLog[], workoutId: number) {
  const matches = logs.filter(log => !log.workout && log.sessionDetails?.workoutLogIds?.includes(workoutId));
  return matches.find(log => log.planCompleted) ?? matches[0];
}

export function trainingRecordsWithoutSources(logs: TrainingLog[], sessions = logs) {
  const linked = new Set(sessions.flatMap(log => log.sessionDetails?.workoutLogIds ?? []));
  return logs.filter(log => !log.workout || !linked.has(log.id));
}

/** Prefer a saved session in summaries; its original Workout rows remain editable in Health. */
export function trainingSessionsForSummary(logs: TrainingLog[]) {
  const linkedIds = new Set(logs.flatMap(log => log.sessionDetails?.workoutLogIds ?? []));
  const groups = new Map<string, TrainingLog>();
  for (const log of logs) {
    const ids = log.sessionDetails?.workoutLogIds;
    if (!ids?.length) continue;
    const key = [...ids].sort((a, b) => a - b).join(",");
    const saved = groups.get(key);
    if (!saved || (!saved.planCompleted && log.planCompleted) || (Boolean(saved.planCompleted) === Boolean(log.planCompleted) && log.id > saved.id)) groups.set(key, log);
  }
  const summaryIds = new Set([...groups.values()].map(log => log.id));
  return logs.filter(log => log.sessionDetails?.workoutLogIds?.length ? summaryIds.has(log.id) : !linkedIds.has(log.id));
}
