import { useEffect, useState } from "react";
import { useHealthData } from "@/components/health-data-context";
import type { TrainingLibraryItem } from "@/lib/training-library";
import { optionalTrainingChoices, recoveryTrainingVideo, type OptionalTrainingDraft, type TrainingRecoveryMode } from "@/lib/training-period";
import { Play } from "reicon-react";
import styles from "./training-section.module.css";

export function TrainingRecovery({ mode, open, english, planName, onLog }: {
  mode?: TrainingRecoveryMode | null;
  open: boolean;
  english: boolean;
  planName?: string;
  onLog: (draft: OptionalTrainingDraft) => void;
}) {
  const { read, trainingLibrary } = useHealthData();
  const [library, setLibrary] = useState<TrainingLibraryItem[]>([]);
  const t = (en: string, zh: string) => english ? en : zh;

  useEffect(() => {
    if (!open || trainingLibrary) return;
    const controller = new AbortController();
    void read("/api/health/training/library", { signal: controller.signal }).then(async response => {
      if (!response.ok) return;
      const next = await response.json();
      if (!controller.signal.aborted && Array.isArray(next)) setLibrary(next);
    }).catch(() => undefined);
    return () => controller.abort();
  }, [open, read, trainingLibrary]);

  return <div className={styles.recovery}>
    <p className={styles.recoveryHint}>{mode === "rest" ? t("Rest today if you like, or pick something easy.", "今天可以休息，想动一动就挑一项。") : t("Pick one that fits how you feel today.", "按今天的状态挑一项就好。")}</p>
      <ul className={styles.recoveryList}>
        {optionalTrainingChoices.map(choice => {
          const name = english ? choice.en : choice.zh;
          const linkedVideo = recoveryTrainingVideo(choice, trainingLibrary ?? library);
          return <li key={choice.id}>
            <div><strong>{name}</strong><small>{choice.duration} {t("min", "分钟")} · {english ? choice.enHint : choice.zhHint}</small></div>
            <a className="icon-button subtle" href={linkedVideo.url} target="_blank" rel="noopener noreferrer" aria-label={t("Play ", "播放：") + name}><Play className="icon" weight="Outline" aria-hidden="true" /></a>
            <button type="button" className="text-button" aria-label={t("Log ", "记录：") + name} onClick={() => onLog({course:name,trainingType:choice.trainingType,bodyParts:choice.bodyParts,video:linkedVideo})}>{t("Log", "记录")}</button>
          </li>;
        })}
      </ul>
    {planName && <p className={styles.recoveryHint}>{t("Regular plan stays on: ", "常规课表仍待练：")}{planName}</p>}
  </div>;
}
