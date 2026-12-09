import type { TrainingBodyPart, TrainingExercise, TrainingExercisePreset, TrainingType } from "./types.ts";
import { parseTrainingExercises, parseTrainingSessionDetails, parseTrainingLogPatch, ValidationError } from "./validation.ts";

export type TrainingCourseTemplate = {
  trainingType: TrainingType;
  bodyParts: TrainingBodyPart[];
  durationMinutes: number | null;
  teacher: string;
  notes: string;
  exercises: TrainingExercise[];
  videos: { url: string; title?: string }[];
};
export type TrainingLibraryInput =
  | { kind: "exercise"; name: string; exercise: Omit<TrainingExercisePreset, "name"> }
  | { kind: "course"; name: string; course: TrainingCourseTemplate };
export type TrainingLibraryItem = TrainingLibraryInput & { id: number };

export const trainingLibraryNameKey = (name: string) => name.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new ValidationError("训练模板格式不正确");
  return value as Record<string, unknown>;
}

export function parseTrainingLibraryItem(value: unknown): TrainingLibraryInput {
  const item = object(value);
  if (typeof item.name !== "string" || !item.name.trim() || item.name.trim().length > 120) throw new ValidationError("名称须为 1–120 个字符");
  const name = item.name.trim();
  if (item.kind === "exercise") {
    const {sets,target,phase} = parseTrainingExercises([{ ...object(item.exercise), id: "exercise", name }])[0];
    return { kind: "exercise", name, exercise: { sets, target, phase } };
  }
  if (item.kind !== "course") throw new ValidationError("请选择动作或课程");
  const course = object(item.course);
  const fields = parseTrainingLogPatch({
    trainingType: course.trainingType ?? "mixed",
    ...(Array.isArray(course.bodyParts) && !course.bodyParts.length ? {} : { bodyParts: course.bodyParts }),
    durationMinutes: course.durationMinutes ?? null,
    teacher: course.teacher ?? "",
    trainingContent: course.notes ?? "",
  });
  if (fields.durationMinutes !== null && !Number.isInteger(fields.durationMinutes)) throw new ValidationError("课程时长须为整数分钟");
  if ((fields.trainingContent?.length ?? 0) > 2500) throw new ValidationError("课程说明最多 2500 个字符");
  const details = parseTrainingSessionDetails({ plan: null, exercises: course.exercises ?? [], videos: course.videos ?? [] })!;
  const exercises = details.exercises.map(({id,name,sets,target,phase}) => ({id,name,sets,target,phase}));
  const videos = [...new Map(details.videos.map(({url,title}) => [url,{url,...(title?{title}:{})}])).values()];
  return { kind:"course", name, course: { trainingType: fields.trainingType ?? "mixed", bodyParts: fields.bodyParts ?? [], durationMinutes: fields.durationMinutes ?? null, teacher: fields.teacher ?? "", notes: fields.trainingContent ?? "", exercises, videos } };
}

export function searchTrainingLibrary(items: TrainingLibraryItem[], kind: TrainingLibraryInput["kind"], query: string) {
  const key = trainingLibraryNameKey(query);
  return items.filter(item=>item.kind===kind && (!key || trainingLibraryNameKey(item.kind==="course" ? [item.name,item.course.teacher,item.course.notes,...item.course.exercises.map(exercise=>exercise.name)].join(" ") : [item.name,item.exercise.target].join(" ")).includes(key)));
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
