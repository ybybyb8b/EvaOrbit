import type { TrainingCourseTemplate } from "./training-library.ts";
import { reuseTrainingExercises, trainingExerciseKey } from "./training-session.ts";
import type { TrainingExerciseLog, TrainingSessionDetails, TrainingType } from "./types.ts";

type Video = TrainingSessionDetails["videos"][number];
type Fields = { trainingType: TrainingType; durationMinutes: number | null; teacher: string; notes: string; bodyParts: TrainingCourseTemplate["bodyParts"] };
type Draft = Fields & { exercises: TrainingExerciseLog[]; videos: Video[] };
type Field = keyof Fields;
export type AppliedCourse = { fields: Partial<Fields>; retained: Field[]; exercises: TrainingExerciseLog[]; videos: Video[] };
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);


/** Only replace untouched values owned by the previous course; recorded progress and manual values stay. */
export function applyTrainingCourse(current: Draft, course: TrainingCourseTemplate, previous?: AppliedCourse, keepType = false, keepMinutes = false) {
  const retained = new Set(previous?.retained ?? []);
  const fields: Partial<Fields> = {};
  const changes: Partial<Fields> = {};
  function apply<K extends Field>(key: K, next: Fields[K] | null, neutral: boolean, reset: Fields[K]) {
    if ((key === "trainingType" && keepType) || (key === "durationMinutes" && keepMinutes)) return;
    const wasApplied = previous && Object.hasOwn(previous.fields, key);
    if (retained.has(key) || (wasApplied ? !same(current[key], previous.fields[key]) : !neutral)) {
      retained.add(key);
      return;
    }
    if (next === null && !wasApplied) return;
    const value = next ?? reset;
    fields[key] = value;
    changes[key] = value;
  }
  apply("trainingType", course.trainingType, current.trainingType === "mixed", "mixed");
  apply("durationMinutes", course.durationMinutes, current.durationMinutes === null, null);
  apply("teacher", course.teacher, !current.teacher, "");
  apply("notes", course.notes, !current.notes, "");
  apply("bodyParts", course.bodyParts, !current.bodyParts.length, []);

  const keptExercises = current.exercises.filter(row => !previous?.exercises.some(old => old.id === row.id && old.name === row.name && old.sets === row.sets && old.target === row.target && (old.phase ?? "training") === (row.phase ?? "training") && old.completed === row.completed && old.completedSets === row.completedSets));
  const keptVideos = current.videos.filter(row => !previous?.videos.some(old => old.url === row.url && old.title === row.title && old.teacher === row.teacher && old.completed === row.completed));
  const pendingExercises = new Set(course.exercises.map(trainingExerciseKey));
  for (const row of keptExercises) pendingExercises.delete(trainingExerciseKey(row));
  const pendingVideos = course.videos.filter(row => !keptVideos.some(old => old.url === row.url));
  if (keptExercises.length + pendingExercises.size > 30 || keptVideos.length + pendingVideos.length > 8) return null;
  const exercises = reuseTrainingExercises(keptExercises, course.exercises);
  const videos = [...keptVideos, ...pendingVideos.map(video => ({ ...video, completed: false }))];
  const applied: AppliedCourse = { fields, retained: [...retained], exercises: exercises.slice(keptExercises.length), videos: videos.slice(keptVideos.length) };
  return { next: { ...current, ...changes, exercises, videos }, applied };
}
