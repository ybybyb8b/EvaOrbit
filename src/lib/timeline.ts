import { courtesyText } from "./relation-courtesies.ts";
import { trainingSessionsForSummary, workoutActivityLabel, workoutStatus } from "./training-workout.ts";
import { trainingSessionTitle } from "./training-session.ts";
import { drinkRecordName } from "./drink-display.ts";
import type { DrinkLog, FoodLog, HealthRecord, MedicationDoseEvent, MenstrualFlowRecord, MenstrualPeriod, RelationEvent, RelationPerson, Subscription, SubscriptionPayment, TimelineDaySummary, TimelineEvent, TrainingLog, Tracker, TrackerEntry, WeightRecord } from "./types";
import { dateInEvaOrbit } from "./time.ts";
import { AUTO_RENEWAL_PAYMENT_NOTE } from "./subscriptions.ts";
import { formatWeightKg } from "./weight.ts";

export function buildTimelineEvents(foods: FoodLog[], drinks: DrinkLog[], trackerEntries: TrackerEntry[] = [], trackers: Tracker[] = [], healthRecords: HealthRecord[] = [], weightRecords: WeightRecord[] = [], menstrualFlows:MenstrualFlowRecord[]=[], medicationDoses:MedicationDoseEvent[]=[]): TimelineEvent[] {
  const foodEvents: TimelineEvent[] = foods.map((item) => ({
    id: `food:${item.id}`,
    eventType: "food.logged",
    sourceType: "food",
    sourceId: item.id,
    title: item.title,
    detail: item.description || "饮食记录",
    occurredAt: item.occurredAt,
    hasExplicitTime: item.occurredHasExplicitTime ?? true,
    endAt: item.calendarMeal?.endAt ?? null,
    href: `/food?date=${dateInEvaOrbit(new Date(item.occurredAt))}&mealType=${item.mealType}`,
    relatedPeople: [],
    relatedPets: [],
    metadata: { mealType: item.mealType, scene: item.scene, rating: item.rating, estimatedKcal: item.estimatedKcal, confidence: item.confidence, ...(item.calendarMeal ? { calendarMeal: item.calendarMeal, originalOccurredAt: item.originalOccurredAt, originalHasExplicitTime: item.originalHasExplicitTime } : {}) },
  }));
  const drinkEvents: TimelineEvent[] = drinks.map((item) => ({
    id: `drink:${item.id}`,
    eventType: "drink.logged",
    sourceType: "drink",
    sourceId: item.id,
    title: drinkRecordName(item),
    detail: [item.foodPlaceName, item.consumedVolumeMl != null ? `${item.consumedVolumeMl.toFixed(2)} ml` : ""].filter(Boolean).join(" · ") || "饮品记录",
    occurredAt: item.occurredAt,
    hasExplicitTime: item.occurredHasExplicitTime,
    endAt: null,
    href: "/drinks/history",
    relatedPeople: [],
    relatedPets: [],
    metadata: { foodPlaceId:item.foodPlaceId,foodPlaceName:item.foodPlaceName,foodPlaceCity:item.foodPlaceCity,foodPlaceLocation:item.foodPlaceLocation,foodPlaceBranch:item.foodPlaceBranch,drinkType: item.drinkType, consumedVolumeMl: item.consumedVolumeMl, sugarLevel: item.sugarLevel, temperature: item.temperature, rating: item.rating, estimatedKcal: item.estimatedKcal, confidence: item.confidence },
  }));
  const trackerMap = new Map(trackers.map((tracker) => [tracker.id, tracker]));
  const trackerEvents: TimelineEvent[] = trackerEntries.map((entry) => {
    const tracker = trackerMap.get(entry.trackerId);
    return {
      id: `tracker:${entry.id}`, eventType: "tracker.logged", sourceType: "tracker", sourceId: entry.id,
      title: tracker ? tracker.name : "Tracker record", detail: entry.note || "Recorded a moment",
      occurredAt: entry.occurredAt, hasExplicitTime: true, endAt: entry.endAt, href: `/trackers/${entry.trackerId}`,
      relatedPeople: [], relatedPets: [], metadata: { trackerId: entry.trackerId, values: entry.values },
    };
  });
  const healthEvents: TimelineEvent[] = healthRecords.map((item) => ({
    id: `health:${item.id}`, eventType: `health.${item.type}`, sourceType: "health", sourceId: item.id,
    title: item.title, detail: item.summary || item.type.replaceAll("_", " "),
    occurredAt: item.occurredAt, hasExplicitTime: item.occurredHasExplicitTime, endAt: item.endedAt, href: `/health/records/${item.id}`,
    relatedPeople: [], relatedPets: [], metadata: { type: item.type, status: item.status, details: item.details },
  }));
  const weightEvents: TimelineEvent[] = weightRecords.map((item) => ({
    id:`weight:${item.id}`,eventType:"health.weight",sourceType:"health",sourceId:item.id,title:"Weight",detail:`${formatWeightKg(item.weightKg)} kg · ${item.healthKitSourceName || item.healthKitSourceBundle || (item.source === "apple_health" ? "Apple Health" : "EvaOrbit")}`,
    occurredAt:item.occurredAt,hasExplicitTime:item.occurredHasExplicitTime,endAt:null,href:"/health#weight-title",relatedPeople:[],relatedPets:[],metadata:{weightKg:item.weightKg,source:item.source},
  }));
  const flowLabels={none:"No flow",unspecified:"Unspecified flow",light:"Light flow",medium:"Medium flow",heavy:"Heavy flow"};
  const menstrualEvents:TimelineEvent[]=menstrualFlows.map(item=>({id:`menstrual-flow:${item.id}`,eventType:"health.menstrual_flow",sourceType:"health",sourceId:item.id,title:item.isCycleStart?"Period started":"Menstrual flow",detail:item.notes||flowLabels[item.flow],occurredAt:item.occurredAt,hasExplicitTime:item.occurredHasExplicitTime,endAt:null,href:"/health#period-medication-title",relatedPeople:[],relatedPets:[],metadata:{flow:item.flow,periodId:item.periodId,isCycleStart:item.isCycleStart}}));
  const doseEvents:TimelineEvent[]=medicationDoses.map(item=>({id:`medication-dose:${item.id}`,eventType:"health.medication_dose",sourceType:"health",sourceId:item.id,title:item.medicationNameSnapshot,detail:item.doseText||item.notes||"Medication dose recorded",occurredAt:item.takenAt,hasExplicitTime:true,endAt:null,href:"/health#period-medication-title",relatedPeople:[],relatedPets:[],metadata:{medicationPresetId:item.medicationPresetId,periodId:item.periodId,doseText:item.doseText}}));
  return [...foodEvents, ...drinkEvents, ...trackerEvents, ...healthEvents, ...weightEvents,...menstrualEvents,...doseEvents].sort(compareTimelineEvents);
}

export function buildTrainingTimelineEvents(logs: TrainingLog[]): TimelineEvent[] {
  const events: TimelineEvent[] = trainingSessionsForSummary(logs.filter(item => !item.workoutDeleted)).map((item) => ({
    id: `training:${item.id}`,
    eventType: "training.logged",
    sourceType: "training" as const,
    sourceId: item.id,
    title: item.course || trainingSessionTitle(item.sessionDetails) || workoutActivityLabel(item, true) || "Training",
    detail: [workoutStatus(item, true), item.bodyParts.join(" · "), item.teacher, item.trainingContent, item.durationMinutes ? `${item.durationMinutes} min` : ""].filter(Boolean).join(" · "),
    occurredAt: item.occurredAt,
    hasExplicitTime: item.occurredHasExplicitTime,
    endAt: item.workout?.endAt ?? null,
    href: `/health?training=${item.id}`,
    relatedPeople: [],
    relatedPets: [],
    metadata: {
      trainingType: item.trainingType,
      bodyParts: item.bodyParts,
      teacher: item.teacher,
      course: item.course,
      durationMinutes: item.durationMinutes,
    },
  }));
  return events.sort(compareTimelineEvents);
}

export function groupMealTimelineEvents(events: TimelineEvent[]) {
  const mealGroups = new Map<string, TimelineEvent[]>();
  const otherEvents: TimelineEvent[] = [];
  for (const event of events) {
    const mealType = event.sourceType === "food" && typeof event.metadata.mealType === "string" ? event.metadata.mealType : null;
    if (!mealType) { otherEvents.push(event); continue; }
    const calendarMeal = event.metadata.calendarMeal as FoodLog["calendarMeal"];
    const key = calendarMeal ? `${mealType}:calendar:${calendarMeal.id}` : mealType;
    const group = mealGroups.get(key) ?? [];
    group.push(event);
    mealGroups.set(key, group);
  }
  const meals = [...mealGroups.entries()].map(([groupKey, items]) => {
    const ordered = [...items].sort(compareTimelineEvents);
    const first = ordered[0];
    const mealType = String(first.metadata.mealType);
    return {
      ...first,
      id: `food-meal:${groupKey}:${dateInEvaOrbit(new Date(first.occurredAt))}`,
      eventType: "food.meal",
      detail: ordered.map((item) => item.title).join(" · "),
      metadata: { ...first.metadata, mealType,
        totalEstimatedKcal: ordered.every(item => Number.isFinite(item.metadata.estimatedKcal))
          ? ordered.reduce((sum, item) => sum + Number(item.metadata.estimatedKcal), 0) : null,
        foodItems: ordered.map((item) => ({ title: item.title, detail: item.detail })), count: ordered.length },
    } satisfies TimelineEvent;
  });
  return [...otherEvents, ...meals].sort(compareTimelineEvents);
}

export function summarizeTimelineDays(events: TimelineEvent[]) {
  const days: Record<string, TimelineDaySummary> = {};
  for (const event of events) {
    const day = timelineEventDate(event);
    const current = days[day] ?? { count: 0, highlighted: false };
    days[day] = {
      count: current.count + 1,
      highlighted: current.highlighted || event.association?.type === "calendar_training" || event.sourceType === "training" || (event.sourceType === "health" && event.eventType !== "health.weight" && event.eventType !== "health.menstrual_flow"),
    };
  }
  return days;
}

export function periodDayForDate(periods: MenstrualPeriod[], date: string, today = dateInEvaOrbit()) {
  const period = periods.find((item) => item.startedOn <= date && date <= (item.endedOn ?? today));
  if (!period) return null;
  const day = Math.floor((Date.parse(`${date}T12:00:00Z`) - Date.parse(`${period.startedOn}T12:00:00Z`)) / 86_400_000) + 1;
  return { period, day };
}

export function periodRangesForCalendar(periods: MenstrualPeriod[], flows: MenstrualFlowRecord[], today = dateInEvaOrbit()): Array<MenstrualPeriod & { endedOn: string }> {
  const periodStarts = new Map(periods.map((period) => [period.id, period.startedOn]));
  const confirmedEnds = new Map<number, string>();
  for (const flow of flows) {
    if (flow.deletedAt || flow.periodId === null || flow.flow === "none") continue;
    const startedAt = new Date(flow.occurredAt);
    const endedAt = new Date(flow.endedAt);
    const endedOn = dateInEvaOrbit(endedAt > startedAt ? new Date(endedAt.getTime() - 1) : endedAt);
    const confirmedOn = endedOn > today ? today : endedOn;
    if (confirmedOn >= (periodStarts.get(flow.periodId) ?? confirmedOn) && confirmedOn > (confirmedEnds.get(flow.periodId) ?? "")) confirmedEnds.set(flow.periodId, confirmedOn);
  }
  return periods.map((period) => ({ ...period, endedOn: period.endedOn ?? confirmedEnds.get(period.id) ?? period.startedOn }));
}

export function timelineEventDate(event: Pick<TimelineEvent, "occurredAt"> & Partial<Pick<TimelineEvent, "sourceType" | "metadata">>) {
  return (event.sourceType === "calendar"||event.sourceType==="journal") && typeof event.metadata?.timelineDate === "string" ? event.metadata.timelineDate : dateInEvaOrbit(new Date(event.occurredAt));
}
export function compareTimelineEvents(left:Pick<TimelineEvent,"occurredAt"|"hasExplicitTime"|"id"> & Partial<Pick<TimelineEvent,"sourceType"|"metadata">>,right:Pick<TimelineEvent,"occurredAt"|"hasExplicitTime"|"id"> & Partial<Pick<TimelineEvent,"sourceType"|"metadata">>){const leftDay=timelineEventDate(left),rightDay=timelineEventDate(right);if(leftDay!==rightDay)return rightDay.localeCompare(leftDay);if(left.hasExplicitTime!==right.hasExplicitTime)return left.hasExplicitTime?-1:1;if(left.hasExplicitTime&&left.occurredAt!==right.occurredAt)return right.occurredAt.localeCompare(left.occurredAt);return right.id.localeCompare(left.id);}
export function buildRelationTimelineEvents(events:RelationEvent[],relationPeople:Pick<RelationPerson,"id"|"name"|"nickname">[]=[]):TimelineEvent[]{
  const namesById=new Map(relationPeople.map(person=>[person.id,person.nickname?.trim()||person.name]));
  return events.flatMap(event=>{
    // A gift's purchase belongs to its purchase day; an in-person delivery belongs
    // to the shared meetup. Drafts with neither real date never create a timeline entry.
    const giftDay=event.giftTracked?(event.giftPurchasedOn??(!event.giftMeetingId?event.giftSentOn:null)):null;
    if(event.giftTracked&&!giftDay)return [];
    const people=event.parties.flatMap(party=>party.personId?[party.personId]:[]);
    const personNames=people.flatMap(id=>{const name=namesById.get(id);return name?[name]:[];});
    const selfShareAmountMinor=event.eventType==="expense"?(event.parties.find(party=>party.partyType==="self")?.shareAmountMinor??null):null;
    const displayedAmountMinor=selfShareAmountMinor??event.totalAmountMinor;
    const amount=displayedAmountMinor===null?null:`¥${(displayedAmountMinor/100).toFixed(2)}`;
    const exchange=(english:boolean)=>event.courtesies?.map(row=>courtesyText(row,namesById.get(row.personId)??("#"+row.personId),english)).join(" · ");
    const detail=[personNames.join("、"),exchange(false),amount?(selfShareAmountMinor===null?amount:`AA ${amount}`):null,event.note].filter(Boolean).join(" · ")||event.eventType;
    return{id:`relation:${event.id}`,eventType:`relation.${event.eventType}`,sourceType:"person" as const,sourceId:event.id,title:event.title,detail,occurredAt:giftDay?`${giftDay}T12:00:00.000+08:00`:event.occurredAt,hasExplicitTime:giftDay?false:event.occurredHasExplicitTime,endAt:null,href:people[0]?`/relations/${people[0]}`:"/relations",relatedPeople:people,relatedPets:[],metadata:{...(event.courtesies?.length?{exchangeZh:exchange(false),exchangeEn:exchange(true)}:{}),relationEventType:event.eventType,currency:event.currency,totalAmountMinor:event.totalAmountMinor,selfShareAmountMinor,personNames,note:event.note,partyCount:event.parties.length}};
  }).sort(compareTimelineEvents);
}
export function buildSubscriptionTimelineEvents(payments:SubscriptionPayment[],subscriptions:Subscription[]):TimelineEvent[]{const names=new Map(subscriptions.map(item=>[item.id,item.name]));return payments.map(payment=>({id:`subscription:${payment.id}`,eventType:"subscription.paid",sourceType:"subscription" as const,sourceId:payment.id,title:names.get(payment.subscriptionId)??"Subscription",detail:`${payment.currency} ${(payment.amountMinor/100).toFixed(2)}${payment.note?` · ${payment.note===AUTO_RENEWAL_PAYMENT_NOTE?"自动记账":payment.note}`:""}`,occurredAt:`${payment.paidOn}T12:00:00.000Z`,hasExplicitTime:false,endAt:null,href:`/subscriptions/${payment.subscriptionId}`,relatedPeople:[],relatedPets:[],metadata:{subscriptionId:payment.subscriptionId,amountMinor:payment.amountMinor,currency:payment.currency,scheduledFor:payment.scheduledFor}})).sort(compareTimelineEvents);}
