import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { listHealthRecords } from "../../lib/services/health";
import { buildHealthDashboard } from "../../lib/health-dashboard";
import { getDailyNutritionSummary, listDailyNutritionHistory } from "../../lib/services/nutrition";
import { getTrainingInputSuggestions, getTrainingDetailsRecord, listTrainingLogs, getTrainingPlan } from "../../lib/services/training";
import { dateInEvaOrbit, dateRange, shiftDate } from "../../lib/time";
import { getWeightRecord, getWeightSettings, listWeightRecords } from "../../lib/services/weight";
import { listMedicationDoseEvents,listMedicationPresets,listMenstrualFlowRecords,listMenstrualPeriods } from "../../lib/services/period-medication";
import { listScheduledNotifications } from "../../lib/services/reminder";
import { PERIOD_MEDICATION_REMINDER_SOURCE } from "../../lib/reminder-source-registry";
import { HealthView, type HealthViewName } from "./health-view";
import { getDailySleepSummary, getMeasuredSleepHistory } from "../../lib/services/sleep";
import { buildDailySleepSummary } from "../../lib/sleep";
import { calculateDailyNutrition } from "../../lib/nutrition";
import { parseTrainingLibrarySection } from "@/lib/training-library-navigation";
import { healthPeriodHistoryFrom } from "../../lib/health-period-range";
import { trainingRecoveryMode } from "../../lib/training-period";

export const metadata: Metadata = {
  title: "Health",
};

export const dynamic = "force-dynamic";

export default async function HealthPage({ searchParams }: { searchParams: Promise<{ training?: string; weight?: string; view?: string; section?: string | string[] }> }) {
  const today = dateInEvaOrbit();
  const params = await searchParams;
  const requestedTraining = Number(params.training);
  const trainingId = Number.isSafeInteger(requestedTraining) && requestedTraining > 0 ? requestedTraining : null;
  const requestedWeight = Number(params.weight);
  const weightId = Number.isSafeInteger(requestedWeight) && requestedWeight > 0 ? requestedWeight : null;
  if (!weightId && !trainingId && params.view === "records") redirect("/health/records");
  const views: HealthViewName[] = ["overview", "sleep", "weight", "training", "training-library", "energy", "cycle"];
  // Preserve direct Timeline editor links.
  const view: HealthViewName = weightId ? "weight" : trainingId ? "training" : views.includes(params.view as HealthViewName) ? params.view as HealthViewName : "overview";
  const overview = view === "overview";
  const libraryHistory = view === "training-library" ? listTrainingLogs({ limit:100 }) : undefined;
  const cycleFrom = view === "cycle" ? healthPeriodHistoryFrom(today) : undefined;
  const cycleFromInstant = cycleFrom ? dateRange(cycleFrom).from : undefined;
  // Unused props retain empty values; quick editors load their own inputs when opened.
  const [initialSleep, records, dailyEnergy, energyHistory, training, recentTraining, trainingSuggestions, focusedTraining, weights, weightSettings, focusedWeight, periods, menstrualFlows, medicationPresets, medicationDoses, scheduledNotifications, activePeriods, trainingPlan, trainingPeriods, sleepHistory] = await Promise.all([
    overview || view === "sleep" ? getDailySleepSummary(today) : buildDailySleepSummary(today, [], null),
    overview ? listHealthRecords({ status: "active", limit: 100 }) : [],
    overview || view === "energy" ? getDailyNutritionSummary(today) : calculateDailyNutrition(today, [], [], { restingEnergyKcal: null, activeEnergyKcal: null, notes: "" }),
    view === "energy" ? listDailyNutritionHistory(7) : [],
    overview || view === "training" ? listTrainingLogs({ date: today, limit: 100 }) : [],
    view === "training" ? listTrainingLogs({ from: dateRange(shiftDate(today, -6)).from, to: dateRange(shiftDate(today, 1)).from, limit: 100 }) : libraryHistory ?? [],
    (view === "training" || view === "training-library") ? getTrainingInputSuggestions(libraryHistory) : { teachers: [], courses: [], presets: [] },
    view === "training" && trainingId ? getTrainingDetailsRecord(trainingId) : null,
    overview || view === "weight" ? listWeightRecords({ limit: overview ? 7 : 1000 }) : [],
    view === "weight" ? getWeightSettings() : { targetWeightKg: null, reminderEnabled: false, reminderTime: "08:00", updatedAt: "" },
    view === "weight" && weightId ? getWeightRecord(weightId) : null,
    overview || view === "cycle" ? listMenstrualPeriods({limit:30, ...(cycleFrom ? { from: cycleFrom } : {})}) : [],
    view === "cycle" ? listMenstrualFlowRecords({limit:30, from: cycleFromInstant}) : [],
    view === "cycle" ? listMedicationPresets({limit:100}) : [],
    view === "cycle" ? listMedicationDoseEvents({limit:30, from: cycleFromInstant}) : [],
    overview || view === "cycle" ? listScheduledNotifications() : [],
    view === "cycle" ? listMenstrualPeriods({activeOnly:true,limit:1}) : [],
    view === "training" ? getTrainingPlan() : null,
    view === "training" && !trainingId ? listMenstrualPeriods({ to: shiftDate(today,1), limit: 1 }).catch(() => []) : [],
    overview || view === "sleep" ? getMeasuredSleepHistory(today) : [],
  ]);
  const oldActive = activePeriods.find(item => cycleFrom && item.startedOn < cycleFrom);
  const [activeFlows, activeDoses] = oldActive ? await Promise.all([listMenstrualFlowRecords({periodId:oldActive.id,limit:30}), listMedicationDoseEvents({periodId:oldActive.id,limit:30})]) : [[], []];
  const cyclePeriods = [...new Map([...periods, ...activePeriods].map(item => [item.id, item])).values()].sort((a,b) => b.startedOn.localeCompare(a.startedOn));
  const cycleFlows = [...new Map([...menstrualFlows, ...activeFlows].map(item => [item.id, item])).values()].sort((a,b) => b.occurredAt.localeCompare(a.occurredAt));
  const cycleDoses = [...new Map([...medicationDoses, ...activeDoses].map(item => [item.id, item])).values()].sort((a,b) => b.takenAt.localeCompare(a.takenAt));

  return <HealthView key={view === "training" && trainingId ? view+":"+trainingId : view} view={view} librarySection={view === "training-library" ? parseTrainingLibrarySection(params.section) : undefined} initialSleepHistory={sleepHistory} initialSleep={initialSleep} initial={buildHealthDashboard(records)} initialEnergy={dailyEnergy} initialEnergyHistory={energyHistory} initialTrainingPlan={trainingPlan} initialTrainingRecovery={trainingRecoveryMode(trainingPeriods, today)} initialTraining={training} initialRecentTraining={recentTraining} initialTrainingSuggestions={trainingSuggestions} initialFocusedTraining={focusedTraining ?? undefined} initialWeights={weights} initialWeightSettings={weightSettings} initialFocusedWeight={focusedWeight ?? undefined} initialPeriods={cyclePeriods} initialMenstrualFlows={cycleFlows} initialMedicationPresets={medicationPresets} initialMedicationDoses={cycleDoses} initialMedicationReminders={scheduledNotifications.filter(item=>item.sourceType===PERIOD_MEDICATION_REMINDER_SOURCE)} today={today} />;
}
