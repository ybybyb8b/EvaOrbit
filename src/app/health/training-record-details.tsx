import type { TrainingLog } from "@/lib/types";
import { exerciseTargetParts } from "@/lib/training-session";
import styles from "./training-section.module.css";

export function hasTrainingDetails(log: TrainingLog) {
  return Boolean(log.sessionDetails?.exercises.length || log.sessionDetails?.videos.length || log.notes.trim() || log.trainingContent?.trim());
}

export function TrainingRecordDetails({ log, english }: { log: TrainingLog; english: boolean }) {
  if (!hasTrainingDetails(log)) return null;
  const session = log.sessionDetails;
  const exercises = session?.exercises ?? [];
  const videos = session?.videos ?? [];
  const notes = [...new Set([log.notes, log.trainingContent].map(value => value?.trim()).filter(Boolean))];
  const unmarked = english ? "Not marked done" : "未标记完成";
  return <div className={styles.logDetails}>
    {(["warmup", "training"] as const).map(phase => {
      const list = exercises.filter(item => (item.phase ?? "training") === phase);
      if (!list.length) return null;
      const label = phase === "warmup" ? (english ? "Warm-up" : "热身") : (english ? "Exercises" : "动作");
      return <section key={phase}><h3>{label}</h3><ul>{list.map(item => {
        const partial = item.completedSets > 0 && item.sets !== null && item.completedSets < item.sets;
        const sets = partial ? `${item.completedSets}/${item.sets}` : session?.plan && !item.completed ? "" : item.sets || "";
        const { side, reps } = exerciseTargetParts(item.target);
        const sideLabel = side === "single" ? (english ? "Single side" : "单侧") : side === "both" ? (english ? "Both sides" : "双侧") : "";
        const amounts = [sets ? `${sets} ${english ? "sets" : "组"}` : "", session?.plan && !item.completed && !partial ? "" : reps].filter(Boolean).join(" × ");
        const detail = [sideLabel, amounts, session?.plan && !item.completed && !partial ? unmarked : ""].filter(Boolean).join(" · ");
        return <li key={item.id}><strong>{item.name}</strong>{detail && <span>{detail}</span>}</li>;
      })}</ul></section>;
    })}
    {videos.length > 0 && <section><h3>{english ? "Follow-along videos" : "跟练视频"}</h3><ul>{videos.map((video, index) => <li key={`${index}:${video.url}`}><strong title={video.url}>{video.title || video.url}</strong>{(video.teacher || !video.completed) && <span>{[video.teacher, !video.completed && unmarked].filter(Boolean).join(" · ")}</span>}</li>)}</ul></section>}
    {notes.length > 0 && <section><h3>{english ? "Notes" : "备注"}</h3>{notes.map(note => <p key={note}>{note}</p>)}</section>}
  </div>;
}
