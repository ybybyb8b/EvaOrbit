import type { MenstrualPeriod, TrainingBodyPart, TrainingType, TrainingVideoRef } from "./types.ts";
import { isBilibiliVideoUrl } from "./training-video.ts";
import type { TrainingLibraryItem } from "./training-library.ts";

export type TrainingRecoveryMode = "rest" | "optional";
export type OptionalTrainingDraft = { course: string; trainingType: TrainingType; bodyParts: TrainingBodyPart[]; video?: TrainingVideoRef };

// Use the most recent recorded start on or before today, never a prediction.
// A newer ended record supersedes any older record left open; end day is inclusive.
export function trainingRecoveryMode(periods: Pick<MenstrualPeriod, "startedOn" | "endedOn">[], today: string): TrainingRecoveryMode | null {
  const period = periods.reduce<Pick<MenstrualPeriod, "startedOn" | "endedOn"> | undefined>((latest, next) =>
    next.startedOn <= today && (!latest || next.startedOn > latest.startedOn) ? next : latest, undefined);
  if (!period || (period.endedOn !== null && period.endedOn < today)) return null;
  const daysFromStart = (Date.parse(today + "T12:00:00Z") - Date.parse(period.startedOn + "T12:00:00Z")) / 86_400_000;
  if (!Number.isFinite(daysFromStart) || daysFromStart < 0) return null;
  return daysFromStart < 2 ? "rest" : "optional";
}

export function recoveryTrainingVideo(choice: (typeof optionalTrainingChoices)[number], items: TrainingLibraryItem[]): TrainingVideoRef {
  for (const item of items) {
    if (item.kind !== "course" || !item.course.videoEntry) continue;
    const video = item.course.videos[0];
    if (!video || !isBilibiliVideoUrl(video.url)) continue;
    const url = new URL(video.url);
    if (url.pathname.replace(/\/$/, "") !== new URL(choice.video.url).pathname.replace(/\/$/, "") || Number(url.searchParams.get("p") || "1") !== 1) continue;
    return { url: video.url, title: item.name, teacher: video.teacher || item.course.teacher, libraryId: item.id };
  }
  return choice.video;
}

export const optionalTrainingChoices: {
  id: string;
  zh: string;
  en: string;
  duration: string;
  zhHint: string;
  enHint: string;
  trainingType: TrainingType;
  bodyParts: TrainingBodyPart[];
  video: TrainingVideoRef;
}[] = [
  { id: "walk", zh: "Jo 日常恢复", en: "Jo active recovery", duration: "17", zhHint: "站姿踏步和摆臂，按自己的节奏跟", enHint: "Standing steps and arm swings, at your pace", trainingType: "cardio", bodyParts: ["全身"], video: { url:"https://www.bilibili.com/video/BV1N34y1L7fg/", title:"Jo 的日常恢复训练", teacher:"growwithjo" } },
  { id: "long-walk", zh: "Jo 低冲击踏步", en: "Jo low-impact walk", duration: "32", zhHint: "状态好再选，抬膝可以放低", enHint: "For higher-energy days; keep knee lifts low if needed", trainingType: "cardio", bodyParts: ["全身"], video: { url:"https://www.bilibili.com/video/BV1iJcMzvESC/", title:"Jo 姐的低冲击踏步有氧", teacher:"growwithjo" } },
  { id: "mobility", zh: "帕梅拉颈背拉伸", en: "Pamela neck & back stretch", duration: "8", zhHint: "以舒服的幅度跟练", enHint: "Keep the stretches comfortable", trainingType: "mixed", bodyParts: ["肩", "背"], video: { url:"https://www.bilibili.com/video/BV1uf4y187x1/", title:"帕梅拉 · 8 分钟颈背拉伸", teacher:"Pamela Reif" } },
  { id: "arms", zh: "Anna 手臂", en: "Anna arms", duration: "22", zhHint: "轻哑铃，按自己的节奏跟", enHint: "Light dumbbells, at your pace", trainingType: "strength", bodyParts: ["手臂"], video: { url:"https://www.bilibili.com/video/BV1iz421m79N/", title:"Anna · 20 分钟哑铃手臂训练", teacher:"Anna" } },
];
