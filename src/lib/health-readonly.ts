import type {MeasuredSleepNight,DailySleepSummary} from "./sleep";
import type {DailyNutritionSummary,HealthRecord,MedicationDoseEvent,MedicationPreset,MenstrualFlowRecord,MenstrualPeriod,ScheduledNotification,TrainingInputSuggestions,TrainingLog,TrainingPlan,WeightRecord,WeightSettings} from "./types";
import {dateInEvaOrbit,dateRange,shiftDate} from "./time.ts";
import {parseTrainingPlanWrite} from "./training-plan.ts";
import { parseHealthKitReadChanges } from "./healthkit-read.ts";
import {parseTrainingSessionDetails,parseTrainingExercises} from "./validation.ts";
import {parseTrainingLibraryItem,type TrainingLibraryItem} from "./training-library.ts";
import {trainingRecordsWithoutSources,trainingWorkoutSession} from "./training-workout.ts";
import {linkKey,relatedItems,validEpisode} from "./symptom-episode.ts";

export type HealthReadonlySnapshot={format:"eo-health-readonly-v1";accountId:string;capturedAt:string;today:string;sleep:DailySleepSummary;sleepHistory?:MeasuredSleepNight[];records:HealthRecord[];olderActive?:HealthRecord[];energy:DailyNutritionSummary;energyHistory:DailyNutritionSummary[];training:TrainingLog[];recentTraining:TrainingLog[];pendingTraining?:TrainingLog[];trainingLibrary?:TrainingLibraryItem[];suggestions:TrainingInputSuggestions;plan:TrainingPlan|null;weights:WeightRecord[];weightSettings:WeightSettings;periods:MenstrualPeriod[];flows:MenstrualFlowRecord[];presets:MedicationPreset[];doses:MedicationDoseEvent[];reminders:ScheduledNotification[]};
const day=(v:unknown):v is string=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const stamp=(v:unknown)=>typeof v==="string"&&Number.isFinite(Date.parse(v));
const id=(v:unknown)=>Number.isSafeInteger(v)&&Number(v)>0;
const number=(v:unknown)=>typeof v==="number"&&Number.isFinite(v);
const nullableNumber=(v:unknown)=>v===null||number(v);
const text=(v:unknown)=>typeof v==="string";
const bool=(v:unknown)=>typeof v==="boolean";
const fail=():never=>{throw new Error("Invalid or incomplete Health snapshot; previous cache preserved");};
export function validateHealthSnapshot(value:HealthReadonlySnapshot,accountId:string){
  if(!value||value.format!=="eo-health-readonly-v1"||value.accountId!==accountId||!stamp(value.capturedAt)||!day(value.today))fail();
  const groups=[value.records,value.training,value.recentTraining,value.pendingTraining??[],value.weights,value.periods,value.flows,value.presets,value.doses,value.reminders,value.olderActive??[]];
  const limits=[100,100,100,100,1000,31,60,100,60,1000,100];
  groups.forEach((rows,index)=>{if(!Array.isArray(rows)||rows.length>limits[index])fail();const ids=new Set<number>();for(const row of rows){if(!row||!id(row.id)||ids.has(row.id))fail();ids.add(row.id);}});
  for(const row of [...value.records,...value.olderActive??[]])if(row.episode!==undefined&&(row.type!=="symptom"||!validEpisode(row.episode)))fail();
  if(value.trainingLibrary!==undefined){
    const items=value.trainingLibrary;
    if(!Array.isArray(items)||new Set(items.map(item=>item?.id)).size!==items.length)fail();
    for(const item of items){if(!item||!id(item.id))fail();parseTrainingLibraryItem(item);}
  }
  for(const row of [...value.records,...value.olderActive??[]])if(!stamp(row.occurredAt)||!bool(row.occurredHasExplicitTime)||!bool(row.startedHasExplicitTime)||!bool(row.endedHasExplicitTime)||!["symptom","medication","visit","test","condition","treatment","measurement","note"].includes(row.type)||!["active","resolved"].includes(row.status)||!text(row.title)||!text(row.summary)||!row.details||typeof row.details!=="object"||Array.isArray(row.details)||(row.startedAt!==null&&!stamp(row.startedAt))||(row.endedAt!==null&&!stamp(row.endedAt)))fail();
  for(const row of [...value.training,...value.recentTraining,...value.pendingTraining??[]])if(!stamp(row.occurredAt)||!bool(row.occurredHasExplicitTime)||!["cardio","strength","mixed"].includes(row.trainingType)||!Array.isArray(row.bodyParts)||row.bodyParts.some(part=>!["胸","背","腿","肩","手臂","核心","全身","其他"].includes(part))||!text(row.teacher)||!text(row.course)||!text(row.notes)||!nullableNumber(row.durationMinutes))fail();
  for(const row of [...value.training,...value.recentTraining,...value.pendingTraining??[]]) {
    if(row.planCompleted!==undefined&&!bool(row.planCompleted))fail();
    if(row.trainingContent!==undefined&&(!text(row.trainingContent)||row.trainingContent.length>5000))fail();
    if(row.workout){const parsed=parseHealthKitReadChanges([row.workout]);if(parsed[0].metric!=="workout"||parsed[0].operation!=="upsert"||!bool(row.workoutDeleted)||(row.detailsCompletedAt!==null&&!stamp(row.detailsCompletedAt)))fail();}
  }
  for(const row of value.weights)if(!stamp(row.occurredAt)||!bool(row.occurredHasExplicitTime)||!number(row.weightKg)||row.weightKg<=0||!["manual","apple_health"].includes(row.source))fail();
  for(const row of value.periods)if(!day(row.startedOn)||(row.endedOn!==null&&(!day(row.endedOn)||row.endedOn<row.startedOn))||!text(row.notes))fail();
  for(const row of value.flows)if(!stamp(row.occurredAt)||!bool(row.occurredHasExplicitTime)||!bool(row.isCycleStart)||!["none","unspecified","light","medium","heavy"].includes(row.flow)||!["manual","apple_health"].includes(row.source)||!text(row.notes))fail();
  for(const row of value.doses)if(!stamp(row.takenAt)||!id(row.medicationPresetId)||!text(row.medicationNameSnapshot)||!text(row.doseText)||!text(row.notes))fail();
  for(const row of value.presets)if(!text(row.name)||!text(row.defaultDoseText)||!number(row.minReminderIntervalMinutes)||!bool(row.reminderEnabled)||!bool(row.periodLinkEnabled)||!text(row.notes))fail();
  for(const row of value.reminders)if(!stamp(row.scheduledAt)||!text(row.title)||!text(row.sourceType))fail();
  const settings=value.weightSettings;
  if(!settings||!nullableNumber(settings.targetWeightKg)||!bool(settings.reminderEnabled)||!/^\d{2}:\d{2}$/.test(settings.reminderTime))fail();
  const suggestions=value.suggestions;
  if(suggestions?.exclusions!==undefined&&(!Array.isArray(suggestions.exclusions)||suggestions.exclusions.some(item=>!item||!["teacher","course","exercise"].includes(item.kind)||!text(item.value)||!item.value.trim()||item.value.length>160)))fail();
  for(const row of [...value.training,...value.recentTraining,...value.pendingTraining??[]])if(row.sessionDetails!==undefined)parseTrainingSessionDetails(row.sessionDetails);
  if(suggestions?.exercises!==undefined&&(!Array.isArray(suggestions.exercises)||suggestions.exercises.some(name=>!text(name))))fail();
  for(const presets of [suggestions?.exercisePresets,suggestions?.previousExercises])if(presets!==undefined){if(!Array.isArray(presets))fail();parseTrainingExercises(presets.map((preset,index)=>({...preset,id:String(index)})));}
  if(!suggestions||!Array.isArray(suggestions.teachers)||!Array.isArray(suggestions.courses)||!Array.isArray(suggestions.presets)||[...suggestions.teachers,...suggestions.courses].some(v=>!text(v)))fail();
  for(const row of suggestions.presets)if(!text(row.teacher)||!text(row.course)||!Array.isArray(row.bodyParts)||!["cardio","strength","mixed"].includes(row.trainingType)||!nullableNumber(row.durationMinutes))fail();
  if(value.plan!==null){parseTrainingPlanWrite({...value.plan,expectedVersion:value.plan.version});if(!Number.isSafeInteger(value.plan.version)||value.plan.version<1)fail();}
  if(value.sleepHistory!==undefined) {
    if(!Array.isArray(value.sleepHistory)||value.sleepHistory.length>7)fail();
    const dates=new Set<string>();
    for(const row of value.sleepHistory){
      if(!row||!day(row.date)||row.date>value.today||dates.has(row.date)||!nullableNumber(row.durationMinutes)||(row.durationMinutes!==null&&row.durationMinutes<0))fail();
      if(row.episodes!==undefined){
        if(!Array.isArray(row.episodes)||row.episodes.length===0||row.durationMinutes===null)fail();
        for(const episode of row.episodes){
          if(!episode||!stamp(episode.startAt)||!stamp(episode.endAt)||Date.parse(episode.endAt)<=Date.parse(episode.startAt)||!number(episode.durationMinutes)||episode.durationMinutes<=0||!text(episode.timeZone)||!text(episode.sourceName)||!text(episode.sourceBundle)||!["metadata","device"].includes(episode.timeZoneSource))fail();
          try{new Intl.DateTimeFormat("en",{timeZone:episode.timeZone});}catch{fail();}
        }
        if(row.episodes[0].durationMinutes!==row.durationMinutes)fail();
      }
      dates.add(row.date);
    }
  }
  const sleep=value.sleep;
  if(!sleep||sleep.date!==value.today||!Array.isArray(sleep.secondary)||!number(sleep.napMinutes)||!nullableNumber(sleep.efficiency)||!nullableNumber(sleep.windowMinusActualMinutes)||!bool(sleep.comparable)||!["apple_health","timeline_estimate","none"].includes(sleep.source))fail();
  for(const row of [sleep.actual,sleep.window,...sleep.secondary.map(row=>row.actual)].filter(row=>row!==null))if(!stamp(row.startAt)||!stamp(row.endAt)||!number(row.durationMinutes))fail();
  for(const actual of [sleep.actual,...sleep.secondary.map(row=>row.actual)].filter(row=>row!==null)){try{new Intl.DateTimeFormat("en",{timeZone:actual.timeZone});}catch{fail();}if(!text(actual.sourceName)||!text(actual.sourceBundle))fail();}
  if(!Array.isArray(value.energyHistory)||value.energyHistory.length>7||value.energy?.date!==value.today)fail();
  for(const energy of [value.energy,...value.energyHistory]){
    if(!day(energy.date)||!text(energy.notes))fail();
    for(const key of ["estimatedIntakeKcal","totalExpenditureKcal","energyBalance","restingEnergyKcal","activeEnergyKcal"] as const)if(!nullableNumber(energy[key]))fail();
  }
  if(new TextEncoder().encode(JSON.stringify(value)).length>8*1024*1024)throw new Error("Health snapshot exceeds 8 MiB; previous cache preserved");
  return value;
}

export function readHealthSnapshot(value:HealthReadonlySnapshot,path:string,init?:RequestInit){
  if(init?.method&&init.method!=="GET")throw new Error("Health read-only adapter refused a write");
  if(!/^\/api\/(health\/|nutrition\/daily(?:\?|$)|preferences\/weight$|notifications$)/.test(path)||path.includes("#")||path.includes("\\"))throw new Error("Health read-only path refused");
  const url=new URL(path,"https://offline.invalid"),p=url.pathname,q=url.searchParams;
  const size=q.has("limit")?Number(q.get("limit")):1000;
  if(!Number.isSafeInteger(size)||size<1||size>1000)throw new Error("Health read-only limit refused");
  const limit=<T>(rows:T[])=>rows.slice(0,size);
  const bound=(key:string)=>{const value=q.get(key);if(value===null)return null;if(day(value))return Date.parse(dateRange(value).from);if(!stamp(value))throw new Error("Health read-only date refused");return Date.parse(value);};
  const from=bound("from"),to=bound("to");
  const inRange=(when:string)=>(from===null||Date.parse(when)>=from)&&(to===null||Date.parse(when)<to);
  const period=<T extends {periodId:number|null}>(rows:T[],when:(row:T)=>string)=>limit(rows.filter(row=>(!q.has("periodId")||row.periodId===Number(q.get("periodId")))&&inRange(when(row))));
  let data:unknown;
  if(p==="/api/health/records")data=limit(value.records.filter(row=>inRange(row.occurredAt)&&(!q.has("type")||row.type===q.get("type"))&&(!q.has("status")||row.status===q.get("status"))));
  else if(/^\/api\/health\/records\/[1-9][0-9]*$/.test(p)){
    const record=[...value.records,...value.olderActive??[]].find(row=>row.id===Number(p.split("/").at(-1)));
    const keys=new Set(record?.episode?.links.map(linkKey));
    data=record&&q.has("related")?relatedItems(value.records,value.doses).filter(item=>keys.has(linkKey(item))):record;
  }
  else if(p==="/api/health/sleep")data=!q.has("date")||q.get("date")===value.today?value.sleep:undefined;
  else if(p==="/api/nutrition/daily")data=[value.energy,...value.energyHistory].find(row=>row.date===(q.get("date")??value.today));
  else if(p==="/api/health/weight")data=limit(value.weights.filter(row=>inRange(row.occurredAt)));
  else if(p==="/api/preferences/weight")data=value.weightSettings;
  else if(p==="/api/health/training/plan")data=value.plan;
  else if(p==="/api/health/training/library"){
    if(!value.trainingLibrary)throw new Error("Training library has not been downloaded. Connect and refresh Health.");
    data=value.trainingLibrary;
  }
  else if(p==="/api/health/training/suggestions")data=value.suggestions;
  else if(/^\/api\/health\/training\/[1-9][0-9]*$/.test(p)){
    const rows=[...value.training,...value.recentTraining,...value.pendingTraining??[]], id=Number(p.split("/").at(-1));
    const source=rows.find(row=>row.id===id);
    data=q.get("view")==="session"?trainingWorkoutSession(rows,id)??source:source;
  }
  else if(p==="/api/health/training"&&q.get("pendingDetails")==="true")data=limit(trainingRecordsWithoutSources((value.pendingTraining??value.recentTraining).filter(row=>row.workout&&!row.workoutDeleted&&!row.planCompleted&&!row.detailsCompletedAt),[...value.training,...value.recentTraining]));
  else if(p==="/api/health/training"){
    if(q.get("history")==="recent"||q.get("history")==="days") throw new Error("Connect to load the full training history.");
    const date=q.get("date"), first=shiftDate(value.today,-6);
    if(date){
      const rows=date===value.today?value.training:day(date)&&date>=first&&date<value.today&&value.recentTraining.length<100?value.recentTraining.filter(row=>dateInEvaOrbit(new Date(row.occurredAt))===date):null;
      if(rows&&q.get("history")==="day")data=limit(trainingRecordsWithoutSources(rows,[...value.training,...value.recentTraining]));
      else if(rows)data=limit(q.get("unlinkedWorkouts")==="true"?trainingRecordsWithoutSources(rows.filter(row=>row.workout&&!row.workoutDeleted&&!row.planCompleted),[...value.training,...value.recentTraining]):rows);
      else throw new Error("This training date has not been downloaded.");
    }else if(q.has("month")||from!==null&&from<Date.parse(dateRange(first).from)||to!==null&&to>Date.parse(dateRange(value.today).to))throw new Error("This training range has not been downloaded.");
    else data=limit(value.recentTraining.filter(row=>inRange(row.occurredAt)));
  }
  else if(p==="/api/health/periods")data=limit(value.periods.filter(row=>(q.get("activeOnly")!=="true"||!row.endedOn)&&(!q.has("from")||row.startedOn>=q.get("from")!)));
  else if(p==="/api/health/menstrual-flow")data=period(value.flows,row=>row.occurredAt);
  else if(p==="/api/health/medications")data=value.presets;
  else if(p==="/api/health/medication-doses")data=period(value.doses,row=>row.takenAt);
  else if(p==="/api/notifications")data={upcoming:value.reminders};
  else throw new Error("Health read-only path refused");
  return new Response(JSON.stringify(data===undefined?{error:"Not in downloaded Health snapshot"}:data),{status:data===undefined?404:200,headers:{"Content-Type":"application/json"}});
}
