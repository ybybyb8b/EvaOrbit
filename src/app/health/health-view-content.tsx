"use client";
import {useFormPreview} from "@/components/form-preview";
import { ErrorNotice } from "@/components/error-notice";
import { PageLogAction } from "@/components/bottom-log-core";
import { Dumbbell, VideoPlay } from "reicon-react";
import { trainingLibraryHref, type TrainingLibrarySection } from "@/lib/training-library-navigation";
import { ToastNotice } from "@/components/action-toast";

import {HealthLink as Link} from "@/components/health-data-context";
import { useEffect, useState } from "react";
import type {HealthNavigation} from "@/components/health-data-context";
import { Icon } from "@/components/icons";
import { FormSheet } from "@/components/form-sheet";
import { useLocale } from "@/components/locale-controller";
import { PageHeading as PageHeader } from "@/components/page-heading";
import type { DailyNutritionSummary, HealthRecord, MedicationDoseEvent, MedicationPreset, MenstrualFlowRecord, MenstrualPeriod, ScheduledNotification, TrainingInputSuggestions, TrainingLog, TrainingPlan, WeightRecord, WeightSettings } from "@/lib/types";
import { DailyEnergyCard } from "./daily-energy-card";
import { HealthRecordEditor, SymptomUpdate } from "./health-record-editor";
import { TrainingSection } from "./training-section";
import { TrainingLibraryManager } from "./training-library";
import { PageNavigationBackAction } from "@/components/page-navigation-heading";
import { WeightSection } from "./weight-section";
import { PeriodMedicationSection } from "./period-medication-section";
import { SleepSection } from "./sleep-section";
import type { MeasuredSleepNight, DailySleepSummary } from "@/lib/sleep";
import { subscribeDataChanged } from "@/lib/data-changed";
import { followUpText, latestProgress } from "@/lib/symptom-episode";
import { EVAORBIT_TIME_ZONE } from "@/lib/time";
import { HealthOverview } from "./health-overview";
import { HealthEntrySheet } from "./health-quick-log";
import { healthRecordTypeLabels, healthRecordTypeLabelsZh } from "./health-record-utils";
import { trainingRecoveryMode, type TrainingRecoveryMode } from "@/lib/training-period";
import styles from "./health-detail.module.css";

type Dashboard = { current: HealthRecord[]; recent: HealthRecord[] };
export type HealthViewName = "overview" | "sleep" | "weight" | "training" | "training-library" | "energy" | "cycle";

export function HealthViewContent({ navigation, view = "overview", librarySection, initialSleepHistory, initialSleep, initial, initialEnergy, initialEnergyHistory, initialTraining, initialRecentTraining, initialTrainingSuggestions, initialFocusedTraining, initialTrainingPlan, initialTrainingRecovery, initialWeights, initialWeightSettings, initialFocusedWeight, initialPeriods, initialMenstrualFlows, initialMedicationPresets, initialMedicationDoses, initialMedicationReminders, today }: { navigation:HealthNavigation; view?: HealthViewName; librarySection?: TrainingLibrarySection; initialSleepHistory?:MeasuredSleepNight[]; initialSleep: DailySleepSummary; initial: Dashboard; initialEnergy: DailyNutritionSummary; initialEnergyHistory: DailyNutritionSummary[]; initialTraining: TrainingLog[]; initialRecentTraining: TrainingLog[]; initialTrainingSuggestions: TrainingInputSuggestions; initialFocusedTraining?: TrainingLog; initialTrainingPlan: TrainingPlan | null; initialTrainingRecovery?: TrainingRecoveryMode | null; initialWeights: WeightRecord[]; initialWeightSettings: WeightSettings; initialFocusedWeight?: WeightRecord; initialPeriods:MenstrualPeriod[]; initialMenstrualFlows:MenstrualFlowRecord[]; initialMedicationPresets:MedicationPreset[]; initialMedicationDoses:MedicationDoseEvent[]; initialMedicationReminders:ScheduledNotification[]; today: string }) {
  const preview=useFormPreview();

  const { english } = useLocale();
  const router = navigation;
  const [quickPicker, setQuickPicker] = useState(false);
  const dashboard = initial;
  const [editing, setEditing] = useState<HealthRecord | undefined>();
  const [editorOpen, setEditorOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => subscribeDataChanged(["health", "calendar"], () => router.refresh()), [router]);

  function closeEditor() { setEditorOpen(false); setEditing(undefined); }
  function openEdit(record: HealthRecord) { setError(""); setMessage(""); setEditing(record); setEditorOpen(true); }

  function recordSaved() {
    setMessage(english ? "Health record saved" : "健康记录已保存");
    router.refresh();
  }

  const attention = dashboard.current.length > 0 ? <section className="health-section health-current-section"><div className="section-heading"><div><h2>{english ? "In view now" : "当前关注"}</h2></div><span>{dashboard.current.length}</span></div><div className="health-record-list">{dashboard.current.map((record) => <HealthRecordPreview key={record.id} record={record} onUpdated={recordSaved} onEdit={() => openEdit(record)} />)}</div></section> : null;
  const titles = { "training-library": librarySection === "video" ? (english ? "Video library" : "视频库") : librarySection === "exercise" ? (english ? "Exercise library" : "动作库") : (english ? "Training library" : "训练库"), overview: "Health", sleep: english ? "Sleep" : "睡眠", weight: english ? "Weight" : "体重", training: english ? "Training" : "训练", energy: english ? "Energy" : "能量", cycle: english ? "Period & medication" : "经期与用药" };
  return <div className={`page health-page health-refined${view !== "overview" ? ` ${styles.detail}` : ""}`} data-view={view} data-has-current={dashboard.current.length > 0}>
    {view !== "training" && <PageHeader eyebrow="" title={titles[view]} action={view === "overview" ? <PageLogAction label={english ? "Log health" : "记录健康"} className="button primary" onClick={() => setQuickPicker(true)}><Icon name="plus" />{english ? "Log" : "记录"}</PageLogAction> : undefined} />}
    {quickPicker && <HealthEntrySheet includeDaily initialDate={today} onClose={() => setQuickPicker(false)} onSaved={recordSaved} />}
    {message && <ToastNotice message={message} onShown={() => setMessage("")} />}
    {error && <ErrorNotice>{error}</ErrorNotice>}
    {editorOpen && <FormSheet title={editing ? (english ? "Edit health record" : "编辑健康记录") : (english ? "Add health record" : "新增健康记录")} onClose={closeEditor} formId="health-record-form" submitLabel={english ? "Save" : "保存"} busy={saving} submitDisabled={preview}><HealthRecordEditor key={editing ? `edit-${editing.id}` : "new"} formId="health-record-form" editing={editing} onSavingChange={setSaving} onCancel={closeEditor} onSaved={() => { closeEditor(); recordSaved(); }} /></FormSheet>}
    {view === "overview" && <HealthOverview initialSleepHistory={initialSleepHistory} initialSleep={initialSleep} initialEnergy={initialEnergy} initialTraining={initialTraining} initialWeights={initialWeights} initialPeriods={initialPeriods} initialMedicationReminders={initialMedicationReminders} today={today}>{attention}</HealthOverview>}
    {view === "cycle" && <PeriodMedicationSection initialPeriods={initialPeriods} initialFlows={initialMenstrualFlows} initialPresets={initialMedicationPresets} initialDoses={initialMedicationDoses} initialReminders={initialMedicationReminders}/>}
    {view === "weight" && <WeightSection initialRecords={initialWeights} initialSettings={initialWeightSettings} initialFocused={initialFocusedWeight} />}
    {view === "sleep" && <SleepSection initial={initialSleep} history={initialSleepHistory} onRefresh={router.refresh} />}
    {view === "training" && <TrainingSection overviewAction={<TrainingLibraryActions english={english} />} onExitFocused={() => router.push("/health?view=training")} initialPlan={initialTrainingPlan} recoveryMode={initialTrainingRecovery === undefined ? trainingRecoveryMode(initialPeriods, today) : initialTrainingRecovery} initial={initialTraining} initialRecent={initialRecentTraining} initialSuggestions={initialTrainingSuggestions} initialFocused={initialFocusedTraining} today={today} />}
    {view === "training-library" && <>
      <PageNavigationBackAction onBack={() => router.push("/health?view=training")} />
      <TrainingLibraryManager key={librarySection ?? "all"} section={librarySection} suggestions={initialTrainingSuggestions} history={initialRecentTraining} />
    </>}
    {view === "energy" && <DailyEnergyCard initial={initialEnergy} initialHistory={initialEnergyHistory} />}
  </div>;
}

function TrainingLibraryActions({ english }: { english: boolean }) {
  return <nav className={styles.trainingLibraryActions} aria-label={english ? "Training library" : "训练资料"}>
    <Link href={trainingLibraryHref("video")}><VideoPlay size={16} weight="Outline" aria-hidden="true"/><span>{english ? "Videos" : "视频库"}</span></Link>
    <Link href={trainingLibraryHref("exercise")}><Dumbbell size={16} weight="Outline" aria-hidden="true"/><span>{english ? "Exercises" : "动作库"}</span></Link>
  </nav>;
}

function HealthRecordPreview({ record, onEdit, onUpdated }: { record: HealthRecord; onUpdated: () => void; onEdit: () => void }) {
  const { english } = useLocale();
  const latest = latestProgress(record);
  const date = (at: string) => new Date(at).toLocaleDateString(english ? "en-US" : "zh-CN", { month: "short", day: "numeric", timeZone: EVAORBIT_TIME_ZONE });
  return <article className="health-current-card"><Link href={`/health/records/${record.id}`} className="health-current-main"><span><strong>{record.title}</strong><small>{latest ? `${date(latest.occurredAt)} · ${followUpText(latest, english).slice(0, 50)}` : `${english ? healthRecordTypeLabels[record.type] : healthRecordTypeLabelsZh[record.type]} · ${date(record.occurredAt)}`}</small></span></Link><SymptomUpdate record={record} onSaved={onUpdated} /><button className="text-button" onClick={onEdit}>{record.type === "symptom" ? (english ? "Edit symptom" : "编辑症状") : (english ? "Edit" : "编辑")}</button></article>;
}
