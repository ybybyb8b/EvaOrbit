import type { TrainingExercise, TrainingPlan, TrainingPlanDay, TrainingVideoRef } from "./types.ts";
import { parseNewTrainingLog, parseTrainingLogPatch, parseTrainingExercises, ValidationError } from "./validation.ts";
import type { NewTrainingLog } from "./repositories/types";

export type TrainingPlanWrite = Pick<TrainingPlan, "name" | "days" | "currentDayId"> & { expectedVersion: number };
export type TrainingWorkoutDetails = Pick<NewTrainingLog, "bodyParts" | "teacher" | "course" | "notes" | "trainingContent" | "sessionDetails">;
export type TrainingPlanCompletion = { expectedVersion: number; dayId: string; requestKey: string } & (
  { workoutLogId?: never; log: NewTrainingLog } | { workoutLogId: number; log: TrainingWorkoutDetails }
);

export function trainingTemplate(): Pick<TrainingPlan, "name" | "days" | "currentDayId"> {
  const days: TrainingPlanDay[] = [
    { id: "day-1", name: "上肢 + 核心", trainingType: "strength", bodyParts: ["手臂", "核心"], durationMinutes: null, content: "Anna 手臂塑形视频 + 自主核心训练", videoUrls: [] },
    { id: "day-2", name: "低冲击有氧", trainingType: "cardio", bodyParts: ["全身"], durationMinutes: 25, content: "帕梅拉有氧跟练，约 25 分钟", videoUrls: [] },
    { id: "day-3", name: "臀腿后侧 + 背部", trainingType: "strength", bodyParts: ["腿", "背"], durationMinutes: null, content: "臀桥、罗马尼亚硬拉、蚌式开合、划船等自主训练", videoUrls: [] },
    { id: "day-4", name: "核心 + 轻有氧", trainingType: "mixed", bodyParts: ["核心", "全身"], durationMinutes: null, content: "Anna 核心训练 + 轻有氧", videoUrls: [] },
  ];
  return { name: "四日循环训练", days, currentDayId: days[0].id };
}

// The built-in descriptions are personal plan content, not interface translations.
const videoCycleDescriptions = {
  a: { en: "Swap the seated back extensions for knee push-ups. One weight throughout. If the whole session feels easy and steady twice, try +0.5 kg next time.", zh: "坐姿山羊挺身换跪姿俯卧撑，全程用同一重量。整节连续两次都轻松且动作稳，下次再试加 0.5 kg。" },
  aLight: { en: "Follow Anna, then do slow standing rows. Lower slowly and pause at the top.", zh: "跟完 Anna 再做站姿划船。慢放，顶端停一下，不用数次数。" },
  b: { en: "Plan 30 min of moderate cardio per week. Count time you can talk but not sing, excluding easy warm-up and cool-down. With only two sessions, split the cardio between A and C. If you miss the goal, reserve the time first next week; no catch-up.", zh: "每周先排 30 分钟中等有氧，只算能说话但不能唱歌的时间，不把轻松热身和放松算进去。只有两次空就拆到 A、C；没做到，下周先留时间，不补课。" },
  bLight: { en: "Keep punches in place if turns feel uncomfortable. Use a smaller range for diagonal bends. These minutes count toward the same weekly goal when moderate.", zh: "转身不舒服就原地出拳，对角弯腰缩小幅度。达到中等强度的实际分钟数同样计入当周目标。" },
  c: { en: "Bodyweight only. Short kneeling or plank segments are optional if uncomfortable; no need to finish the timer.", zh: "下肢不加重量。短跪撑和平板可正常跟，手腕或膝盖不舒服就提早停，不用撑到铃响。" },
  cLight: { en: "Follow the side-glute video, then do a slow dead bug. Repeat once if comfortable.", zh: "跟完侧臀视频，再慢做一轮死虫式。动作稳、有余力可再做一轮。" },
};

/** Refresh only untouched descriptions from the old English template, never personal edits or history. */
export function localizeSavedVideoCycleDescriptions(plan: TrainingPlan): TrainingPlan {
  let changed = false;
  const days = plan.days.map(day => {
    const descriptions = day.id === "video-cycle-a" ? [videoCycleDescriptions.a, videoCycleDescriptions.aLight]
      : day.id === "video-cycle-b" ? [videoCycleDescriptions.b, videoCycleDescriptions.bLight]
      : day.id === "video-cycle-c" ? [videoCycleDescriptions.c, videoCycleDescriptions.cLight] : null;
    if (!descriptions) return day;
    const [regular, alternate] = descriptions;
    const swapRegular = day.content === regular.en;
    const swapAlternate = day.shortVersion?.content === alternate.en;
    if (!swapRegular && !swapAlternate) return day;
    changed = true;
    return { ...day, ...(swapRegular ? {content: regular.zh} : {}),
      ...(swapAlternate && day.shortVersion ? {shortVersion: {...day.shortVersion, content: alternate.zh}} : {}) };
  });
  return changed ? {...plan, days} : plan;
}

export function videoCycleTemplate(english: boolean): Pick<TrainingPlan,"name"|"days"|"currentDayId"> {
  const t = (en: string, zh: string) => english ? en : zh;
  const video = (id: string, teacher: string, en: string, zh: string): TrainingVideoRef =>
    ({url: "https://www.bilibili.com/video/" + id + "/", title: t(en, zh), teacher});
  const fei = video("BV1MLkvzME8o",t("Coach Fei","费教练"),"Back & arms · edited follow-along","背部＋手臂 · 精简跟练");
  const anna = video("BV1iz421m79N","Anna","22-min dumbbell arms","22 分钟哑铃手臂");
  const eleni = video("BV1PeLm6JEFw","Eleni","33-min low-impact cardio","33 分钟低冲击有氧");
  const boxing = video("BV1M64y117Mw","Pamela","15-min no-jump cardio boxing","15 分钟无跳跃有氧拳击");
  const sideGlutes = video("BV1X5411d71V","Pamela","12-min side glutes","12 分钟侧臀");
  const glutes = video("BV1oy4y167Ui","Pamela","10-min glutes & abs","10 分钟臀腹二合一");
  function videos(items: TrainingVideoRef[]) {
    return {videoUrls: items.map(v=>v.url),videoTitles:Object.fromEntries(items.map(v=>[v.url,v.title!])),videoTeachers:Object.fromEntries(items.map(v=>[v.url,v.teacher!]))};
  }
  function exercise(id: string, name: string, target: string, sets: number | null): TrainingExercise {
    return {id, name, target, sets, phase:"training"};
  }
  const days: TrainingPlanDay[] = [
    {id:"video-cycle-a",name:t("Upper body & back","上肢＋背"),trainingType:"strength",bodyParts:["手臂","背","肩","胸"],durationMinutes:45,
      content:videoCycleDescriptions.a.zh,
      ...videos([fei]),exercises:[exercise("video-cycle-knee-pushup",t("Knee push-ups","跪姿俯卧撑"),t("25 sec · repeat if steady","25 秒 · 稳定再做一轮"),null)],
      shortVersion:{durationMinutes:26,videos:[anna],
        content:videoCycleDescriptions.aLight.zh,
        exercises:[exercise("video-cycle-interval-row",t("Standing single-arm row","站姿单臂划船"),t("45 sec on · 15 sec to switch or rest","45 秒划船＋15 秒换边或休息"),null)]}},
    {id:"video-cycle-b",name:t("Low-impact cardio","低冲击有氧"),trainingType:"cardio",bodyParts:["全身"],durationMinutes:33,
      content:videoCycleDescriptions.b.zh,
      ...videos([eleni]),
      shortVersion:{durationMinutes:15,videos:[boxing],
        content:videoCycleDescriptions.bLight.zh}},
    {id:"video-cycle-c",name:t("Core & glutes","核心＋臀"),trainingType:"strength",bodyParts:["核心","腿"],durationMinutes:25,
      content:videoCycleDescriptions.c.zh,
      ...videos([sideGlutes,glutes]),
      shortVersion:{durationMinutes:15,videos:[sideGlutes],
        content:videoCycleDescriptions.cLight.zh,
        exercises:[exercise("video-cycle-dead-bug",t("Dead bug","死虫式"),"30s",null)]}},
  ];
  return {name:t("Training cycle","训练循环"),days,currentDayId:days[0].id};
}

// Keep the same day through reordering; after deletion prefer its next surviving day.
export function retainedTrainingDay(previous: TrainingPlanDay[], next: TrainingPlanDay[], current: string | null): string | null {
  if (next.some(day => day.id === current)) return current;
  const index = previous.findIndex(day => day.id === current);
  for (let offset = 1; offset <= previous.length; offset++) {
    const candidate = previous[(index + offset) % previous.length];
    if (next.some(day => day.id === candidate.id)) return candidate.id;
  }
  return next[0]?.id ?? null;
}

export function trainingPlanDayVariant(day: TrainingPlanDay, short: boolean): TrainingPlanDay {
  if (!short || !day.shortVersion) return day;
  const { durationMinutes, videos, content, exercises } = day.shortVersion;
  return { ...day, durationMinutes, ...(content === undefined ? {} : {content}), ...(exercises === undefined ? {} : {exercises}), videoUrls:videos.map(v=>v.url),
    videoTitles:Object.fromEntries(videos.flatMap(v=>v.title?[[v.url,v.title]]:[])),
    videoTeachers:Object.fromEntries(videos.flatMap(v=>v.teacher?[[v.url,v.teacher]]:[])),
    videoLibraryIds:Object.fromEntries(videos.flatMap(v=>v.libraryId?[[v.url,v.libraryId]]:[])) };
}

export function trainingDayDraft(plan: TrainingPlan, short = false) {
  const index = plan.days.findIndex(day => day.id === plan.currentDayId);
  const source = plan.days[index];
  const day = source && trainingPlanDayVariant(source, short);
  if (!day) throw new ValidationError("请先添加训练日");
  return { trainingType: day.trainingType, bodyParts: [...day.bodyParts], teacher: day.courseTeacher ?? "", course: day.courseName ?? "", durationMinutes: day.durationMinutes, notes: "", sessionDetails: {
    plan: { name: plan.name, dayName: day.name, dayNumber: index + 1, content: day.content },
    exercises: (day.exercises ?? []).map(({id,name,sets,target,phase,image}) => ({id,name,sets,target,phase,image,completedSets:0,completed:false})),
    videos: day.videoUrls.map(url => ({ url, ...(day.videoTitles?.[url] ? { title: day.videoTitles[url] } : {}), ...(day.videoTeachers?.[url] ? { teacher:day.videoTeachers[url] } : {}), completed: false })),
  } };
}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new ValidationError("训练计划格式不正确");
  return value as Record<string, unknown>;
}
function text(value: unknown, limit: number, required = true): string {
  if (typeof value !== "string" || value.trim().length > limit || (required && !value.trim())) throw new ValidationError("训练计划字段为空或过长");
  return value.trim();
}
function version(value: unknown) {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) throw new ValidationError("训练计划版本不正确");
  return value;
}

function libraryId(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1) throw new ValidationError("训练库来源不正确");
  return value;
}

function parsePlanExercises(value: unknown): TrainingExercise[] {
  return parseTrainingExercises(value).map((exercise,index)=>{
    const {libraryId:linked,image}=object((value as unknown[])[index]);
    if(image!==undefined && (typeof image!=="string" || image.length>120000 || !/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(image))) throw new ValidationError("动作参考图格式不正确或过大");
    return {...exercise,...(linked===undefined?{}:{libraryId:libraryId(linked)}),...(typeof image==="string"?{image}:{})};
  });
}

function parseShortVersion(value: unknown): NonNullable<TrainingPlanDay["shortVersion"]> {
  const input = object(value);
  const minutes = input.durationMinutes;
  if (minutes !== null && (typeof minutes !== "number" || !Number.isInteger(minutes) || minutes < 1 || minutes > 1440)) throw new ValidationError("轻量跟练时长须为 1–1440 分钟");
  if (!Array.isArray(input.videos) || !input.videos.length || input.videos.length > 8) throw new ValidationError("轻量跟练须有 1–8 个视频");
  const videos: TrainingVideoRef[] = input.videos.map(value => {
    const v = object(value);
    const url = text(v.url,250);
    try { if (!["http:","https:"].includes(new URL(url).protocol)) throw new Error(); }
    catch { throw new ValidationError("视频链接必须为完整的 http 或 https 地址"); }
    return {url,...(v.title?{title:text(v.title,300)}:{}),...(v.teacher?{teacher:text(v.teacher,120)}:{}),...(v.libraryId!==undefined?{libraryId:libraryId(v.libraryId)}:{})};
  });
  if (new Set(videos.map(v=>v.url)).size !== videos.length) throw new ValidationError("轻量跟练视频不可重复");
  return { durationMinutes:minutes, videos, ...(input.content === undefined ? {} : {content:text(input.content, 2500, false)}), ...(input.exercises === undefined ? {} : {exercises:parsePlanExercises(input.exercises)}) };
}

export function parseTrainingPlanWrite(value: unknown): TrainingPlanWrite {
  const input = object(value);
  if (!Array.isArray(input.days) || input.days.length > 30) throw new ValidationError("训练日最多 30 个");
  const days = input.days.map(value => {
    const day = object(value);
    const id = text(day.id, 64);
    if (!/^[a-zA-Z0-9-]+$/.test(id)) throw new ValidationError("训练日 ID 不正确");
    const fields = parseNewTrainingLog({ ...day, occurredAt: "2026-01-01T04:00:00Z" });
    if (fields.durationMinutes !== null && !Number.isInteger(fields.durationMinutes)) throw new ValidationError("训练时长须为整数分钟");
    if (!Array.isArray(day.videoUrls) || day.videoUrls.length > 8) throw new ValidationError("每个训练日最多 8 个视频链接");
    const videoUrls = day.videoUrls.map(value => {
      const url = text(value, 250);
      try { if (!["http:", "https:"].includes(new URL(url).protocol)) throw new Error(); }
      catch { throw new ValidationError("视频链接须为完整的 http 或 https 地址"); }
      return url;
    });
    const titles = day.videoTitles === undefined ? undefined : object(day.videoTitles);
    const videoTitles = titles && Object.fromEntries(videoUrls.filter(url => titles[url] !== undefined).map(url => [url, text(titles[url], 300)]));
    const teachers = day.videoTeachers === undefined ? undefined : object(day.videoTeachers);
    const videoTeachers = teachers && Object.fromEntries(videoUrls.filter(url=>teachers[url]!==undefined).map(url=>[url,text(teachers[url],120)]));
    const libraryIds = day.videoLibraryIds === undefined ? undefined : object(day.videoLibraryIds);
    const videoLibraryIds = libraryIds && Object.fromEntries(videoUrls.filter(url=>libraryIds[url]!==undefined).map(url=>[url,libraryId(libraryIds[url])]));
    const exercises = day.exercises === undefined ? undefined : parsePlanExercises(day.exercises);
    return { id, name: text(day.name, 120), trainingType: fields.trainingType, bodyParts: fields.bodyParts, durationMinutes: fields.durationMinutes, content: text(day.content, 2500, false), videoUrls, ...(day.courseName === undefined ? {} : { courseName: text(day.courseName, 120, false) }), ...(day.courseTeacher === undefined ? {} : { courseTeacher: text(day.courseTeacher, 120, false) }), ...(videoTitles ? { videoTitles } : {}), ...(videoTeachers ? { videoTeachers } : {}), ...(exercises ? { exercises } : {}), ...(day.shortVersion === undefined ? {} : {shortVersion:parseShortVersion(day.shortVersion)}), ...(videoLibraryIds && Object.keys(videoLibraryIds).length ? {videoLibraryIds} : {}) };
  });
  if (new Set(days.map(day => day.id)).size !== days.length) throw new ValidationError("训练日 ID 不能重复");
  const currentDayId = input.currentDayId === null ? null : text(input.currentDayId, 64);
  if (days.length ? !days.some(day => day.id === currentDayId) : currentDayId !== null) throw new ValidationError("当前训练日不在计划中");
  return { name: text(input.name, 120), days, currentDayId, expectedVersion: version(input.expectedVersion) };
}

export function parseTrainingPlanCompletion(value: unknown): TrainingPlanCompletion {
  const input = object(value);
  const requestKey = text(input.requestKey, 36);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(requestKey)) throw new ValidationError("完成请求标识不正确");
  const completion = { expectedVersion: version(input.expectedVersion), dayId: text(input.dayId, 64), requestKey };
  if (input.workoutLogId !== undefined) {
    if (typeof input.workoutLogId !== "number" || !Number.isSafeInteger(input.workoutLogId) || input.workoutLogId < 1) throw new ValidationError("Workout 记录标识不正确");
    const body = object(input.log);
    if (["occurredAt", "occurredHasExplicitTime", "trainingType", "durationMinutes"].some(key => key in body)) throw new ValidationError("Workout 原始运动数据不可修改");
    const log = parseTrainingLogPatch(body);
    if (!log.bodyParts?.length) throw new ValidationError("请至少选择一个训练部位");
    if (log.sessionDetails?.workoutLogIds?.length) throw new ValidationError("请使用一种运动关联方式");
    return { ...completion, workoutLogId: input.workoutLogId, log: { bodyParts: log.bodyParts, teacher: log.teacher ?? "", course: log.course ?? "", notes: log.notes ?? "", trainingContent: log.trainingContent ?? "", sessionDetails: log.sessionDetails } };
  }
  const log = parseNewTrainingLog(input.log);
  if (log.durationMinutes !== null && !Number.isInteger(log.durationMinutes)) throw new ValidationError("训练时长须为整数分钟");
  return { ...completion, log };
}
