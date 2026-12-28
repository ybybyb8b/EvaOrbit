import {dateInEvaOrbit} from "./time.ts";
import type {CatRoutine, CatTimelineEntry, CatMeasurement} from "./types.ts";

// Only exact activity names qualify. The note and a routine's completion counters
// are never evidence of an event. Internal and external treatments stay separate.
const deworming = ["驱虫", "Deworming"] as const;
const names = [
  ["剪指甲", "Nail trim", "修剪指甲", "剪趾甲", "Nail trimming"],
  deworming,
  ["体内驱虫", "Internal deworming", "内驱"],
  ["体外驱虫", "External deworming", "外驱"],
  ["内外驱虫", "Internal and external deworming", "内外同驱"],
  ["换猫砂", "Litter change", "换砂", "更换猫砂", "Change litter"],
  ["口腔护理", "Oral care", "刷牙", "Teeth brushing", "Brush teeth"],
  ["洗澡", "Bath", "Bathing"],
  ["更换滤芯", "Filter change", "更换饮水机滤芯"],
  ["深度清洁", "Deep clean"],
] as const;
type Activity = typeof names[number];
const lookup = new Map<string,Activity>();
for (const activity of names) for (const title of activity) lookup.set(title.toLowerCase(),activity);
function activityFor(title: string) {
  return typeof title==="string" ? lookup.get(title.trim().toLowerCase()) : undefined;
}

export function catRecordDate(value: string) {
  if (typeof value !== "string" || !/^\d{4}-\d\d-\d\d(?:T|$)/.test(value)) return null;
  const day = value.slice(0,10), calendar = new Date(day);
  if (!Number.isFinite(calendar.getTime()) || calendar.toISOString().slice(0,10)!==day) return null;
  if (value===day) return day;
  const instant = new Date(value);
  return Number.isFinite(instant.getTime()) ? dateInEvaOrbit(instant) : null;
}

type Status = { activity:Activity; last:string|null; next:string|null };
export function careStatus(timeline:CatTimelineEntry[], routines:CatRoutine[], petId:number|null, today:string) {
  const rows = new Map<Activity,Status>();
  function row(activity:Activity) {
    const current = rows.get(activity) ?? {activity,last:null,next:null};
    rows.set(activity,current);
    return current;
  }
  for (const event of timeline) {
    if (event.kind!=="event" || event.petId!==petId || event.metadata?.action==="skipped") continue;
    if (petId===null ? event.eventType!=="cleaning" : !["care","grooming","deworming"].includes(event.eventType)) continue;
    let activity = activityFor(event.title);
    if (event.eventType==="deworming" && !activity?.[0].includes("驱虫")) activity=deworming;
    const day = catRecordDate(event.occurredAt);
    if (!activity || !day || day>today) continue;
    const status = row(activity);
    if (!status.last || status.last<day) status.last=day;
  }
  for (const routine of routines) {
    if (routine.enabled!==true || routine.petId!==petId || routine.scope!==(petId===null?"household":"cat")) continue;
    const activity=activityFor(routine.title);
    const day=catRecordDate(routine.nextDueDate || routine.nextDueAt);
    if (!activity || !day) continue;
    const status=row(activity);
    if (!status.next || status.next>day) status.next=day;
  }
  return [...rows.values()].sort((a,b)=>(a.next??"9999-12-31").localeCompare(b.next??"9999-12-31") ||
    (b.last??"").localeCompare(a.last??"") || a.activity[1].localeCompare(b.activity[1]));
}

// Keep the latest eight observations in each exact unit. No cross-unit conversion.
export function measurementSeries(records:CatMeasurement[], petId:number) {
  const groups=new Map<string,CatMeasurement[]>();
  const sorted=records.filter(item=>item.petId===petId && item.measurementType?.trim() && item.unit?.trim() &&
    Number.isFinite(item.value) && catRecordDate(item.occurredAt))
    .sort((a,b)=>Date.parse(b.occurredAt)-Date.parse(a.occurredAt) || b.id-a.id);
  for (const item of sorted) {
    const key=JSON.stringify([item.measurementType.trim().toLowerCase(),item.unit.trim()]);
    const series=groups.get(key)??[];
    if (series.length<8) series.push(item);
    groups.set(key,series);
  }
  return [...groups.values()].map(series=>series.reverse());
}
