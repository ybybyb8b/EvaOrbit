import type { TrainingBodyPart, TrainingExercise, TrainingExercisePreset, TrainingExerciseLog, TrainingLog, TrainingSessionDetails, TrainingType, TrainingVideoRef } from "./types.ts";
import { trainingVideoInput } from "./training-video.ts";
import { parseTrainingExercises, parseTrainingSessionDetails, parseTrainingLogPatch, ValidationError } from "./validation.ts";

export type TrainingCourseTemplate = {
  trainingType: TrainingType | null;
  bodyParts: TrainingBodyPart[];
  durationMinutes: number | null;
  teacher: string;
  notes: string;
  exercises: TrainingExercise[];
  videos: TrainingVideoRef[];
  videoEntry?: true;
  coverImage?: string;
  sourceCoverImage?: string;
  teacherEntry?: true;
  regularTeacher?: boolean;
};
export type TrainingLibraryInput =
  | { kind: "exercise"; name: string; exercise: Omit<TrainingExercisePreset, "name"> & { image?: string } }
  | { kind: "course"; name: string; course: TrainingCourseTemplate };
export type TrainingLibraryItem = TrainingLibraryInput & { id: number };

export const trainingLibraryNameKey = (name: string) => name.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new ValidationError("训练模板格式不正确");
  return value as Record<string, unknown>;
}

function libraryImage(value: unknown, label: string): string | undefined {
  if (value === undefined) return;
  if (typeof value !== "string" || value.length > 120000 || !/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value)) throw new ValidationError(label + "格式不正确或过大");
  return value;
}

export function parseTrainingLibraryItem(value: unknown): TrainingLibraryInput {
  const item = object(value);
  if (typeof item.name !== "string" || !item.name.trim() || item.name.trim().length > 120) throw new ValidationError("名称须为 1–120 个字符");
  const name = item.name.trim();
  if (item.kind === "exercise") {
    const exercise = object(item.exercise ?? {});
    const {sets,target,phase} = parseTrainingExercises([{ ...exercise, id: "exercise", name }])[0];
    const image=libraryImage(exercise.image,"动作参考图");
    return { kind: "exercise", name, exercise: { sets, target, phase, ...(image?{image}:{}) } };
  }
  if (item.kind !== "course") throw new ValidationError("请选择动作或课程");
  const course = object(item.course);
  if (course.teacherEntry===true) {
    if (course.videoEntry===true) throw new ValidationError("老师条目不能同时是视频");
    return {kind:"course",name,course:{teacherEntry:true,regularTeacher:course.regularTeacher===true,teacher:name,
      trainingType:null,bodyParts:[],durationMinutes:null,notes:"",exercises:[],videos:[]}};
  }
  const fields = parseTrainingLogPatch({
    ...(course.trainingType == null ? {} : { trainingType: course.trainingType }),
    ...(Array.isArray(course.bodyParts) && !course.bodyParts.length ? {} : { bodyParts: course.bodyParts }),
    durationMinutes: course.durationMinutes ?? null,
    teacher: course.teacher ?? "",
    trainingContent: course.notes ?? "",
  });
  if (fields.durationMinutes !== null && !Number.isInteger(fields.durationMinutes)) throw new ValidationError("课程时长须为整数分钟");
  if ((fields.trainingContent?.length ?? 0) > 2500) throw new ValidationError("课程说明最多 2500 个字符");
  const coverImage=course.videoEntry===true?libraryImage(course.coverImage,"视频封面"):undefined;
  const sourceCoverImage=course.videoEntry===true?libraryImage(course.sourceCoverImage,"视频封面"):undefined;
  const details = parseTrainingSessionDetails({ plan: null, exercises: course.exercises ?? [], videos: course.videos ?? [] })!;
  const exercises = details.exercises.map(({id,name,sets,target,phase}) => ({id,name,sets,target,phase}));
  const videos = [...new Map(details.videos.map(({url,title,teacher}) => [url,{url,...(title?{title}:{}),...(teacher?{teacher}:{})}])).values()];
  if (course.videoEntry === true && videos.length !== 1) throw new ValidationError("每条视频收藏须填一个有效视频链接");
  return { kind:"course", name, course: { trainingType: fields.trainingType ?? null, bodyParts: fields.bodyParts ?? [], durationMinutes: fields.durationMinutes ?? null, teacher: fields.teacher ?? "", notes: fields.trainingContent ?? "", exercises, videos, ...(course.videoEntry===true ? { videoEntry:true,regularTeacher:course.regularTeacher===true && Boolean(fields.teacher),...(coverImage?{coverImage}:{}),...(sourceCoverImage?{sourceCoverImage}:{}) } : {}) } };
}

export function searchTrainingLibrary(items: TrainingLibraryItem[], kind: TrainingLibraryInput["kind"], query: string) {
  const key = trainingLibraryNameKey(query);
  return items.filter(item=>item.kind===kind && (item.kind!=="course"||!item.course.teacherEntry) && (!key || trainingLibraryNameKey(item.kind==="course" ? [item.name,item.course.teacher,item.course.notes,...item.course.exercises.map(exercise=>exercise.name)].join(" ") : [item.name,item.exercise.target].join(" ")).includes(key)));
}

export function trainingCourseFromLog(log: TrainingLog): TrainingLibraryInput {
  return { kind: "course", name: log.course, course: {
    trainingType: log.trainingType, teacher: log.teacher,
    durationMinutes: log.durationMinutes === null ? null : Math.max(1, Math.round(log.durationMinutes)),
    bodyParts: [...log.bodyParts], notes: [log.trainingContent, log.notes].filter(Boolean).join("\n\n"),
    exercises: (log.sessionDetails?.exercises ?? []).map(({id,name,sets,target,phase})=>({id,name,sets,target,phase})),
    videos: (log.sessionDetails?.videos ?? []).map(({url,title,teacher})=>({url,...(title ? {title} : {}),...(teacher ? {teacher} : {})})),
  } };
}

export type LibraryVideo = TrainingVideoRef & { title: string; group: string; bodyParts?: TrainingBodyPart[]; entryId?: number; coverImage?: string };
export const libraryVideoKey = (url:string) => trainingVideoInput(url).url;
export const trainingLibraryStorageKey=(item:TrainingLibraryInput)=>item.kind==="course"&&item.course.videoEntry
  ? `video:${libraryVideoKey(item.course.videos[0].url)}` : item.kind==="course"&&item.course.teacherEntry
  ? `teacher:${trainingLibraryNameKey(item.name)}` : trainingLibraryNameKey(item.name);
export function libraryVideos(items: TrainingLibraryItem[]): LibraryVideo[] {
  const courses=items.filter((item):item is Extract<TrainingLibraryItem,{kind:"course"}>=>item.kind==="course");
  const regular = new Set(courses.filter(({course})=>course.videoEntry&&course.regularTeacher).map(({course})=>trainingLibraryNameKey(course.videos[0]?.teacher||course.teacher)));
  for (const {name,course} of courses) {
    if (!course.teacherEntry) continue;
    const key=trainingLibraryNameKey(name);
    if (course.regularTeacher) regular.add(key);
    else regular.delete(key);
  }
  const byUrl = new Map<string,LibraryVideo>();
  for(const item of [...courses.filter(item=>item.course.videoEntry),...courses.filter(item=>!item.course.videoEntry)]) {
    item.course.videos.forEach((video,index)=>{
      const url=libraryVideoKey(video.url);
      if(byUrl.has(url))return;
      const teacher=video.teacher||item.course.teacher;
      byUrl.set(url,{url,title:item.course.videoEntry?item.name:video.title || (item.course.videos.length>1?`${item.name} · ${index+1}`:item.name),...(teacher?{teacher}:{}),group:regular.has(trainingLibraryNameKey(teacher))?trainingLibraryNameKey(teacher):"",bodyParts:item.course.bodyParts,...(item.course.videoEntry?{entryId:item.id,coverImage:item.course.coverImage??item.course.sourceCoverImage}:{})});
    });
  }
  return [...byUrl.values()];
}

export function appendTrainingVideos(existing: TrainingVideoRef[], addition: TrainingVideoRef[]) {
  const seen=new Set(existing.map(video=>libraryVideoKey(video.url)));
  const added:TrainingVideoRef[]=[];
  for(const video of addition) {
    const key=libraryVideoKey(video.url);
    if(seen.has(key)||!key||existing.length+added.length>=8)continue;
    seen.add(key);added.push({url:key,...(video.title?{title:video.title}:{}),...(video.teacher?{teacher:video.teacher}:{})});
  }
  return added;
}

// Copy records without importing IDs, completion state, or a link back to the template.
export function copyTrainingLibraryCourse(course: TrainingCourseTemplate) {
  return {
    ...course,
    bodyParts: [...course.bodyParts],
    exercises: course.exercises.map(exercise => ({ ...exercise, id: crypto.randomUUID() })),
    videos: course.videos.map(video => ({ ...video })),
  };
}
