import {journalFields,journalRow} from "../journal";
import {parseDayAsset} from "../day-r2-ref";
import {storeDayBackground,readDayBackground} from "../day-r2-assets";
import {configuredR2Store} from "../r2-store";
import { trainingLibraryStorageKey, type TrainingLibraryItem } from "../training-library";
import { normalizeNavigationOrder } from "../navigation-order";
import "server-only";
import { readRelationPhotoCrop } from "../relation-photo-crop";
import { colorCalendarRecords, type CalendarColorBinding } from "../calendar-colors";
import { parseEventKitPreferences } from "../eventkit-preferences";
import { importantDateColumns,importantDateFromRow, importantDateToRow } from "../important-dates";
import { chronicleSearchDates } from "../chronicle";
import { finishMemoryPage, prepareMemoryPage, type MemoryPageInput, type MemoryPageItem, type MemoryResource, type MemorySourceMatch } from "../memory-pagination";
import { createSupabaseEvaStore } from "./eva-supabase";
import { insightReportFromRow, insightVersionFromRow } from "../insight-reports";
import { insightRunFromRow, insightAttemptFromRow, insightAttemptSummaryFromRow } from "../insight-runs";
import { libraryEntryFromRow, libraryEntryToRow } from "../software-library";
import { trackerFromRow, trackerFieldFromRow, trackerEntryFromRow } from "../tracker-rows";
import { mergePlaceAddress } from "../place-menu";
import { parseMemorySourceDraft, parseMemorySourcePatch } from "../memory-graph-validation";

import type { SupabaseClient } from "@supabase/supabase-js";
import { encryptAiApiKey, resolveAiApiKey } from "../ai-secret";
import { maskApiKey } from "../ai-provider";
import { normalizeHomeModuleOrder, type HomeModuleId } from "../home-modules";
import { isAllowedAccountEmail, allowedEmail } from "../config";
import { canChangeProjectStatus } from "../mcp/agent-policy";
import { ConflictError, HttpError } from "../errors";
import { readEpisode } from "../symptom-episode";
import { defaultCalendarInterpretation, parseCalendarInterpretation } from "../calendar-interpretation";
import { defaultTimelineAssociation, parseTimelineAssociation } from "../timeline-association";
import { dateInEvaOrbit } from "../time";
import { catUndoEventId } from "../reminder-engine";
import { normalizeAppearanceMode } from "../theme";
import { normalizeUiLanguage } from "../locale";
import { englishFontStorageKey, normalizeChineseFont, normalizeEnglishFont } from "../font-preferences";
import { subscriptionSpendByCurrency } from "../subscriptions";
import { createSupabaseServerClient } from "../supabase/server";
import type { CalendarEvent } from "../types";
import type { CatFoodItem, CatFoodPurchase } from "../types";
import type { NewCalendarEvent } from "./types";
import type { CatFoodItemPatch, CatFoodPurchasePatch, NewCatFoodItem, NewCatFoodPurchase } from "./types";
import type { AiModelConfig, AiProvider, CatEvent, CatMeasurement, CatMedication, CatRoutine, CatSymptom, CatVetVisit, ChatMessage, ChatRole, ChatSession, ChronicleEntry, DrinkLimit, DrinkLog, FoodDish, FoodLibraryItem, FoodLog, FoodPlace, HealthRecord, InboxItem, MealReminderRule, MedicationDoseEvent, MedicationPreset, MediaItem, MediaSeries, MediaViewing, Memo, Memory, MemoryEntity, MemoryFact, MemoryFactCandidate, MemorySource, MenstrualFlowRecord, MenstrualPeriod, NotificationDelivery, PersonMemoryNote, Pet, Project, ProjectItem, PushSubscriptionRecord, RelationEvent, RelationPerson, Reminder, ReminderOccurrence, Subscription, SubscriptionPayment, SubscriptionPriceChange, Task, TaskPriority, TaskReminder, TrackerGoal, TrackerReminder, TrainingLog, WeightRecord, WeightSettings } from "../types";
import type { AiModelConfigInput, AiProviderInput, AiSettingsInput, ChronicleEntryPatch, EvaOrbitRepository, FoodLibrarySearchOptions, HealthRecordListInput, InternalAiProvider, InternalAiSettings, MediaItemPatch, MemoPatch, MemoryFactPatch, NewTask, ProjectItemPatch, ProjectPatch, TaskFilter } from "./types";
import type { DailyJournalEntry } from "../types";
import type { DailyJournalEntryPatch } from "./types";
import type { SleepSample } from "../sleep";

type Row = Record<string, unknown>;
function trainingPlanFromRow(row: Row): import("../types").TrainingPlan {
  return { name: String(row.name), days: row.days as import("../types").TrainingPlanDay[], currentDayId: row.current_day_id === null ? null : String(row.current_day_id), version: Number(row.version), updatedAt: String(row.updated_at) };
}
function failTrainingPlan(error: { message: string } | null) {
  failTrainingWorkoutLinks(error);
  if (error?.message.includes("TRAINING_PLAN_CONFLICT")) throw new ConflictError("训练计划或进度已更新，请刷新后重试；已填写的内容会保留。");
  fail(error, "保存训练计划");
}

function failTrainingWorkoutLinks(error: { message: string } | null) {
  if (error?.message.includes("TRAINING_WORKOUT_ALREADY_COMPLETED")) throw new ConflictError("所选运动已用于完成训练计划，请选择其他运动。");
  if (error?.message.includes("TRAINING_WORKOUT_NOT_AVAILABLE")) throw new ConflictError("所选运动已删除或不可用，请重新选择。");
}

function foodLibrarySearchValue(value: string) { return value.trim().replace(/[\\%_]/g, "\\$&").replace(/[(),]/g, " "); }
function postgrestQuoted(value: string) { return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`; }

function fail(error: { message: string } | null, operation: string) {
  if (error) throw new Error(`${operation}失败：${error.message}`);
}

function failBarkSettings(error: { code?: string; message: string } | null, operation: string) {
  if (error && ["PGRST205", "PGRST204", "42P01", "42703"].includes(error.code ?? "")) {
    throw new HttpError("Bark 服务尚未初始化，请先应用数据库迁移后重试。", 503);
  }
  fail(error, operation);
}

export function taskFromRow(row: Row): Task {
  return {
    id: Number(row.id), title: String(row.title), notes: String(row.notes ?? ""), completed: Boolean(row.completed), completedAt:row.completed_at?String(row.completed_at):null,
    completedOn: row.completed_on ? String(row.completed_on) : row.completed_at ? dateInEvaOrbit(new Date(String(row.completed_at))) : null,
    dueDate: row.due_date ? String(row.due_date) : null, dueTime: row.due_time ? String(row.due_time).slice(0, 5) : null,
    reminderId: row.reminder_id === null || row.reminder_id === undefined ? null : Number(row.reminder_id), priority: row.priority as TaskPriority,
    tags: Array.isArray(row.tags) ? row.tags.map(String) : [], reminders: [], createdAt: String(row.created_at), updatedAt: String(row.updated_at),
  };
}

export function taskReminderFromRow(row: Row): TaskReminder {
  return { id:Number(row.id),taskId:Number(row.task_id),reminderId:row.reminder_id===null?null:Number(row.reminder_id),triggerType:row.trigger_type as TaskReminder["triggerType"],absoluteDate:row.absolute_date?String(row.absolute_date):null,absoluteTime:row.absolute_time?String(row.absolute_time).slice(0,5):null,relativeTo:row.relative_to as TaskReminder["relativeTo"],offsetMinutes:row.offset_minutes===null?null:Number(row.offset_minutes),timezone:String(row.timezone),repeatWhileOverdue:Boolean(row.repeat_while_overdue),deliveryChannel:(row.delivery_channel??"pwa") as TaskReminder["deliveryChannel"],createdAt:String(row.created_at),updatedAt:String(row.updated_at) };
}

function calendarEventFromRow(row:Row):CalendarEvent{return{id:Number(row.id),title:String(row.title),notes:String(row.notes??""),startAt:String(row.start_at),endAt:String(row.end_at),isAllDay:Boolean(row.is_all_day),timezone:row.timezone?String(row.timezone):null,location:String(row.location??""),status:row.status as CalendarEvent["status"],createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}

function subscriptionPaymentFromRow(row:Row):SubscriptionPayment{return{id:Number(row.id),subscriptionId:Number(row.subscription_id),purchaseKey:row.purchase_key?String(row.purchase_key):null,validUntil:row.valid_until?String(row.valid_until):null,purchasedValue:row.purchased_value==null?null:Number(row.purchased_value),purchasedUnit:(row.purchased_unit??null) as SubscriptionPayment["purchasedUnit"],bonusValue:row.bonus_value==null?null:Number(row.bonus_value),bonusUnit:(row.bonus_unit??null) as SubscriptionPayment["bonusUnit"],scheduledFor:String(row.scheduled_for),paidOn:String(row.paid_on),amountMinor:Number(row.amount_minor),currency:String(row.currency),note:String(row.note??""),createdAt:String(row.created_at)};}
function subscriptionPriceChangeFromRow(row:Row):SubscriptionPriceChange{return{id:Number(row.id),subscriptionId:Number(row.subscription_id),effectiveOn:String(row.effective_on),oldAmountMinor:Number(row.old_amount_minor),newAmountMinor:Number(row.new_amount_minor),oldCurrency:String(row.old_currency),newCurrency:String(row.new_currency),createdAt:String(row.created_at)};}
function subscriptionFromRow(row:Row):Subscription{const payments=Array.isArray(row.subscription_payments)?(row.subscription_payments as Row[]).map(subscriptionPaymentFromRow):[],spendByCurrency=subscriptionSpendByCurrency(payments),changes=(Array.isArray(row.subscription_price_changes)?row.subscription_price_changes as Row[]:[]).map(subscriptionPriceChangeFromRow).sort((a,b)=>b.effectiveOn.localeCompare(a.effectiveOn)||b.id-a.id);return{mode:(row.mode??"recurring") as Subscription["mode"],expiresOn:row.expires_on?String(row.expires_on):null,latestPayment:payments.sort((a,b)=>b.paidOn.localeCompare(a.paidOn)||b.id-a.id)[0]??null,id:Number(row.id),name:String(row.name),iconPath:String(row.icon_path??""),currentAmountMinor:Number(row.current_amount_minor),currency:String(row.currency),billingIntervalValue:Number(row.billing_interval_value),billingIntervalUnit:row.billing_interval_unit as Subscription["billingIntervalUnit"],startedOn:String(row.started_on),nextRenewalOn:String(row.next_renewal_on),status:row.status as Subscription["status"],autoRenew:Boolean(row.auto_renew),reminderEnabled:Boolean(row.reminder_enabled),reminderDaysBefore:Number(row.reminder_days_before),reminderTime:row.reminder_time?String(row.reminder_time).slice(0,5):null,reminderId:row.reminder_id===null?null:Number(row.reminder_id),notes:String(row.notes??""),pausedAt:row.paused_at?String(row.paused_at):null,endedAt:row.ended_at?String(row.ended_at):null,totalSpentMinor:spendByCurrency[String(row.currency)]??0,spendByCurrency,paymentCount:payments.length,latestPriceChange:changes[0]??null,createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}

function memoryFromRow(row: Row): Memory {
  return {
    id: Number(row.id), title: String(row.title), content: String(row.content), category: String(row.category),
    createdAt: String(row.created_at), updatedAt: String(row.updated_at),
  };
}

function memoryEntityFromRow(row:Row):MemoryEntity{return{id:String(row.id),canonicalName:String(row.canonical_name),entityType:String(row.entity_type),aliases:rowStrings(row.aliases),description:row.description===null?null:String(row.description),status:row.status as MemoryEntity["status"],mergedIntoEntityId:row.merged_into_entity_id===null?null:String(row.merged_into_entity_id),createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}
function memoryFactFromRow(row:Row):MemoryFact{return{id:String(row.id),subjectEntityId:String(row.subject_entity_id),predicate:String(row.predicate),objectEntityId:row.object_entity_id===null?null:String(row.object_entity_id),objectValue:row.object_value===null?null:row.object_value,perspectiveEntityId:row.perspective_entity_id===null?null:String(row.perspective_entity_id),epistemicType:(row.epistemic_type??"unknown") as MemoryFact["epistemicType"],supersedesFactId:row.supersedes_fact_id===null||row.supersedes_fact_id===undefined?null:String(row.supersedes_fact_id),confidence:Number(row.confidence),importance:Number(row.importance),validFrom:row.valid_from===null?null:String(row.valid_from),validTo:row.valid_to===null?null:String(row.valid_to),status:row.status as MemoryFact["status"],invalidatedAt:row.invalidated_at===null?null:String(row.invalidated_at),invalidationReason:row.invalidation_reason===null?null:String(row.invalidation_reason),createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}
function memorySourceFromRow(row:Row):MemorySource{return{id:String(row.id),factId:String(row.fact_id),sourceResource:String(row.source_resource),sourceRecordId:row.source_record_id===null?null:String(row.source_record_id),sourceUrl:row.source_url===null?null:String(row.source_url),excerpt:row.excerpt===null?null:String(row.excerpt),note:row.note===null?null:String(row.note),createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}
function memoryFactCandidateFromRow(row:Row):MemoryFactCandidate{return{id:String(row.id),proposedFact:row.proposed_fact as MemoryFactCandidate["proposedFact"],proposedSources:row.proposed_sources as MemoryFactCandidate["proposedSources"],proposedBy:row.proposed_by as MemoryFactCandidate["proposedBy"],proposerModel:row.proposer_model===null?null:String(row.proposer_model),reviewClient:row.review_client==null?null:String(row.review_client),reviewMode:(row.review_mode??"manual") as MemoryFactCandidate["reviewMode"],writtenBy:row.written_by==null?null:String(row.written_by),actor:row.actor==null?null:String(row.actor),client:row.client==null?null:String(row.client),requestId:row.request_id==null?null:String(row.request_id),status:row.status as MemoryFactCandidate["status"],reviewNote:row.review_note===null?null:String(row.review_note),promotedFactId:row.promoted_fact_id===null?null:String(row.promoted_fact_id),createdAt:String(row.created_at),reviewedAt:row.reviewed_at===null?null:String(row.reviewed_at)};}

function messageFromRow(row: Row): ChatMessage {
  return {
    id: Number(row.id), sessionId: Number(row.session_id), role: row.role as ChatRole,
    content: String(row.content), model: row.model ? String(row.model) : null,
    providerId: row.provider_id ? Number(row.provider_id) : null, modelConfigId: row.model_config_id ? Number(row.model_config_id) : null,
    createdAt: String(row.created_at),
  };
}

function sessionFromRow(row: Row, preview = "", messageCount = 0): ChatSession {
  const providerRelation = row.ai_providers as Row | null | undefined;
  const modelRelation = row.ai_model_configs as Row | null | undefined;
  return {
    id: Number(row.id), title: String(row.title), model: row.model ? String(row.model) : null,
    providerId: row.provider_id ? Number(row.provider_id) : null, modelConfigId: row.model_config_id ? Number(row.model_config_id) : null,
    providerName: providerRelation?.name ? String(providerRelation.name) : null,
    modelDisplayName: modelRelation?.display_name ? String(modelRelation.display_name) : null,
    createdAt: String(row.created_at), updatedAt: String(row.updated_at), preview, messageCount,
  };
}

function inboxFromRow(row: Row): InboxItem { return { id: Number(row.id), content: String(row.content), status: row.status as InboxItem["status"], source: String(row.source), processedAt: row.processed_at ? String(row.processed_at) : null, convertedType: row.converted_type ? String(row.converted_type) : null, convertedId: row.converted_id === null ? null : Number(row.converted_id), createdAt: String(row.created_at), updatedAt: String(row.updated_at) }; }
function foodFromRow(row: Row): FoodLog { const place=row.food_places as Row|null|undefined,dish=row.food_dishes as Row|null|undefined, drink=row.meal_drink as Row|null|undefined;return { mealDrink:drink?{id:Number(drink.id),name:String(drink.custom_name||drink.name),consumedVolumeMl:drink.consumed_volume_ml==null?null:Number(drink.consumed_volume_ml),estimatedKcal:drink.estimated_kcal==null?null:Number(drink.estimated_kcal)}:null,foodPlaceIds:(row.food_place_ids as number[]|undefined)??(row.food_place_id?[Number(row.food_place_id)]:[]),consumedWeightG:row.consumed_weight_g==null?null:Number(row.consumed_weight_g),foodLibraryItems:(row.food_library_items ?? []) as FoodLog["foodLibraryItems"],foodKcalMode:(row.food_kcal_mode ?? "manual") as FoodLog["foodKcalMode"],foodLibraryId:row.food_library_id==null?null:Number(row.food_library_id),id:Number(row.id),occurredAt:String(row.occurred_at),occurredHasExplicitTime:row.occurred_has_explicit_time===undefined?true:Boolean(row.occurred_has_explicit_time),mealType:row.meal_type as FoodLog["mealType"],title:String(row.title),description:String(row.description),scene:row.scene as FoodLog["scene"],rating:row.rating?row.rating as FoodLog["rating"]:null,estimatedKcal:row.estimated_kcal===null?null:Number(row.estimated_kcal),kcalMin:row.kcal_min===null?null:Number(row.kcal_min),kcalMax:row.kcal_max===null?null:Number(row.kcal_max),confidence:row.confidence as FoodLog["confidence"],imageUrl:row.image_url?String(row.image_url):null,attachmentId:row.attachment_id?String(row.attachment_id):null,foodPlaceId:row.food_place_id==null?null:Number(row.food_place_id),foodDishId:row.food_dish_id==null?null:Number(row.food_dish_id),foodPlaceName:place?.name?String(place.name):null,foodPlaceBranch:place?.branch?String(place.branch):null,foodPlaceCity:place?.city?String(place.city):null,foodPlaceLocation:mergePlaceAddress(String(place?.address??""),String(place?.location??""))||null,foodDishName:dish?.name?String(dish.name):null,foodDishIds:(row.food_dish_ids as number[]|undefined)??(row.food_dish_id?[Number(row.food_dish_id)]:[]),createdAt:String(row.created_at),updatedAt:String(row.updated_at)}; }
function libraryFromRow(row: Row): FoodLibraryItem { return {...(Array.isArray(row.drink_variants)?{drinkVariants:row.drink_variants as FoodLibraryItem["drinkVariants"]}:{}),id:Number(row.id),name:String(row.name),brand:String(row.brand),foodPlaceId:row.food_place_id==null?null:Number(row.food_place_id),category:row.category as FoodLibraryItem["category"],drinkType:(row.drink_type??null) as FoodLibraryItem["drinkType"],defaultPortion:String(row.default_portion),defaultQuantityUnit:(row.default_quantity_unit??null) as FoodLibraryItem["defaultQuantityUnit"],referenceType:row.reference_type as FoodLibraryItem["referenceType"],referenceEnergyKj:row.reference_energy_kj===null?null:Number(row.reference_energy_kj),referenceKcal:row.reference_kcal===null?null:Number(row.reference_kcal),servingWeight:row.serving_weight===null?null:Number(row.serving_weight),servingKcal:row.serving_kcal===null?null:Number(row.serving_kcal),dataSource:row.data_source as FoodLibraryItem["dataSource"],notes:String(row.notes),archivedAt:row.archived_at?String(row.archived_at):null,updatedAt:String(row.updated_at)}; }
function foodPlaceFromRow(row:Row,stats:{drinkMenuCount?:number;dishCount?:number;visitCount?:number;foodVisitCount?:number;drinkVisitCount?:number;lastVisitedAt?:string|null}={}):FoodPlace{return{kind:(row.kind??"restaurant") as FoodPlace["kind"],scope:(row.scope??"branch") as FoodPlace["scope"],address:String(row.address??""),frequency:stats.visitCount??0,serviceType:(row.service_type??"food") as FoodPlace["serviceType"],drinkMenuCount:stats.drinkMenuCount??0,id:Number(row.id),name:String(row.name),branch:String(row.branch??""),city:String(row.city??""),location:String(row.location??""),category:String(row.category??""),rating:row.rating as FoodPlace["rating"],status:row.status as FoodPlace["status"],notes:String(row.notes??""),archivedAt:row.archived_at?String(row.archived_at):null,dishCount:stats.dishCount??0,foodVisitCount:stats.foodVisitCount??0,drinkVisitCount:stats.drinkVisitCount??0,visitCount:stats.visitCount??0,lastVisitedAt:stats.lastVisitedAt??null,createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}
function foodDishFromRow(row:Row,stats:{eatCount?:number;lastEatenAt?:string|null}={}):FoodDish{return{foodLibraryId:row.food_library_id==null?null:Number(row.food_library_id),kind:(row.kind??"food") as FoodDish["kind"],drinkType:(row.drink_type??null) as FoodDish["drinkType"],id:Number(row.id),foodPlaceId:Number(row.food_place_id),name:String(row.name),category:String(row.category??""),rating:row.rating as FoodDish["rating"],recommended:Boolean(row.recommended),notes:String(row.notes??""),archivedAt:row.archived_at?String(row.archived_at):null,eatCount:stats.eatCount??0,lastEatenAt:stats.lastEatenAt??null,createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}
function drinkFromRow(row: Row): DrinkLog { const place=row.food_places as Row|null|undefined,menu=row.food_dishes as Row|null|undefined; return {drinkKcalMode:(row.drink_kcal_mode??null) as DrinkLog["drinkKcalMode"],customName:row.custom_name==null?null:String(row.custom_name),consumedVolumeMl:row.consumed_volume_ml==null?null:Number(row.consumed_volume_ml),nutritionReference:(row.nutrition_reference??null) as DrinkLog["nutritionReference"],drinkMenuId:row.drink_menu_id==null?null:Number(row.drink_menu_id),drinkMenuName:menu?.name?String(menu.name):null,foodPlaceId:row.food_place_id==null?null:Number(row.food_place_id),foodPlaceName:place?.name?String(place.name):null,foodPlaceBranch:place?.branch?String(place.branch):null,foodPlaceCity:place?.city?String(place.city):null,foodPlaceLocation:mergePlaceAddress(String(place?.address??""),String(place?.location??""))||null,id:Number(row.id),occurredAt:String(row.occurred_at),occurredHasExplicitTime:row.occurred_has_explicit_time===undefined?true:Boolean(row.occurred_has_explicit_time),name:String(row.name),drinkType:row.drink_type as DrinkLog["drinkType"],sugarLevel:String(row.sugar_level),temperature:row.temperature?row.temperature as DrinkLog["temperature"]:null,rating:row.rating?row.rating as DrinkLog["rating"]:null,estimatedKcal:row.estimated_kcal===null?null:Number(row.estimated_kcal),kcalMin:row.kcal_min===null?null:Number(row.kcal_min),kcalMax:row.kcal_max===null?null:Number(row.kcal_max),confidence:row.confidence as DrinkLog["confidence"],foodLibraryId:row.food_library_id===null?null:Number(row.food_library_id),notes:String(row.notes),createdAt:String(row.created_at),updatedAt:String(row.updated_at)}; }
function healthRecordDetailsFromRow(value: unknown): HealthRecord["details"] { if (!value || typeof value !== "object" || Array.isArray(value)) return {}; return Object.fromEntries(Object.entries(value).filter(([, item]) => item === null || typeof item === "string" || typeof item === "number" || typeof item === "boolean")); }
function healthRecordFromRow(row: Row): HealthRecord { return { ...readEpisode(row.details),  id: Number(row.id), occurredAt: String(row.occurred_at), occurredHasExplicitTime: row.occurred_has_explicit_time === undefined ? true : Boolean(row.occurred_has_explicit_time), type: row.type as HealthRecord["type"], title: String(row.title), summary: String(row.summary ?? ""), status: row.status as HealthRecord["status"], startedAt: row.started_at ? String(row.started_at) : null, startedHasExplicitTime: row.started_has_explicit_time === undefined ? true : Boolean(row.started_has_explicit_time), endedAt: row.ended_at ? String(row.ended_at) : null, endedHasExplicitTime: row.ended_has_explicit_time === undefined ? true : Boolean(row.ended_has_explicit_time), details: healthRecordDetailsFromRow(row.details), createdAt: String(row.created_at), updatedAt: String(row.updated_at) }; }
function trainingLogFromRow(row:Row):TrainingLog{return{id:Number(row.id),occurredAt:String(row.occurred_at),occurredHasExplicitTime:Boolean(row.occurred_has_explicit_time),trainingType:row.training_type as TrainingLog["trainingType"],bodyParts:Array.isArray(row.body_parts)?row.body_parts.map(String) as TrainingLog["bodyParts"]:[],teacher:String(row.teacher??""),course:String(row.course??""),durationMinutes:row.duration_minutes===null?null:Number(row.duration_minutes),notes:String(row.notes??""),planCompleted:Boolean(row.plan_completion_key),...(row.session_details?{sessionDetails:row.session_details as TrainingLog["sessionDetails"]}:{}),trainingContent:String(row.training_content??""),workout:row.workout as TrainingLog["workout"],workoutDeleted:Boolean(row.workout_deleted),detailsCompletedAt:row.details_completed_at?String(row.details_completed_at):null,createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}
function weightRecordFromRow(row:Row):WeightRecord{return{id:Number(row.id),occurredAt:String(row.occurred_at),occurredHasExplicitTime:Boolean(row.occurred_has_explicit_time),weightKg:Number(row.weight_kg),source:row.source as WeightRecord["source"],healthKitSampleId:row.healthkit_sample_id?String(row.healthkit_sample_id):null,healthKitSourceBundle:row.healthkit_source_bundle?String(row.healthkit_source_bundle):null,healthKitSourceName:row.healthkit_source_name?String(row.healthkit_source_name):null,healthKitSyncIdentifier:row.healthkit_sync_identifier?String(row.healthkit_sync_identifier):null,healthKitSyncVersion:Number(row.healthkit_sync_version??1),createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}
function weightSettingsFromRow(row:Row|undefined):WeightSettings{return{targetWeightKg:row?.target_weight_kg===null||row?.target_weight_kg===undefined?null:Number(row.target_weight_kg),reminderEnabled:Boolean(row?.reminder_enabled),reminderTime:String(row?.reminder_time??"08:00").slice(0,5),updatedAt:String(row?.updated_at??"")};}
function menstrualPeriodFromRow(row:Row):MenstrualPeriod{return{id:Number(row.id),startedOn:String(row.started_on),endedOn:row.ended_on?String(row.ended_on):null,notes:String(row.notes??""),createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}
function menstrualFlowFromRow(row:Row):MenstrualFlowRecord{return{id:Number(row.id),periodId:row.period_id===null?null:Number(row.period_id),occurredAt:String(row.occurred_at),endedAt:String(row.ended_at??row.occurred_at),occurredHasExplicitTime:Boolean(row.occurred_has_explicit_time),flow:row.flow as MenstrualFlowRecord["flow"],isCycleStart:Boolean(row.is_cycle_start),notes:String(row.notes??""),source:(row.source??"manual") as MenstrualFlowRecord["source"],healthKitSampleId:row.healthkit_sample_id?String(row.healthkit_sample_id):null,healthKitSourceBundle:row.healthkit_source_bundle?String(row.healthkit_source_bundle):null,healthKitSourceName:row.healthkit_source_name?String(row.healthkit_source_name):null,healthKitSyncIdentifier:row.healthkit_sync_identifier?String(row.healthkit_sync_identifier):null,healthKitSyncVersion:Number(row.healthkit_sync_version??1),healthKitSyncStatus:(row.healthkit_sync_status??"pending") as MenstrualFlowRecord["healthKitSyncStatus"],deletedAt:row.deleted_at?String(row.deleted_at):null,createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}
function medicationPresetFromRow(row:Row):MedicationPreset{return{id:Number(row.id),name:String(row.name),defaultDoseText:String(row.default_dose_text??""),minReminderIntervalMinutes:Number(row.min_reminder_interval_minutes),reminderEnabled:Boolean(row.reminder_enabled),periodLinkEnabled:Boolean(row.period_link_enabled),notes:String(row.notes??""),archivedAt:row.archived_at?String(row.archived_at):null,createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}
function medicationDoseFromRow(row:Row):MedicationDoseEvent{return{id:Number(row.id),medicationPresetId:Number(row.medication_preset_id),periodId:row.period_id===null?null:Number(row.period_id),takenAt:String(row.taken_at),medicationNameSnapshot:String(row.medication_name_snapshot),doseText:String(row.dose_text??""),notes:String(row.notes??""),createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}
function mediaItemFromRow(row:Row):MediaItem{const series=row.media_series as Row|null|undefined;return{id:Number(row.id),title:String(row.title),originalTitle:row.original_title===null?null:String(row.original_title),translatedTitle:row.translated_title===null?null:String(row.translated_title),mediaType:row.media_type as MediaItem["mediaType"],status:row.status as MediaItem["status"],rating:row.rating as MediaItem["rating"],isFavorite:Boolean(row.is_favorite),note:row.note===null?null:String(row.note),coverUrl:row.cover_url===null?null:String(row.cover_url),seriesId:row.series_id===null?null:Number(row.series_id),seriesName:series?.name?String(series.name):null,seasonNumber:row.season_number===null?null:Number(row.season_number),seasonTitle:row.season_title===null?null:String(row.season_title),createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}
function mediaSeriesFromRow(row:Row):MediaSeries{const items=Array.isArray(row.media_items)?row.media_items:[];return{id:Number(row.id),name:String(row.name),itemCount:items.length,createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}
function mediaViewingFromRow(row:Row):MediaViewing{return{id:Number(row.id),mediaId:Number(row.media_id),watchedDate:String(row.watched_date),viewingNumber:Number(row.viewing_number),createdAt:String(row.created_at)};}
function chronicleEntryFromRow(row:Row):ChronicleEntry{return{id:Number(row.id),date:String(row.date),title:String(row.title),contentMd:String(row.content_md),source:row.source as ChronicleEntry["source"],createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}
function dailyJournalEntryFromRow(row:Row):DailyJournalEntry{return{id:Number(row.id),date:String(row.date),content:String(row.content),moodScore:row.mood_score===null?null:Number(row.mood_score) as DailyJournalEntry["moodScore"],energyLevel:row.energy_level==null?null:Number(row.energy_level) as DailyJournalEntry["energyLevel"],hasFullDiary:row.has_full_diary===true,emotion:(row.emotion??null) as DailyJournalEntry["emotion"],createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}
function projectFromRow(row:Row):Project{return{id:Number(row.id),name:String(row.name),description:row.description===null?null:String(row.description),status:row.status as Project["status"],doingCount:Number(row.doing_count??0),toSolveCount:Number(row.to_solve_count??0),ideaCount:Number(row.idea_count??0),createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}
function projectItemFromRow(row:Row):ProjectItem{return{id:Number(row.id),projectId:Number(row.project_id),projectName:row.project_name===undefined?undefined:String(row.project_name),title:String(row.title),description:row.description===null?null:String(row.description),type:row.type as ProjectItem["type"],status:row.status as ProjectItem["status"],module:row.module===null?null:String(row.module),priority:row.priority===null?null:String(row.priority),nextStep:row.next_step===null?null:String(row.next_step),resolution:row.resolution===null?null:String(row.resolution),createdAt:String(row.created_at),startedAt:row.started_at===null?null:String(row.started_at),completedAt:row.completed_at===null?null:String(row.completed_at),verifiedAt:row.verified_at===null?null:String(row.verified_at),updatedAt:String(row.updated_at)};}
function migrationTraceFromRow(row:Row){return{sourceSystem:row.source_system===null?null:String(row.source_system),sourceId:row.source_id===null?null:String(row.source_id),sourceUrl:row.source_url===null?null:String(row.source_url),importedAt:row.imported_at===null?null:String(row.imported_at)};}
function rowStrings(value:unknown){return Array.isArray(value)?value.map(String):[];}
function memoFromRow(row:Row):Memo{return{id:Number(row.id),title:String(row.title),content:String(row.content),type:row.type as Memo["type"],status:row.status as Memo["status"],tags:rowStrings(row.tags),eventDate:row.event_date===null?null:String(row.event_date),confirmedAt:row.confirmed_at===null?null:String(row.confirmed_at),mergedIntoId:row.merged_into_id===null?null:Number(row.merged_into_id),...migrationTraceFromRow(row),createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}
function limitFromRow(row: Row): DrinkLimit { return {id:Number(row.id),name:String(row.name),targetType:String(row.target_type),period:row.period as DrinkLimit["period"],limitValue:Number(row.limit_value),enabled:Boolean(row.enabled),createdAt:String(row.created_at),updatedAt:String(row.updated_at)}; }
function trackerGoalFromRow(row:Row):TrackerGoal{return{id:Number(row.id),trackerId:Number(row.tracker_id),operator:row.operator as TrackerGoal["operator"],targetValue:Number(row.target_value),periodType:row.period_type as TrackerGoal["periodType"],customPeriod:String(row.custom_period),enabled:Boolean(row.enabled),createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}
function trackerReminderFromRow(row:Row):TrackerReminder{return{id:Number(row.id),trackerId:Number(row.tracker_id),reminderMode:(row.notification_mode??(row.reminder_type==="scheduled"?"standard":"missing")) as TrackerReminder["reminderMode"],configuredTime:String(row.configured_time??row.schedule_rule??"20:00").slice(0,5),periodDays:Number(row.period_days??row.interval_days??1),anchorDate:String(row.anchor_date),nextDueAt:String(row.next_due_at),timezone:String(row.timezone??"Asia/Shanghai"),reminderId:row.reminder_id===null||row.reminder_id===undefined?null:Number(row.reminder_id),enabled:Boolean(row.enabled),createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}
function petFromRow(row:Row):Pet{return{id:Number(row.id),name:String(row.name),avatarUrl:String(row.avatar_url??""),sex:row.sex as Pet["sex"],birthday:row.birthday?String(row.birthday):null,adoptionDate:row.adoption_date?String(row.adoption_date):null,notes:String(row.notes??""),isActive:Boolean(row.is_active),createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}
function catFoodItemFromRow(row:Row):CatFoodItem{return{id:Number(row.id),name:String(row.name),brand:String(row.brand??""),category:row.category as CatFoodItem["category"],flavor:String(row.flavor??""),notes:String(row.notes??""),lowStockThresholdPackages:Number(row.low_stock_threshold_packages??1),restockIntervalDays:row.restock_interval_days===null?null:Number(row.restock_interval_days),restockLeadDays:Number(row.restock_lead_days??7),restockReminderTime:row.restock_reminder_time?String(row.restock_reminder_time).slice(0,5):null,restockReminderId:row.restock_reminder_id===null?null:Number(row.restock_reminder_id),archivedAt:row.archived_at?String(row.archived_at):null,createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}
function catFoodPurchaseFromRow(row:Row):CatFoodPurchase{return{id:Number(row.id),itemId:Number(row.item_id),purchasedOn:String(row.purchased_on),merchant:String(row.merchant??""),packageCount:Number(row.package_count),remainingPackageCount:Number(row.remaining_package_count),amountPerPackage:Number(row.amount_per_package),amountUnit:row.amount_unit as CatFoodPurchase["amountUnit"],paidAmountMinor:Number(row.paid_amount_minor),currency:"CNY",notes:String(row.notes??""),createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}
function catEventFromRow(row:Row):CatEvent{return{id:Number(row.id),petId:row.pet_id===null?null:Number(row.pet_id),eventType:row.event_type as CatEvent["eventType"],occurredAt:String(row.occurred_at),occurredHasExplicitTime:row.occurred_has_explicit_time===undefined?true:Boolean(row.occurred_has_explicit_time),title:String(row.title),note:String(row.note??""),sourceType:row.source_type?String(row.source_type):null,sourceId:row.source_id===null?null:Number(row.source_id),createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}
function catSymptomFromRow(row:Row):CatSymptom{return{id:Number(row.id),petId:Number(row.pet_id),occurredAt:String(row.occurred_at),occurredHasExplicitTime:row.occurred_has_explicit_time===undefined?true:Boolean(row.occurred_has_explicit_time),title:String(row.title),severity:String(row.severity??""),description:String(row.description??""),bodyArea:String(row.body_area??""),note:String(row.note??""),createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}
function catVetVisitFromRow(row:Row):CatVetVisit{return{id:Number(row.id),petId:Number(row.pet_id),occurredAt:String(row.occurred_at),occurredHasExplicitTime:row.occurred_has_explicit_time===undefined?true:Boolean(row.occurred_has_explicit_time),clinic:String(row.clinic??""),doctor:String(row.doctor??""),reason:String(row.reason),symptoms:String(row.symptoms??""),diagnosis:String(row.diagnosis??""),examinations:String(row.examinations??""),treatment:String(row.treatment??""),prescriptions:String(row.prescriptions??""),cost:row.cost===null?null:Number(row.cost),followUpAt:row.follow_up_at?String(row.follow_up_at):null,notes:String(row.notes??""),createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}
function catMedicationFromRow(row:Row):CatMedication{return{id:Number(row.id),petId:Number(row.pet_id),name:String(row.name),dose:String(row.dose??""),unit:String(row.unit??""),frequencyText:String(row.frequency_text??""),startedAt:String(row.started_at),startedHasExplicitTime:row.started_has_explicit_time===undefined?true:Boolean(row.started_has_explicit_time),endedAt:row.ended_at?String(row.ended_at):null,endedHasExplicitTime:row.ended_has_explicit_time===undefined?true:Boolean(row.ended_has_explicit_time),reason:String(row.reason??""),active:Boolean(row.active),notes:String(row.notes??""),createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}
function catMeasurementFromRow(row:Row):CatMeasurement{return{id:Number(row.id),petId:Number(row.pet_id),occurredAt:String(row.occurred_at),occurredHasExplicitTime:row.occurred_has_explicit_time===undefined?true:Boolean(row.occurred_has_explicit_time),measurementType:String(row.measurement_type),value:Number(row.value),unit:String(row.unit),note:String(row.note??""),createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}
function catRoutineFromRow(row:Row):CatRoutine{return{id:Number(row.id),scope:row.scope as CatRoutine["scope"],petId:row.pet_id===null?null:Number(row.pet_id),title:String(row.title),intervalValue:Number(row.interval_value),intervalUnit:row.interval_unit as CatRoutine["intervalUnit"],recurrenceMode:(row.recurrence_mode??"completion") as CatRoutine["recurrenceMode"],anchorDate:String(row.anchor_date),firstDueDate:String(row.first_due_date),nextDueDate:String(row.next_due_date),configuredReminderTime:String(row.configured_reminder_time).slice(0,5),timezone:String(row.timezone??"Asia/Shanghai"),firstDueAt:String(row.first_due_at),lastCompletedAt:row.last_completed_at?String(row.last_completed_at):null,lastCompletedOn:row.last_completed_on?String(row.last_completed_on):null,undoableEventId:catUndoEventId(row),nextDueAt:String(row.next_due_at),reminderLeadMinutes:Number(row.reminder_lead_minutes??0),repeatWhileOverdue:Boolean(row.repeat_while_overdue),notes:String(row.notes??""),enabled:Boolean(row.enabled),reminderId:row.reminder_id===null?null:Number(row.reminder_id),createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}
export function reminderFromRow(row:Row):Reminder{return{id:Number(row.id),title:String(row.title),targetType:row.target_type as Reminder["targetType"],targetId:row.target_id===null?null:Number(row.target_id),sourceType:row.source_type?String(row.source_type):null,sourceId:row.source_id===null?null:Number(row.source_id),scheduleType:row.schedule_type as Reminder["scheduleType"],startsAt:String(row.starts_at),nextDueAt:row.next_due_at?String(row.next_due_at):null,overdueAfter:row.overdue_after?String(row.overdue_after):null,dueHasExplicitTime:row.due_has_explicit_time===undefined?true:Boolean(row.due_has_explicit_time),intervalValue:row.interval_value===null?null:Number(row.interval_value),intervalUnit:row.interval_unit as Reminder["intervalUnit"],timesOfDay:Array.isArray(row.times_of_day)?row.times_of_day.map(String):[],endsAt:row.ends_at?String(row.ends_at):null,timezone:String(row.timezone),note:String(row.note??""),leadTimeMinutes:Number(row.lead_time_minutes??0),repeatWhileOverdue:Boolean(row.repeat_while_overdue),deliveryChannel:(row.delivery_channel??"pwa") as Reminder["deliveryChannel"],status:(row.status??"scheduled") as Reminder["status"],sentAt:row.sent_at?String(row.sent_at):null,cancelledAt:row.cancelled_at?String(row.cancelled_at):null,isActive:Boolean(row.is_active),lastCompletedAt:row.last_completed_at?String(row.last_completed_at):null,snoozedUntil:row.snoozed_until?String(row.snoozed_until):null,lastNotifiedAt:row.last_notified_at?String(row.last_notified_at):null,createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}
function reminderOccurrenceFromRow(row:Row):ReminderOccurrence{return{id:Number(row.id),reminderId:Number(row.reminder_id),action:row.action as ReminderOccurrence["action"],scheduledFor:String(row.scheduled_for),actedAt:String(row.acted_at),completedOn:row.completed_on?String(row.completed_on):null,createdEventId:row.created_event_id===null?null:Number(row.created_event_id),createdAt:String(row.created_at)};}
function notificationDeliveryFromRow(row:Row):NotificationDelivery{return{id:Number(row.id),reminderId:row.reminder_id===null?null:Number(row.reminder_id),title:String(row.title),sourceType:row.source_type?String(row.source_type):null,sourceId:row.source_id===null?null:Number(row.source_id),targetType:row.target_type as NotificationDelivery["targetType"],targetId:row.target_id===null?null:Number(row.target_id),scheduledAt:String(row.scheduled_at),scheduledHasExplicitTime:row.scheduled_has_explicit_time===undefined?true:Boolean(row.scheduled_has_explicit_time),sentAt:row.sent_at?String(row.sent_at):null,status:row.status as NotificationDelivery["status"],createdAt:String(row.created_at)};}
function mealReminderRuleFromRow(row:Row):MealReminderRule{return{mealType:row.meal_type as MealReminderRule["mealType"],remindAt:String(row.remind_at).slice(0,5),enabled:Boolean(row.enabled),updatedAt:String(row.updated_at)};}
function pushSubscriptionFromRow(row:Row):PushSubscriptionRecord{return{id:Number(row.id),endpoint:String(row.endpoint),p256dh:String(row.p256dh),auth:String(row.auth),createdAt:String(row.created_at),lastUsedAt:String(row.last_used_at)};}
function mappedPatch(input: Record<string, unknown>, map: Record<string, string>) { return Object.fromEntries(Object.entries(map).filter(([key]) => input[key] !== undefined).map(([key, column]) => [column, input[key]])); }
function relationPersonFromRow(row:Row):RelationPerson{const photoCrop=readRelationPhotoCrop(row.photo_crop);return{id:Number(row.id),...(photoCrop?{photoCrop}:{}),name:String(row.name),nickname:row.nickname?String(row.nickname):null,relationLabel:row.relation_label?String(row.relation_label):null,closenessRank:row.closeness_rank===null||row.closeness_rank===undefined?null:Number(row.closeness_rank) as RelationPerson["closenessRank"],relationshipStatus:(row.relationship_status??"active") as RelationPerson["relationshipStatus"],photoPath:row.photo_path?String(row.photo_path):null,birthday:row.birthday?String(row.birthday):null,...(row.birthday_day_id!=null?{birthdayDayId:Number(row.birthday_day_id)}:{}),likes:row.likes?String(row.likes):null,avoid:row.avoid?String(row.avoid):null,note:row.note?String(row.note):null,archivedAt:row.archived_at?String(row.archived_at):null,createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}
function relationEventFromRow(row:Row):RelationEvent{const parties=((row.relation_event_parties??[]) as Row[]).map(p=>({id:Number(p.id),partyType:p.party_type as "self"|"person",personId:p.person_id===null?null:Number(p.person_id),shareAmountMinor:p.share_amount_minor===null?null:Number(p.share_amount_minor),paidAmountMinor:p.paid_amount_minor===null?null:Number(p.paid_amount_minor)}));return{id:Number(row.id),eventType:row.event_type as RelationEvent["eventType"],...(row.courtesies?{courtesies:row.courtesies as RelationEvent["courtesies"]}:{}),...(row.gift_direction==="out"||row.gift_direction==="in"?{giftDirection:row.gift_direction}:{}),...(row.gift_tracked ? {giftTracked:true,giftPurchasedOn:row.gift_purchased_on==null?null:String(row.gift_purchased_on),giftSentOn:row.gift_sent_on==null?null:String(row.gift_sent_on),giftDayId:row.gift_day_id==null?null:Number(row.gift_day_id),giftOccasionOn:row.gift_occasion_on==null?null:String(row.gift_occasion_on),giftMeetingId:row.gift_meeting_id==null?null:Number(row.gift_meeting_id)} : {}),title:String(row.title),note:row.note?String(row.note):null,occurredAt:String(row.occurred_at),occurredHasExplicitTime:Boolean(row.occurred_has_explicit_time),currency:"CNY",totalAmountMinor:row.total_amount_minor===null?null:Number(row.total_amount_minor),isInPerson:row.is_in_person===null?null:Boolean(row.is_in_person),parties,items:((row.relation_event_items??[]) as Row[]).map(i=>({id:Number(i.id),label:String(i.label),amountMinor:i.amount_minor===null?null:Number(i.amount_minor),sortOrder:Number(i.sort_order)})).sort((a,b)=>a.sortOrder-b.sortOrder),flows:((row.relation_event_flows??[]) as Row[]).map(f=>({id:Number(f.id),fromPartyId:Number(f.from_party_id),toPartyId:Number(f.to_party_id),flowType:f.flow_type as RelationEvent["flows"][number]["flowType"],amountMinor:Number(f.amount_minor),settlesFlowId:f.settles_flow_id===null?null:Number(f.settles_flow_id),note:f.note?String(f.note):null})),createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}
function memoryNoteFromRow(row:Row):PersonMemoryNote{return{id:Number(row.id),personId:Number(row.person_id),content:String(row.content),createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}
const relationEventSelect="*,relation_event_parties(*),relation_event_items(*),relation_event_flows(*)";

const defaultAiSettings: Omit<InternalAiSettings, "apiKey" | "hasApiKey" | "updatedAt"> = {
  providerPreset: "openai", providerName: "OpenAI", baseUrl: "https://api.openai.com/v1", model: "gpt-4o-mini",
  enabled: false, temperature: 0.6, systemPrompt: "", responseLength: "balanced", initiative: "quiet",
  allowSuggestions: true, allowTeasing: true, includeTasks: true, includeMemories: true, allowWriteActions: false,
  userDisplayName: "我", userAvatarType: "default", userAvatarValue: "",
  assistantDisplayName: "Eva", assistantAvatarType: "default", assistantAvatarValue: "",
  showUserName: true, showAssistantName: true, showAvatars: true,
  maskedApiKey: null,
  providerId: null, modelConfigId: null,
};

function settingsFromRows(row: Row | null, provider: Row | null, model: Row | null): InternalAiSettings {
  const apiKey = provider ? resolveAiApiKey({
    ciphertext: provider.api_key_ciphertext ? String(provider.api_key_ciphertext) : null,
    iv: provider.api_key_iv ? String(provider.api_key_iv) : null,
    authTag: provider.api_key_auth_tag ? String(provider.api_key_auth_tag) : null,
  }) : "";
  return {
    providerPreset: provider ? String(provider.provider_type) : row ? String(row.provider_preset) : defaultAiSettings.providerPreset,
    providerName: provider ? String(provider.name) : row ? String(row.provider_name) : defaultAiSettings.providerName,
    baseUrl: provider ? String(provider.base_url) : row ? String(row.base_url) : defaultAiSettings.baseUrl,
    model: model ? String(model.model_id) : row ? String(row.model) : defaultAiSettings.model,
    enabled: Boolean(provider?.enabled && model?.enabled),
    providerId: provider ? Number(provider.id) : null,
    modelConfigId: model ? Number(model.id) : null,
    temperature: row ? Number(row.temperature) : defaultAiSettings.temperature,
    systemPrompt: row ? String(row.system_prompt) : defaultAiSettings.systemPrompt,
    responseLength: row ? row.response_length as InternalAiSettings["responseLength"] : defaultAiSettings.responseLength,
    initiative: row ? row.initiative as InternalAiSettings["initiative"] : defaultAiSettings.initiative,
    allowSuggestions: row ? Boolean(row.allow_suggestions) : defaultAiSettings.allowSuggestions,
    allowTeasing: row ? Boolean(row.allow_teasing) : defaultAiSettings.allowTeasing,
    includeTasks: row ? Boolean(row.include_tasks) : defaultAiSettings.includeTasks,
    includeMemories: row ? Boolean(row.include_memories) : defaultAiSettings.includeMemories,
    allowWriteActions: row ? Boolean(row.allow_write_actions) : defaultAiSettings.allowWriteActions,
    userDisplayName: row ? String(row.user_display_name) : defaultAiSettings.userDisplayName,
    userAvatarType: row ? row.user_avatar_type as InternalAiSettings["userAvatarType"] : defaultAiSettings.userAvatarType,
    userAvatarValue: row ? String(row.user_avatar_value) : defaultAiSettings.userAvatarValue,
    assistantDisplayName: row ? String(row.assistant_display_name) : defaultAiSettings.assistantDisplayName,
    assistantAvatarType: row ? row.assistant_avatar_type as InternalAiSettings["assistantAvatarType"] : defaultAiSettings.assistantAvatarType,
    assistantAvatarValue: row ? String(row.assistant_avatar_value) : defaultAiSettings.assistantAvatarValue,
    showUserName: row ? Boolean(row.show_user_name) : defaultAiSettings.showUserName,
    showAssistantName: row ? Boolean(row.show_assistant_name) : defaultAiSettings.showAssistantName,
    showAvatars: row ? Boolean(row.show_avatars) : defaultAiSettings.showAvatars,
    apiKey, hasApiKey: Boolean(apiKey), maskedApiKey: null,
    updatedAt: row ? String(row.updated_at) : "",
  };
}

function modelFromRow(row: Row): AiModelConfig {
  const capabilities = row.capabilities && typeof row.capabilities === "object" ? row.capabilities as Record<string, unknown> : {};
  return { id:Number(row.id),providerId:Number(row.provider_id),modelId:String(row.model_id),displayName:String(row.display_name),enabled:Boolean(row.enabled),isDefault:Boolean(row.is_default),capabilities,createdAt:String(row.created_at),updatedAt:String(row.updated_at) };
}

function providerFromRow(row: Row, models: AiModelConfig[] = []): AiProvider {
  const apiKey = resolveAiApiKey({ ciphertext: row.api_key_ciphertext ? String(row.api_key_ciphertext) : null, iv: row.api_key_iv ? String(row.api_key_iv) : null, authTag: row.api_key_auth_tag ? String(row.api_key_auth_tag) : null });
  return { id:Number(row.id),name:String(row.name),providerType:String(row.provider_type),baseUrl:String(row.base_url),enabled:Boolean(row.enabled),hasApiKey:Boolean(apiKey),maskedApiKey:maskApiKey(apiKey),models,createdAt:String(row.created_at),updatedAt:String(row.updated_at) };
}

function internalProviderFromRow(row: Row): InternalAiProvider {
  const apiKey = resolveAiApiKey({ ciphertext: row.api_key_ciphertext ? String(row.api_key_ciphertext) : null, iv: row.api_key_iv ? String(row.api_key_iv) : null, authTag: row.api_key_auth_tag ? String(row.api_key_auth_tag) : null });
  return { id:Number(row.id),name:String(row.name),providerType:String(row.provider_type),baseUrl:String(row.base_url),enabled:Boolean(row.enabled),apiKey,createdAt:String(row.created_at),updatedAt:String(row.updated_at) };
}

async function identity(client: SupabaseClient) {
  const { data, error } = await client.auth.getClaims();
  fail(error, "验证登录状态");
  const userId = typeof data?.claims?.sub === "string" ? data.claims.sub : "";
  const email = typeof data?.claims?.email === "string" ? data.claims.email.toLocaleLowerCase() : "";
  const expected = allowedEmail();
  if (!expected) throw new Error("EVAORBIT_ALLOWED_EMAIL 未配置；已拒绝访问私人数据");
  if (!userId || !isAllowedAccountEmail(email)) throw new Error("当前账户无权访问 EvaOrbit");
  return userId;
}

async function oneSession(client: SupabaseClient, row: Row) {
  const sessionId = Number(row.id);
  const [{ data: latest, error: latestError }, { count, error: countError }] = await Promise.all([
    client.from("chat_messages").select("content").eq("session_id", sessionId).order("id", { ascending: false }).limit(1).maybeSingle(),
    client.from("chat_messages").select("id", { count: "exact", head: true }).eq("session_id", sessionId),
  ]);
  fail(latestError, "读取会话预览"); fail(countError, "统计会话消息");
  return sessionFromRow(row, latest?.content ? String(latest.content) : "", count ?? 0);
}

export type AgentDataScope = {
  projectIds?: number[];
  trackerIds?: number[];
  inboxClientId?: string;
  requestId?: string;
};
function buildSupabaseRepository(client: SupabaseClient, userId: string, agent?: AgentDataScope): EvaOrbitRepository {
  const catList = async <T>(table:string, mapper:(row:Row)=>T, petId:number|null|undefined, timeColumn="occurred_at") => { let request=client.from(table).select("*");if(petId===null)request=request.is("pet_id",null);else if(typeof petId==="number")request=request.eq("pet_id",petId);const{data,error}=await request.order(timeColumn,{ascending:false}).order("id",{ascending:false});fail(error,`读取 ${table}`);return(data as Row[]).map(mapper); };
  const catUpdate = async <T>(table:string,id:number,input:Record<string,unknown>,map:Record<string,string>,mapper:(row:Row)=>T) => {const patch=mappedPatch(input,map);if(!Object.keys(patch).length){const{data,error}=await client.from(table).select("*").eq("id",id).maybeSingle();fail(error,`读取 ${table}`);return data?mapper(data):null;}const{data,error}=await client.from(table).update(patch).eq("id",id).select().maybeSingle();fail(error,`更新 ${table}`);return data?mapper(data):null;};
  const runtimeSettings = async (modelConfigId: number | null = null) => {
    const [settingsResult, modelResult] = await Promise.all([
      client.from("ai_settings").select("*").maybeSingle(),
      modelConfigId
        ? client.from("ai_model_configs").select("*").eq("id", modelConfigId).maybeSingle()
        : client.from("ai_model_configs").select("*").eq("is_default", true).maybeSingle(),
    ]);
    fail(settingsResult.error, "读取 AI 设置"); fail(modelResult.error, "读取模型配置");
    if (modelConfigId && !modelResult.data) throw new ConflictError("当前会话选择的模型不存在");
    const model = modelResult.data as Row | null;
    const providerResult = model
      ? await client.from("ai_providers").select("*").eq("id", model.provider_id).maybeSingle()
      : { data: null, error: null };
    fail(providerResult.error, "读取 Provider");
    return settingsFromRows(settingsResult.data, providerResult.data as Row | null, model);
  };

  async function attachFoodDishes(logs: FoodLog[]): Promise<FoodLog[]> {
    const ids=[...new Set(logs.flatMap(log=>log.foodDishIds??[]))];
    const result=ids.length?await client.from("food_dishes").select("id,name,food_place_id,food_library_id").in("id",ids):{data:[],error:null};
    fail(result.error,"读取关联菜品");
    const dishes=new Map((result.data as Row[]).map(row=>[Number(row.id),row]));
    const places=new Map<number,{id:number;name:string;branch:string;city:string}>();
    for(const log of logs)if(log.foodPlaceId&&log.foodPlaceName)places.set(log.foodPlaceId,{id:log.foodPlaceId,name:log.foodPlaceName,branch:log.foodPlaceBranch??"",city:log.foodPlaceCity??""});
    const missing=[...new Set(logs.flatMap(log=>log.foodPlaceIds??[]))].filter(id=>!places.has(id));
    if(missing.length){const {data,error}=await client.from("food_places").select("id,name,branch,city").in("id",missing);fail(error,"读取用餐来源");for(const row of data as Row[])places.set(Number(row.id),{id:Number(row.id),name:String(row.name),branch:String(row.branch??""),city:String(row.city??"")});}
    return logs.map(log=>({...log,foodPlaces:(log.foodPlaceIds??[]).flatMap(id=>places.has(id)?[places.get(id)!]:[]),foodDishes:(log.foodDishIds??[]).flatMap(id=>{const row=dishes.get(id);return row?[{id,name:String(row.name),...(row.food_place_id!=null?{foodPlaceId:Number(row.food_place_id)}:{}),...(row.food_library_id!=null?{foodLibraryId:Number(row.food_library_id)}:{})}]:[];})}));
  }
  const repository: EvaOrbitRepository = {
    async listImportantDateCategories() {
      const items: {name:string;color:string|null}[] = [];
      for (let offset=0;;offset+=500) {
        const {data,error}=await client.from("important_date_categories").select("name,color").eq("user_id",userId).order("name").range(offset,offset+499);
        fail(error,"读取日子分类");
        items.push(...(data as Row[]).map(row=>({name:String(row.name),color:row.color ? String(row.color) : null})));
        if(data!.length<500) return items;
      }
    },
    async saveImportantDateCategory(name,color) {const {data,error}=await client.rpc("save_important_date_category",{p_name:name,p_color:color});fail(error,"保存日子分类");return data as {name:string;color:string|null};},
    async listDayMemories(eventId,offset,limit,id){
      const query=client.from("day_memories").select("id,date,payload").eq("user_id",userId).eq("event_id",eventId)
        .order("date",{ascending:false}).order("id",{ascending:false}).range(offset,offset+limit-1);
      const {data,error}=await (id?query.eq("id",id):query);
      fail(error,"读取纪念回忆");
      return (data??[]).map(row=>({...row.payload,id:Number(row.id),date:row.date}));
    },
    async saveDayMemories(eventId,id,entries){
      const rows=entries.map(({date,...payload})=>({date,payload,user_id:userId,event_id:eventId}));
      const query=id===null?client.from("day_memories").insert(rows):
        client.from("day_memories").update(rows[0]).eq("user_id",userId).eq("event_id",eventId).eq("id",id);
      const {data,error}=await query.select("id");
      fail(error,"保存纪念回忆");
      return data?.length===rows.length;
    },
    async deleteDayMemory(eventId,id){
      const {data,error}=await client.from("day_memories").delete().eq("user_id",userId).eq("event_id",eventId).eq("id",id).select("id");
      fail(error,"删除纪念回忆");
      return data?.length===1;
    },
    async getImportantDateBackground(id,version) {const {data,error}=await client.from("important_dates").select("background_image").eq("user_id",userId).eq("id",id).eq("background_image_version",version).maybeSingle();fail(error,"读取日子背景");return data?.background_image?parseDayAsset(data.background_image)?await readDayBackground(userId,String(data.background_image)):String(data.background_image):null;},
    async listImportantDates() {
      const colors=new Map((await repository.listImportantDateCategories()).map(item=>[item.name,item.color]));
      const items = [];
      for (let offset = 0; ; offset += 500) {
        const {data,error} = await client.from("important_dates").select(importantDateColumns.join(",")).eq("user_id",userId).order("id").range(offset,offset+499);
        fail(error,"读取重要日子");
        items.push(...(data as unknown as Row[]).map(row=>importantDateFromRow({...row,category_color:colors.get(String(row.category))??null})));
        if (data!.length < 500) return items;
      }
    },
    async saveImportantDate(id,input) {
      const values={...importantDateToRow(input),...(input.categoryColor!==undefined ? {category_color:input.categoryColor} : {})};
      if(typeof values.background_image==="string"&&configuredR2Store())values.background_image=await storeDayBackground(userId,values.background_image);
      const {data,error}=await client.rpc("save_important_date",{p_id:id,p_input:values});
      if(error?.code==="P0002") return null;
      fail(error,"保存重要日子");return data?importantDateFromRow(data as Row):null;
    },
    async deleteImportantDate(id) {const {data,error}=await client.from("important_dates").delete().eq("id",id).eq("user_id",userId).select("id").maybeSingle();fail(error,"删除重要日子");return Boolean(data);},
    eva: createSupabaseEvaStore(client),
    async deleteInsightReport(id,version,generation){const{error}=await client.rpc('delete_insight_report',{p_report_id:id,p_expected_version:version,p_expected_generation:generation});if(error?.message.includes('INSIGHT_'))throw new ConflictError('日报已更新或不存在，请刷新后再删除。');fail(error,'删除日报');},
    async getInsightVersionForRequest(key){const{data,error}=await client.from('insight_report_versions').select('*').eq('user_id',userId).eq('request_key',key).maybeSingle();fail(error,'读取复盘请求结果');return data?insightVersionFromRow(data):null;},
    async getInsightRunAttempt(input){const{data,error}=await client.from('insight_run_attempts').select('*').eq('user_id',userId).eq('id' in input?'id':'request_key','id' in input?input.id:input.requestKey).maybeSingle();fail(error,'读取复盘执行尝试');return data?insightAttemptFromRow(data):null;},
    async queueInsightRun(date,fingerprint,generation){const{data,error}=await client.rpc('queue_insight_run',{p_date:date,p_fingerprint:fingerprint,p_expected_generation:generation});if(error?.message.includes('INSIGHT_'))throw new ConflictError('执行状态已变化或本轮重试已用尽，请刷新后查看。');fail(error,'请求重新复盘');return insightRunFromRow(data as Row);},
    async getInsightRun(date){const{data,error}=await client.from('insight_runs').select('*').eq('user_id',userId).eq('date',date).maybeSingle();fail(error,'读取日报执行状态');if(!data)return null;const run=insightRunFromRow(data);if(!run.currentAttemptId)return{run,attempt:null};const attempt=await client.from('insight_run_attempts').select('*').eq('user_id',userId).eq('id',run.currentAttemptId).maybeSingle();fail(attempt.error,'读取日报执行输入');return{run,attempt:attempt.data?insightAttemptFromRow(attempt.data):null};},
    async listInsightRuns(){const{data,error}=await client.from('insight_runs').select('*').eq('user_id',userId).order('date',{ascending:false}).limit(50);fail(error,'读取日报执行记录');return(data as Row[]).map(insightRunFromRow);},
    async listInsightRunAttempts(id){const{data,error}=await client.from('insight_run_attempts').select('id,run_id,generation,attempt_number,request_key,status,expected_version,lease_until,started_at,finished_at,error,output_hash').eq('user_id',userId).eq('run_id',id).order('generation',{ascending:false}).order('attempt_number',{ascending:false}).limit(50);fail(error,'读取日报执行历史');return(data as Row[]).map(insightAttemptSummaryFromRow);},
    async claimInsightRun(input){const{data,error}=await client.rpc('claim_insight_run',{p_date:input.date,p_request_key:input.requestKey,p_base:input.base,p_empty:input.empty});if(error?.message.includes('INSIGHT_'))throw new ConflictError('执行请求冲突，请重新读取状态。');fail(error,'获取日报执行租约');const result=data as {run:Row;attempt:Row|null};return{run:insightRunFromRow(result.run),attempt:result.attempt?insightAttemptFromRow(result.attempt):null};},
    async finishInsightRun(id,snapshot,hash){const{data,error}=await client.rpc('finish_insight_run',{p_attempt_id:id,p_snapshot:snapshot,p_output_hash:hash});if(error?.message.includes('INSIGHT_'))throw new ConflictError('执行租约、输入或报告版本已变化，请读取运行状态后重试。');fail(error,'完成 AI 日报');const result=data as {run:Row;report:Row;version:Row;newly_completed:boolean};return{run:insightRunFromRow(result.run),report:insightReportFromRow(result.report),version:insightVersionFromRow(result.version),newlyCompleted:result.newly_completed};},
    async failInsightRun(id,errorMessage,retryable){const{data,error}=await client.rpc('fail_insight_run',{p_attempt_id:id,p_error:errorMessage,p_retryable:retryable});if(error?.message.includes('INSIGHT_'))throw new ConflictError('执行尝试不存在或租约已变化。');fail(error,'记录日报执行失败');return insightRunFromRow(data as Row);},
    async listInsightReports(input){
      let request=client.from('insight_reports').select('*').eq('user_id',userId).eq('period_type',input.periodType).is('deleted_at',null);
      if(input.before)request=request.lt('period_start',input.before);
      const{data,error}=await request.order('period_start',{ascending:false}).limit(50);fail(error,'读取洞察报告');return(data as Row[]).map(insightReportFromRow);
    },
    async getInsightReport(id){const{data,error}=await client.from('insight_reports').select('*').eq('user_id',userId).eq('id',id).maybeSingle();fail(error,'读取洞察报告');return data?insightReportFromRow(data):null;},
    async getInsightReportForDate(date){const{data,error}=await client.from('insight_reports').select('*').eq('user_id',userId).eq('period_type','daily').eq('period_start',date).maybeSingle();fail(error,'读取日报');return data?insightReportFromRow(data):null;},
    async getInsightVersion(id,version){const{data,error}=await client.from('insight_report_versions').select('*').eq('user_id',userId).eq('report_id',id).eq('version',version).maybeSingle();fail(error,'读取洞察版本');return data?insightVersionFromRow(data):null;},
    async listInsightVersions(id,before){let request=client.from('insight_report_versions').select('id,report_id,version,created_at,method:snapshot->>method,agent:snapshot->>agent,revision_note:snapshot->>revisionNote').eq('user_id',userId).eq('report_id',id);if(before)request=request.lt('version',before);const{data,error}=await request.order('version',{ascending:false}).limit(50);fail(error,'读取洞察版本历史');return(data as Row[]).map(row=>({id:String(row.id),reportId:String(row.report_id),version:Number(row.version),createdAt:String(row.created_at),method:row.method as 'rule'|'ai',agent:String(row.agent),revisionNote:String(row.revision_note)}));},
    async saveInsightReport(input){
      const{data,error}=await client.rpc('save_insight_report',{p_date:input.date,p_period_end:input.periodEnd,p_expected_version:input.expectedVersion,p_request_key:input.requestKey,p_request_hash:input.requestHash,p_snapshot:input.snapshot});
      if(error?.message.includes('INSIGHT_'))throw new ConflictError('报告版本或请求内容冲突，请刷新后重试。');
      fail(error,'保存洞察版本');const result=data as {report:Row;version:Row};return{report:insightReportFromRow(result.report),version:insightVersionFromRow(result.version)};
    },
    async setSoftwareLibraryIcon(id,iconPath){const{data,error}=await client.from("software_library").update({icon_path:iconPath}).eq("user_id",userId).eq("id",id).select().maybeSingle();fail(error,"更新软件图标");return data?libraryEntryFromRow(data):null;},
    async listSoftwareLibrary(){
      const rows: Row[]=[];
      for(let offset=0;;offset+=500){
        const {data,error}=await client.from("software_library").select("*").eq("user_id",userId).order("name").order("id").range(offset,offset+499);
        fail(error,"读取软件库");const batch=(data??[]) as Row[];rows.push(...batch);if(batch.length<500)break;
      }
      return rows.map(libraryEntryFromRow);
    },
    async getSoftwareLibraryEntry(id){const{data,error}=await client.from("software_library").select("*").eq("user_id",userId).eq("id",id).maybeSingle();fail(error,"读取软件");return data?libraryEntryFromRow(data):null;},
    async createSoftwareLibraryEntry(input){const{data,error}=await client.from("software_library").insert({...libraryEntryToRow(input),user_id:userId}).select().single();fail(error,"添加软件");return libraryEntryFromRow(data);},
    async updateSoftwareLibraryEntry(id,input){const{data,error}=await client.from("software_library").update(libraryEntryToRow(input)).eq("user_id",userId).eq("id",id).select().maybeSingle();fail(error,"更新软件");return data?libraryEntryFromRow(data):null;},
    async deleteSoftwareLibraryEntry(id){const{data,error}=await client.from("software_library").delete().eq("user_id",userId).eq("id",id).select("id").maybeSingle();fail(error,"删除软件");return Boolean(data);},
    async listTrainingSuggestionExclusions(){
      const rows: import("../types").TrainingSuggestionExclusion[] = [];
      for(let offset=0;;offset+=500){
        const {data,error}=await client.from("training_suggestion_exclusions").select("kind,value").eq("user_id",userId).order("kind").order("value").range(offset,offset+499);
        fail(error,"读取训练历史选项"); rows.push(...data??[]); if(!data || data.length<500)break;
      }
      return rows;
    },
    async setTrainingSuggestionExcluded(input,hidden){
      const result=hidden?await client.from("training_suggestion_exclusions").upsert({...input,user_id:userId},{onConflict:"user_id,kind,value"}):await client.from("training_suggestion_exclusions").delete().eq("user_id",userId).eq("kind",input.kind).eq("value",input.value);
      fail(result.error,"更新训练历史选项");
    },
    async listTrainingLibrary() {
      const items: TrainingLibraryItem[] = [];
      for (let offset=0;;offset+=200) {
        const {data,error} = await client.from("training_library").select("id,payload").eq("user_id",userId).order("kind").order("name_key").order("id").range(offset,offset+199);
        fail(error,"读取训练库");
        items.push(...(data??[]).map(row=>({...row.payload,id:Number(row.id)})));
        if (!data || data.length < 200) return items;
      }
    },
    async saveTrainingLibraryItem(id,item) {
      const row = { kind:item.kind, name_key:trainingLibraryStorageKey(item), payload:item };
      const target = client.from("training_library");
      const {data,error} = await (id===null ? target.insert({...row,user_id:userId}) : target.update(row).eq("user_id",userId).eq("id",id)).select("id,payload").maybeSingle();
      if(error?.code==="23505")throw new ConflictError("训练库中已有同名条目");
      fail(error,"保存训练模板");
      return data ? {...data.payload,id:Number(data.id)} : null;
    },
    async deleteTrainingLibraryItem(id) {
      const {data,error} = await client.from("training_library").delete().eq("user_id",userId).eq("id",id).select("id").maybeSingle();
      fail(error,"删除训练模板");
      return Boolean(data);
    },
    async getTrainingPlan() {
      const { data, error } = await client.from("training_plans").select("*").maybeSingle();
      fail(error, "读取训练计划");
      return data ? trainingPlanFromRow(data) : null;
    },
    async saveTrainingPlan(input) {
      const { data, error } = await client.rpc("save_training_plan", { p_expected_version: input.expectedVersion, p_name: input.name, p_days: input.days, p_current_day_id: input.currentDayId });
      failTrainingPlan(error);
      return trainingPlanFromRow(data as Row);
    },
    async completeTrainingPlan(input) {
      const { data, error } = await client.rpc("complete_training_plan", { p_expected_version: input.expectedVersion, p_day_id: input.dayId, p_request_key: input.requestKey, p_log: input.log, ...(input.workoutLogId === undefined ? {} : { p_workout_log_id: input.workoutLogId }) });
      failTrainingPlan(error);
      const result = data as { plan: Row; log: Row };
      return { plan: trainingPlanFromRow(result.plan), log: trainingLogFromRow(result.log) };
    },
    async pageMemory<K extends MemoryResource>(resource: K, input: MemoryPageInput<K> = {} as MemoryPageInput<K>) {
      const page = prepareMemoryPage(resource, userId, input);
      const request = client.rpc("read_memory_page", {
        p_resource: resource, p_filters: page.filters, p_order: page.order, p_after: page.after, p_limit: page.limit + 1,
      });
      const { data, error } = await (page.signal ? request.abortSignal(page.signal) : request);
      fail(error, "读取 Memory 分页");
      const mappers = { memo: memoFromRow, entity: memoryEntityFromRow,
        fact: (row: Row) => ({ ...memoryFactFromRow(row),
          ...(Array.isArray(row.source_matches) ? { sourceMatches: row.source_matches as MemorySourceMatch[] } : {}) }),
        source: memorySourceFromRow, candidate: memoryFactCandidateFromRow };
      return finishMemoryPage((data as Row[]).map(row => mappers[resource](row)) as MemoryPageItem<K>[], page);
    },
    async countMemorySources() {
      const { count, error } = await client.from("memory_sources").select("id", { count: "exact", head: true }).eq("user_id", userId);
      fail(error, "统计 Memory Sources");
      return count ?? 0;
    },
    async getEchoOverview() {
      const [memos, facts, entities, pending] = await Promise.all([
        client.from("memos").select("*", { count: "exact" }).order("updated_at", { ascending: false }).order("id", { ascending: false }).limit(2),
        client.from("memory_facts").select("*", { count: "exact" }).order("updated_at", { ascending: false }).order("id").limit(2),
        client.from("memory_entities").select("id", { count: "exact", head: true }).neq("status", "merged"),
        client.from("memory_fact_candidates").select("id", { count: "exact", head: true }).eq("status", "pending"),
      ]);
      for (const result of [memos, facts, entities, pending]) fail(result.error, "读取 Echo 概览");
      return {
        memos: (memos.data as Row[]).map(memoFromRow),
        facts: (facts.data as Row[]).map(memoryFactFromRow),
        memoCount: memos.count ?? 0, factCount: facts.count ?? 0,
        entityCount: entities.count ?? 0, pendingCount: pending.count ?? 0,
      };
    },
    async listMemoryEntities(input={}){const limit=Math.min(Math.max(input.limit??100,1),200);if(input.query){const{data,error}=await client.rpc("search_memory_entities",{p_query:input.query,p_entity_type:input.entityType??null,p_status:input.status??null,p_include_merged:input.includeMerged??false,p_limit:limit});fail(error,"搜索 Memory Entities");return(data as Row[]).map(memoryEntityFromRow);}let request=client.from("memory_entities").select("*");if(!input.includeMerged&&!input.status)request=request.neq("status","merged");if(input.status)request=request.eq("status",input.status);if(input.entityType)request=request.eq("entity_type",input.entityType);const{data,error}=await request.order("updated_at",{ascending:false}).order("id").limit(limit);fail(error,"读取 Memory Entities");return(data as Row[]).map(memoryEntityFromRow);},
    async getMemoryEntity(id){const{data,error}=await client.from("memory_entities").select("*").eq("id",id).maybeSingle();fail(error,"读取 Memory Entity");return data?memoryEntityFromRow(data):null;},
    async createMemoryEntity(input){const{data,error}=await client.from("memory_entities").insert({id:input.id,user_id:userId,canonical_name:input.canonicalName,entity_type:input.entityType,aliases:input.aliases,description:input.description,status:input.status}).select().single();fail(error,"创建 Memory Entity");return memoryEntityFromRow(data);},
    async updateMemoryEntity(id,input){const patch=mappedPatch(input,{canonicalName:"canonical_name",entityType:"entity_type",aliases:"aliases",description:"description"});if(!Object.keys(patch).length)return repository.getMemoryEntity(id);const{data,error}=await client.from("memory_entities").update(patch).eq("id",id).neq("status","merged").select().maybeSingle();fail(error,"更新 Memory Entity");return data?memoryEntityFromRow(data):null;},
    async setMemoryEntityArchived(id,archived){const{data,error}=await client.from("memory_entities").update({status:archived?"archived":"active"}).eq("id",id).in("status",["active","archived"]).select().maybeSingle();fail(error,"更新 Memory Entity 状态");return data?memoryEntityFromRow(data):null;},
    async mergeMemoryEntities(sourceId,targetId){const{data,error}=await client.rpc("merge_memory_entities",{p_source_id:sourceId,p_target_id:targetId});fail(error,"合并 Memory Entity");if(!data)return null;const result=data as Record<string,unknown>,entity=await repository.getMemoryEntity(String(result.target_id));return entity?{entity,redirectedFacts:Number(result.redirected_facts),selfLoops:Number(result.self_loops)}:null;},
    async listMemoryFacts(input={}){let request=client.from("memory_facts").select("*");if(input.entityId){const direction=input.direction??"both";request=direction==="in"?request.eq("object_entity_id",input.entityId):direction==="out"?request.eq("subject_entity_id",input.entityId):request.or(`subject_entity_id.eq.${input.entityId},object_entity_id.eq.${input.entityId}`);}if(input.predicate)request=request.eq("predicate",input.predicate);if(input.perspectiveEntityId===null)request=request.is("perspective_entity_id",null);else if(input.perspectiveEntityId)request=request.eq("perspective_entity_id",input.perspectiveEntityId);if(input.status)request=request.eq("status",input.status);if(input.validOn)request=request.or(`valid_from.is.null,valid_from.lte.${input.validOn}`).or(`valid_to.is.null,valid_to.gte.${input.validOn}`);const{data,error}=await request.order("importance",{ascending:false}).order("updated_at",{ascending:false}).order("id").limit(Math.min(Math.max(input.limit??100,1),200));fail(error,"读取 Memory Facts");return(data as Row[]).map(memoryFactFromRow);},
    async getMemoryFact(id){const{data,error}=await client.from("memory_facts").select("*").eq("id",id).maybeSingle();fail(error,"读取 Memory Fact");return data?memoryFactFromRow(data):null;},
    async updateMemoryFact(id,input:MemoryFactPatch){const existing=await repository.getMemoryFact(id);if(!existing)return null;const validFrom=input.validFrom===undefined?existing.validFrom:input.validFrom,validTo=input.validTo===undefined?existing.validTo:input.validTo;if(validFrom&&validTo&&validTo<validFrom)throw new ConflictError("validTo cannot be earlier than validFrom.");const patch=mappedPatch(input,{confidence:"confidence",importance:"importance",validFrom:"valid_from",validTo:"valid_to"});const{data,error}=await client.from("memory_facts").update(patch).eq("id",id).select().maybeSingle();fail(error,"更新 Memory Fact");return data?memoryFactFromRow(data):null;},
    async invalidateMemoryFact(id,reason){const{data,error}=await client.rpc("invalidate_memory_fact",{p_id:id,p_reason:reason});fail(error,"Invalidate Memory Fact");return data?.id?memoryFactFromRow(data):null;},
    async restoreMemoryFact(id){const{data,error}=await client.rpc("restore_memory_fact",{p_fact_id:id});fail(error,"恢复 Memory Fact");return data?repository.getMemoryFact(id):null;},
    async listMemorySources(input={}){let request=client.from("memory_sources").select("*");if(input.factId)request=request.eq("fact_id",input.factId);if(input.sourceResource)request=request.eq("source_resource",input.sourceResource);if(input.sourceRecordId)request=request.eq("source_record_id",input.sourceRecordId);const{data,error}=await request.order("created_at",{ascending:false}).order("id").limit(Math.min(Math.max(input.limit??100,1),200));fail(error,"读取 Memory Sources");return(data as Row[]).map(memorySourceFromRow);},
    async getMemorySource(id){const{data,error}=await client.from("memory_sources").select("*").eq("id",id).maybeSingle();fail(error,"读取 Memory Source");return data?memorySourceFromRow(data):null;},
    async createMemorySource(input){const source=parseMemorySourceDraft(input);const{data,error}=await client.from("memory_sources").insert({id:input.id,user_id:userId,fact_id:input.factId,source_resource:source.sourceResource,source_record_id:source.sourceRecordId,source_url:source.sourceUrl,excerpt:source.excerpt,note:source.note}).select().single();fail(error,"创建 Memory Source");return memorySourceFromRow(data);},
    async updateMemorySource(id,input){const patch=mappedPatch(parseMemorySourcePatch(input),{sourceRecordId:"source_record_id",sourceUrl:"source_url",excerpt:"excerpt",note:"note"});const{data,error}=await client.from("memory_sources").update(patch).eq("id",id).select().maybeSingle();fail(error,"更新 Memory Source");return data?memorySourceFromRow(data):null;},
    async deleteMemorySource(id){const{data,error}=await client.rpc("delete_memory_source",{p_id:id});fail(error,"Delete Memory Source");return Boolean(data);},
    async listMemoryFactCandidates(input={}){let request=client.from("memory_fact_candidates").select("*");if(input.requestId)request=request.eq("request_id",input.requestId);if(input.status)request=request.eq("status",input.status);if(input.proposedBy)request=request.eq("proposed_by",input.proposedBy);if(input.promotedFactId)request=request.eq("promoted_fact_id",input.promotedFactId);const{data,error}=await request.order("created_at",{ascending:false}).order("id").limit(Math.min(Math.max(input.limit??100,1),200));fail(error,"读取 Memory Fact candidates");return(data as Row[]).map(memoryFactCandidateFromRow);},
    async getMemoryFactCandidate(id){const{data,error}=await client.from("memory_fact_candidates").select("*").eq("id",id).maybeSingle();fail(error,"读取 Memory Fact candidate");return data?memoryFactCandidateFromRow(data):null;},
    async submitMemoryFactCandidate(input){const{data,error}=await client.rpc("submit_memory_fact_candidate",{p_id:input.id,p_fact:input.proposedFact,p_sources:input.proposedSources.map(parseMemorySourceDraft),p_proposed_by:input.proposedBy,p_proposer_model:input.proposerModel,p_review_mode:input.reviewMode,p_written_by:input.writtenBy,p_client:input.client,p_request_id:input.requestId});fail(error,"Submit Memory Candidate; retry with the same request_id if the outcome is unknown");return memoryFactCandidateFromRow(data);},
    async promoteMemoryFactCandidate(id,reviewNote,reviewClient){const{data,error}=await client.rpc("review_memory_fact_candidate",{p_id:id,p_action:"promote",p_note:reviewNote,p_client:reviewClient});fail(error,"Promote Memory Candidate");return data?.id?memoryFactCandidateFromRow(data):null;},
    async rejectMemoryFactCandidate(id,reviewNote,reviewClient){const{data,error}=await client.rpc("review_memory_fact_candidate",{p_id:id,p_action:"reject",p_note:reviewNote,p_client:reviewClient});fail(error,"Reject Memory Candidate");return data?.id?memoryFactCandidateFromRow(data):null;},
    async listRelationPeople(input={}){let q=client.from("relation_people").select("*");if(!input.includeArchived)q=q.is("archived_at",null);if(input.birthdayDayId!==undefined)q=q.eq("birthday_day_id",input.birthdayDayId);if(input.relationshipStatus)q=q.eq("relationship_status",input.relationshipStatus);if(input.query){const v=`%${input.query.replace(/[\\%_]/g,"\\$&")}%`;q=q.or(`name.ilike.${postgrestQuoted(v)},nickname.ilike.${postgrestQuoted(v)},relation_label.ilike.${postgrestQuoted(v)}`);}const{data,error}=await q.order("updated_at",{ascending:false}).order("id",{ascending:false});fail(error,"读取人物");return(data as Row[]).map(relationPersonFromRow);},
    async getRelationPerson(id){const{data,error}=await client.from("relation_people").select("*").eq("id",id).maybeSingle();fail(error,"读取人物");return data?relationPersonFromRow(data):null;},
    async createRelationPerson(input){const{data,error}=await client.from("relation_people").insert({user_id:userId,name:input.name,nickname:input.nickname,relation_label:input.relationLabel,closeness_rank:input.closenessRank,relationship_status:input.relationshipStatus,birthday:input.birthday,...(input.birthdayDayId==null?{}:{birthday_day_id:input.birthdayDayId}),likes:input.likes,avoid:input.avoid,note:input.note}).select().single();fail(error,"创建人物");return relationPersonFromRow(data);},
    async updateRelationPerson(id,input){const patch=mappedPatch(input,{name:"name",nickname:"nickname",relationLabel:"relation_label",closenessRank:"closeness_rank",relationshipStatus:"relationship_status",photoPath:"photo_path",photoCrop:"photo_crop",birthday:"birthday",birthdayDayId:"birthday_day_id",likes:"likes",avoid:"avoid",note:"note",archivedAt:"archived_at"});if(!Object.keys(patch).length)return repository.getRelationPerson(id);const{data,error}=await client.from("relation_people").update(patch).eq("id",id).select().maybeSingle();fail(error,"更新人物");return data?relationPersonFromRow(data):null;},
    async listRelationEvents(input={}){let eventIds:number[]|undefined;if(input.personId){const{data:links,error:linkError}=await client.from("relation_event_parties").select("event_id").eq("person_id",input.personId);fail(linkError,"读取人物往来索引");eventIds=(links as Row[]).map(row=>Number(row.event_id));if(!eventIds.length)return[];}let q=client.from("relation_events").select(relationEventSelect);if(eventIds)q=q.in("id",eventIds);if(input.pendingGifts){q=q.eq("gift_tracked",true);if(input.includeMeetingId)q=q.or("gift_sent_on.is.null,gift_meeting_id.eq."+input.includeMeetingId).order("gift_meeting_id",{ascending:false,nullsFirst:false});else q=q.is("gift_sent_on",null);}if(input.from)q=q.gte("occurred_at",input.from);if(input.to)q=q.lt("occurred_at",input.to);if(input.beforeId!==undefined)q=q.lt("id",input.beforeId);else q=q.order("occurred_at",{ascending:false});const{data,error}=await q.order("id",{ascending:false}).limit(Math.min(Math.max(input.limit??200,1),500));fail(error,"读取人情往来");return(data as Row[]).map(relationEventFromRow);},
    async getRelationEvent(id){const{data,error}=await client.from("relation_events").select(relationEventSelect).eq("id",id).maybeSingle();fail(error,"读取人情往来");if(!data)return null;const result=relationEventFromRow(data);if(result.eventType==="interaction"&&result.isInPerson){const{data:gifts,error:giftError}=await client.from("relation_events").select("id").eq("gift_meeting_id",id).order("id");fail(giftError,"读取见面送出的礼物");result.sentGiftIds=(gifts as Row[]).map(gift=>Number(gift.id));}return result;},
    async createRelationEvent(input){const{data,error}=await client.rpc(input.courtesies===undefined?"save_relation_event":"save_relation_courtesies",{p_event_id:null,p_payload:input});fail(error,"创建人情往来");return(await repository.getRelationEvent(Number(data)))!;},
    async updateRelationEvent(id,input){const{data,error}=await client.rpc(input.courtesies===undefined?"save_relation_event":"save_relation_courtesies",{p_event_id:id,p_payload:input});fail(error,"更新人情往来");return data?repository.getRelationEvent(Number(data)):null;},
    async deleteRelationEvent(id){const{data,error}=await client.from("relation_events").delete().eq("id",id).select("id").maybeSingle();fail(error,"删除人情往来");return Boolean(data);},
    async listPersonMemoryNotes(personId,page){let q=client.from("person_memory_notes").select("*").eq("person_id",personId);if(page)q=q.lt("id",page.beforeId).order("id",{ascending:false}).limit(Math.min(Math.max(page.limit,1),500));else q=q.order("created_at",{ascending:false}).order("id",{ascending:false});const{data,error}=await q;fail(error,"读取记忆碎片");return(data as Row[]).map(memoryNoteFromRow);},
    async getPersonMemoryNote(id){const{data,error}=await client.from("person_memory_notes").select("*").eq("id",id).maybeSingle();fail(error,"读取记忆碎片");return data?memoryNoteFromRow(data):null;},
    async createPersonMemoryNote(personId,content){const{data,error}=await client.from("person_memory_notes").insert({user_id:userId,person_id:personId,content}).select().single();fail(error,"创建记忆碎片");return memoryNoteFromRow(data);},
    async updatePersonMemoryNote(id,content){const{data,error}=await client.from("person_memory_notes").update({content}).eq("id",id).select().maybeSingle();fail(error,"更新记忆碎片");return data?memoryNoteFromRow(data):null;},
    async deletePersonMemoryNote(id){const{data,error}=await client.from("person_memory_notes").delete().eq("id",id).select("id").maybeSingle();fail(error,"删除记忆碎片");return Boolean(data);},
    async listTasks(filter: TaskFilter = "all", dueDate?: string, completedRange?: { from: string; to: string }, includeOverdue = false) {
      let query = client.from("tasks").select("*");
      if (dueDate) query = query.or([
        `due_date.eq.${dueDate}`,
        includeOverdue && `and(completed.eq.false,due_date.lt.${dueDate})`,
        completedRange && `and(completed.eq.true,completed_on.eq.${dueDate}),and(completed.eq.true,completed_on.is.null,completed_at.gte.${completedRange.from},completed_at.lt.${completedRange.to})`,
      ].filter(Boolean).join(","));
      if (filter === "open") query = query.eq("completed", false);
      if (filter === "done") query = query.eq("completed", true);
      query = query.order("completed").order("due_date", { ascending: true, nullsFirst: false }).order("created_at", { ascending: false }).order("id");
      const rows: Row[] = [];
      for (let offset = 0; ; offset += 500) {
        const { data, error } = await (includeOverdue ? query.range(offset, offset + 499) : query);
        fail(error, "读取任务");
        const page = data as Row[];
        rows.push(...page);
        if (!includeOverdue || page.length < 500) break;
      }
      const priority = { high: 0, medium: 1, low: 2 };
      return rows.map(taskFromRow).sort((a, b) => Number(a.completed) - Number(b.completed) || priority[a.priority] - priority[b.priority]);
    },
    async getTask(id) {
      const { data, error } = await client.from("tasks").select("*").eq("id", id).maybeSingle();
      fail(error, "读取任务"); return data ? taskFromRow(data) : null;
    },
    async createTask(input: NewTask) {
      const { data, error } = await client.from("tasks").insert({ user_id: userId, title: input.title, notes: input.notes, due_date: input.dueDate, due_time: input.dueTime, priority: input.priority, tags: input.tags }).select().single();
      fail(error, "创建任务"); return taskFromRow(data);
    },
    async updateTask(id, input) {
      const map: Record<string, string> = { title: "title", notes: "notes", completed: "completed", completedAt:"completed_at", completedOn:"completed_on", dueDate: "due_date", dueTime: "due_time", reminderId: "reminder_id", priority: "priority", tags: "tags" };
      const patch = Object.fromEntries(Object.entries(map).filter(([key]) => input[key] !== undefined).map(([key, column]) => [column, input[key]]));
      if (!Object.keys(patch).length) return repository.getTask(id);
      let query=client.from("tasks").update(patch).eq("id",id);
      if(input.completedOn!==undefined&&input.completed===undefined)query=query.eq("completed",true);
      const { data, error } = await query.select().maybeSingle();
      fail(error, "更新任务"); return data ? taskFromRow(data) : null;
    },
    async deleteTask(id) {
      const { data, error } = await client.from("tasks").delete().eq("id", id).select("id").maybeSingle();
      fail(error, "删除任务"); return Boolean(data);
    },
    async listTaskReminders(taskId) { const {data,error}=await client.from("task_reminders").select("*").eq("task_id",taskId).order("id"); fail(error,"读取任务提醒"); return (data as Row[]).map(taskReminderFromRow); },
    async getTaskReminder(id) { const {data,error}=await client.from("task_reminders").select("*").eq("id",id).maybeSingle(); fail(error,"读取任务提醒"); return data?taskReminderFromRow(data):null; },
    async createTaskReminder(input) { const {data,error}=await client.from("task_reminders").insert({user_id:userId,task_id:input.taskId,reminder_id:input.reminderId,trigger_type:input.triggerType,absolute_date:input.absoluteDate,absolute_time:input.absoluteTime,relative_to:input.relativeTo,offset_minutes:input.offsetMinutes,timezone:input.timezone,repeat_while_overdue:input.repeatWhileOverdue,delivery_channel:input.deliveryChannel??"pwa"}).select().single(); fail(error,"创建任务提醒"); return taskReminderFromRow(data); },
    async updateTaskReminder(id,input) { return catUpdate("task_reminders",id,input,{reminderId:"reminder_id",triggerType:"trigger_type",absoluteDate:"absolute_date",absoluteTime:"absolute_time",relativeTo:"relative_to",offsetMinutes:"offset_minutes",timezone:"timezone",repeatWhileOverdue:"repeat_while_overdue",deliveryChannel:"delivery_channel"},taskReminderFromRow); },
    async deleteTaskReminder(id) { const {data,error}=await client.from("task_reminders").delete().eq("id",id).select("id").maybeSingle(); fail(error,"删除任务提醒"); return Boolean(data); },
    async listCalendarEvents(input={}) {
      let query=client.from("calendar_events").select("*");
      if(input.query)query=query.or(`title.ilike.%${foodLibrarySearchValue(input.query)}%,notes.ilike.%${foodLibrarySearchValue(input.query)}%,location.ilike.%${foodLibrarySearchValue(input.query)}%`);
      if(input.from)query=query.gte("end_at",input.from);
      if(input.to)query=query.lte("start_at",input.to);
      if(input.status)query=query.eq("status",input.status);
      if(input.afterId!==undefined)query=query.gt("id",input.afterId);else query=query.order("start_at");
      const {data,error}=await query.order("id").limit(Math.min(Math.max(input.limit??200,1),500));
      fail(error,"读取日历事件");
      const records = (data as Row[]).map(calendarEventFromRow);
      if (!records.length) return records;
      const preferences = await client.from("eventkit_preferences").select("preferences").eq("user_id",userId).maybeSingle();
      fail(preferences.error,"读取日历来源配色");
      if (!preferences.data) return records;
      const sources = parseEventKitPreferences(preferences.data.preferences).sources.filter(source => source.kind === "calendar");
      if (!sources.length) return records;
      const bindings: CalendarColorBinding[] = [];
      let cursor = 0;
      for (;;) {
        const page = await client.from("eventkit_links").select("id,eo_id,calendar_identifier,source_identifier,last_synced_at").eq("user_id",userId).eq("entity_type","calendar_event").in("eo_id",records.map(record => record.id)).gt("id",cursor).order("id").limit(500);
        fail(page.error,"读取日历来源关联");
        if (!page.data?.length) break;
        bindings.push(...page.data);
        cursor = Number(page.data[page.data.length - 1].id);
      }
      return colorCalendarRecords(records,bindings,sources);
    },
    async getCalendarEvent(id) { const{data,error}=await client.from("calendar_events").select("*").eq("id",id).maybeSingle();fail(error,"读取日历事件");return data?calendarEventFromRow(data):null;},
    async createCalendarEvent(input:NewCalendarEvent) { const{data,error}=await client.from("calendar_events").insert({user_id:userId,title:input.title,notes:input.notes,start_at:input.startAt,end_at:input.endAt,is_all_day:input.isAllDay,timezone:input.timezone,location:input.location,status:input.status}).select().single();fail(error,"创建日历事件");return calendarEventFromRow(data);},
    async updateCalendarEvent(id,input) { const patch=mappedPatch(input,{title:"title",notes:"notes",startAt:"start_at",endAt:"end_at",isAllDay:"is_all_day",timezone:"timezone",location:"location",status:"status"});if(!Object.keys(patch).length)return repository.getCalendarEvent(id);const{data,error}=await client.from("calendar_events").update(patch).eq("id",id).select().maybeSingle();fail(error,"更新日历事件");return data?calendarEventFromRow(data):null;},
    async deleteCalendarEvent(id) { const{data,error}=await client.from("calendar_events").delete().eq("id",id).select("id").maybeSingle();fail(error,"删除日历事件");return Boolean(data);},
    async listMemories(query = "", category = "") {
      let request = client.from("memories").select("*");
      if (query) request = request.ilike("search_text", `%${query.replace(/[\\%_]/g, "\\$&")}%`);
      if (category) request = request.eq("category", category);
      const { data, error } = await request.order("updated_at", { ascending: false }).order("id", { ascending: false });
      fail(error, "读取记忆"); return (data as Row[]).map(memoryFromRow);
    },
    async getMemory(id) {
      const { data, error } = await client.from("memories").select("*").eq("id", id).maybeSingle();
      fail(error, "读取记忆"); return data ? memoryFromRow(data) : null;
    },
    async createMemory(input) {
      const { data, error } = await client.from("memories").insert({ user_id: userId, ...input }).select().single();
      fail(error, "创建记忆"); return memoryFromRow(data);
    },
    async updateMemory(id, input) {
      const patch = Object.fromEntries(["title", "content", "category"].filter((key) => input[key] !== undefined).map((key) => [key, input[key]]));
      if (!Object.keys(patch).length) return repository.getMemory(id);
      const { data, error } = await client.from("memories").update(patch).eq("id", id).select().maybeSingle();
      fail(error, "更新记忆"); return data ? memoryFromRow(data) : null;
    },
    async deleteMemory(id) {
      const { data, error } = await client.from("memories").delete().eq("id", id).select("id").maybeSingle();
      fail(error, "删除记忆"); return Boolean(data);
    },
    async getDashboardSummary() {
      const [tasks, memories] = await Promise.all([repository.listTasks(), repository.listMemories()]);
      const today = new Date().toLocaleDateString("en-CA");
      return {
        openTasks: tasks.filter((task) => !task.completed).length,
        dueToday: tasks.filter((task) => !task.completed && task.dueDate === today).length,
        memories: memories.length,
        recentTasks: [...tasks].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 4),
        recentMemories: memories.slice(0, 3),
      };
    },
    async getNavigationOrder() {
      const { data, error } = await client.from("ui_preferences").select("navigation_order").eq("user_id", userId).maybeSingle();
      fail(error, "Read navigation order");
      return normalizeNavigationOrder(data?.navigation_order);
    },
    async updateNavigationOrder(order) {
      const { data, error } = await client.from("ui_preferences").upsert({ user_id: userId, navigation_order: normalizeNavigationOrder(order) }, { onConflict: "user_id" }).select("navigation_order").single();
      fail(error, "Save navigation order");
      if (!data) throw new Error("Save navigation order failed");
      return normalizeNavigationOrder(data.navigation_order);
    },
    async getUiPreferences() {
      const { data, error } = await client.from("ui_preferences").select("*").maybeSingle();
      fail(error, "Read UI preferences");
      return { homeModuleOrder: normalizeHomeModuleOrder(data?.home_module_order), appearanceMode: normalizeAppearanceMode(data?.appearance_mode), uiLanguage: normalizeUiLanguage(data?.ui_language), chineseFont: normalizeChineseFont(data?.chinese_font), englishFont: normalizeEnglishFont(data?.english_font), updatedAt: data?.updated_at ? String(data.updated_at) : "" };
    },
    async getLifeDayStart() {
      const { data, error } = await client.from("ui_preferences").select("life_day_start").eq("user_id", userId).maybeSingle();
      fail(error, "读取生活日设置");
      return data?.life_day_start ? String(data.life_day_start) : "06:00";
    },
    async listSleepSamples({ from, to }) {
      const rows: SleepSample[] = [];
      // Use the repository client so browser and OAuth/MCP requests share the same owner scope.
      for (let offset = 0; ; offset += 500) {
        const { data, error } = await client.from("healthkit_read_samples")
          .select("sample_id,start_at,end_at,time_zone,time_zone_source,stage,source_bundle,source_name,sync_identifier,sync_version,installation_id")
          .eq("user_id", userId).eq("metric", "sleep").eq("deleted", false).lt("start_at", to).gt("end_at", from)
          .order("sample_id").order("installation_id").range(offset, offset + 499);
        if (error?.code === "42P01" || error?.code === "PGRST205") return [];
        fail(error, "读取 Apple Health 睡眠");
        rows.push(...(data ?? []).map(row => ({
          sampleId: String(row.sample_id), startAt: String(row.start_at), endAt: String(row.end_at),
          timeZone: String(row.time_zone), timeZoneSource: row.time_zone_source as SleepSample["timeZoneSource"],
          stage: Number(row.stage), sourceBundle: String(row.source_bundle ?? ""), sourceName: String(row.source_name ?? "Apple Health"),
          ...(row.sync_identifier ? { syncIdentifier: String(row.sync_identifier) } : {}), ...(row.sync_version ? { syncVersion: Number(row.sync_version) } : {}),
        })));
        if (!data || data.length < 500) return rows;
      }
    },
    async updateLifeDayStart(time) {
      const { error } = await client.from("ui_preferences").upsert({ user_id: userId, life_day_start: time }, { onConflict: "user_id" });
      fail(error, "保存生活日设置");
    },
    async getTimelineAssociation() {
      const { data, error } = await client.from("ui_preferences").select("timeline_association").eq("user_id", userId).maybeSingle();
      fail(error, "读取 Timeline 关联规则");
      return data ? parseTimelineAssociation(data.timeline_association) : defaultTimelineAssociation();
    },
    async updateTimelineAssociation(input) {
      const next = { ...parseTimelineAssociation(input), revision: input.revision + 1 };
      const initialized = await client.from("ui_preferences").upsert({ user_id: userId }, { onConflict: "user_id", ignoreDuplicates: true });
      fail(initialized.error, "初始化 Timeline 关联规则");
      const { data, error } = await client.from("ui_preferences").update({ timeline_association: next }).eq("user_id", userId).eq("timeline_association->>revision", String(input.revision)).select("timeline_association").maybeSingle();
      fail(error, "保存 Timeline 关联规则");
      if (!data) throw new ConflictError("关联规则已在其他页面更新，请刷新后重试");
      return parseTimelineAssociation(data.timeline_association);
    },
    async getCalendarInterpretation() {
      const { data, error } = await client.from("ui_preferences").select("calendar_interpretation").eq("user_id", userId).maybeSingle();
      fail(error, "读取日历解读");
      return data ? parseCalendarInterpretation(data.calendar_interpretation) : defaultCalendarInterpretation();
    },
    async updateCalendarInterpretation(input) {
      const next = { ...parseCalendarInterpretation(input), revision: input.revision + 1 };
      const initialized = await client.from("ui_preferences").upsert({ user_id: userId }, { onConflict: "user_id", ignoreDuplicates: true });
      fail(initialized.error, "初始化日历解读");
      const { data, error } = await client.from("ui_preferences").update({ calendar_interpretation: next }).eq("user_id", userId).eq("calendar_interpretation->>revision", String(input.revision)).select("calendar_interpretation").maybeSingle();
      fail(error, "保存日历解读");
      if (!data) throw new ConflictError("解读规则已在其他页面更新，请刷新后重试");
      return parseCalendarInterpretation(data.calendar_interpretation);
    },
    async updateHomeModuleOrder(order: HomeModuleId[]) {
      const { data, error } = await client.from("ui_preferences").upsert({ user_id: userId, home_module_order: normalizeHomeModuleOrder(order) }, { onConflict: "user_id" }).select("*").single();
      fail(error, "Save home module order");
      if (!data) throw new Error("Save home module order failed");
      return { homeModuleOrder: normalizeHomeModuleOrder(data.home_module_order), appearanceMode: normalizeAppearanceMode(data.appearance_mode), uiLanguage: normalizeUiLanguage(data.ui_language), chineseFont: normalizeChineseFont(data.chinese_font), englishFont: normalizeEnglishFont(data.english_font), updatedAt: String(data.updated_at) };
    },
    async updateAppearancePreferences(input) {
      const values = { user_id: userId, appearance_mode: input.appearanceMode, ui_language: input.uiLanguage, chinese_font: input.chineseFont, english_font: englishFontStorageKey(input.englishFont) };
      const { data, error } = await client.from("ui_preferences").upsert(values, { onConflict: "user_id" }).select("*").single();
      fail(error, "Save appearance preferences");
      if (!data) throw new Error("Save appearance preferences failed");
      return { homeModuleOrder: normalizeHomeModuleOrder(data.home_module_order), appearanceMode: normalizeAppearanceMode(data.appearance_mode), uiLanguage: normalizeUiLanguage(data.ui_language), chineseFont: normalizeChineseFont(data.chinese_font), englishFont: normalizeEnglishFont(data.english_font), updatedAt: String(data.updated_at) };
    },
    async getAiSettings() {
      return runtimeSettings();
    },
    async updateAiSettings(input: AiSettingsInput) {
      const values: Row = {
        user_id: userId, temperature: input.temperature, system_prompt: input.systemPrompt,
        response_length: input.responseLength, initiative: input.initiative, allow_suggestions: input.allowSuggestions,
        allow_teasing: input.allowTeasing, include_tasks: input.includeTasks, include_memories: input.includeMemories,
        allow_write_actions: input.allowWriteActions,
        user_display_name: input.userDisplayName, user_avatar_type: input.userAvatarType, user_avatar_value: input.userAvatarValue,
        assistant_display_name: input.assistantDisplayName, assistant_avatar_type: input.assistantAvatarType, assistant_avatar_value: input.assistantAvatarValue,
        show_user_name: input.showUserName, show_assistant_name: input.showAssistantName, show_avatars: input.showAvatars,
      };
      const { error } = await client.from("ai_settings").upsert(values, { onConflict: "user_id" });
      fail(error, "保存 AI 设置");
      return runtimeSettings();
    },
    async updateChatPreferences(input) {
      const { error } = await client.from("ai_settings").upsert({
        user_id: userId,
        user_display_name: input.userDisplayName, user_avatar_type: input.userAvatarType, user_avatar_value: input.userAvatarValue,
        assistant_display_name: input.assistantDisplayName, assistant_avatar_type: input.assistantAvatarType, assistant_avatar_value: input.assistantAvatarValue,
        show_user_name: input.showUserName, show_assistant_name: input.showAssistantName, show_avatars: input.showAvatars,
      }, { onConflict: "user_id" });
      fail(error, "保存对话身份");
      return runtimeSettings();
    },
    async getAiRuntimeSettings(modelConfigId) { return runtimeSettings(modelConfigId ?? null); },
    async listAiProviders() {
      const [{ data: providers, error: providerError }, { data: models, error: modelError }] = await Promise.all([
        client.from("ai_providers").select("*").order("enabled", { ascending: false }).order("updated_at", { ascending: false }),
        client.from("ai_model_configs").select("*").order("is_default", { ascending: false }).order("display_name"),
      ]);
      fail(providerError, "读取 Providers"); fail(modelError, "读取模型配置");
      const parsedModels = (models as Row[]).map(modelFromRow);
      return (providers as Row[]).map((row) => providerFromRow(row, parsedModels.filter((model) => model.providerId === Number(row.id))));
    },
    async getAiProvider(id) {
      const { data, error } = await client.from("ai_providers").select("*").eq("id", id).maybeSingle();
      fail(error, "读取 Provider"); return data ? internalProviderFromRow(data) : null;
    },
    async createAiProvider(input: AiProviderInput) {
      const encrypted = input.apiKey ? encryptAiApiKey(input.apiKey) : { ciphertext: null, iv: null, authTag: null };
      const { data, error } = await client.from("ai_providers").insert({ user_id:userId,name:input.name,provider_type:input.providerType,base_url:input.baseUrl,enabled:input.enabled,api_key_ciphertext:encrypted.ciphertext,api_key_iv:encrypted.iv,api_key_auth_tag:encrypted.authTag }).select().single();
      fail(error, "创建 Provider"); return providerFromRow(data);
    },
    async updateAiProvider(id, input: AiProviderInput) {
      const current = await repository.getAiProvider(id); if (!current) return null;
      if (!input.enabled) {
        const { count, error } = await client.from("ai_model_configs").select("id", { count:"exact", head:true }).eq("provider_id", id).eq("is_default", true);
        fail(error, "检查默认模型"); if (count) throw new ConflictError("这个 Provider 正在承载全局默认模型，请先更换默认模型");
      }
      const secret = input.clearApiKey ? {api_key_ciphertext:null,api_key_iv:null,api_key_auth_tag:null} : input.apiKey !== undefined ? (()=>{const encrypted=encryptAiApiKey(input.apiKey!);return{api_key_ciphertext:encrypted.ciphertext,api_key_iv:encrypted.iv,api_key_auth_tag:encrypted.authTag};})() : {};
      const { data, error } = await client.from("ai_providers").update({name:input.name,provider_type:input.providerType,base_url:input.baseUrl,enabled:input.enabled,...secret}).eq("id",id).select().maybeSingle();
      fail(error,"保存 Provider"); return data ? providerFromRow(data,(await repository.listAiProviders()).find((provider)=>provider.id===id)?.models ?? []) : null;
    },
    async deleteAiProvider(id) {
      const [{count:sessions,error:sessionError},{count:messages,error:messageError},{count:defaults,error:defaultError}] = await Promise.all([
        client.from("chat_sessions").select("id",{count:"exact",head:true}).eq("provider_id",id),
        client.from("chat_messages").select("id",{count:"exact",head:true}).eq("provider_id",id),
        client.from("ai_model_configs").select("id",{count:"exact",head:true}).eq("provider_id",id).eq("is_default",true),
      ]); fail(sessionError,"检查会话引用");fail(messageError,"检查消息引用");fail(defaultError,"检查默认模型");
      if(defaults)throw new ConflictError("这个 Provider 正在承载全局默认模型，请先把另一个模型设为默认");
      if ((sessions??0)+(messages??0)>0) throw new ConflictError(`这个 Provider 仍被 ${(sessions??0)+(messages??0)} 条会话或消息使用，不能删除；可以先停用`);
      const {data,error}=await client.from("ai_providers").delete().eq("id",id).select("id").maybeSingle();fail(error,"删除 Provider");return Boolean(data);
    },
    async createAiModelConfig(providerId, input: AiModelConfigInput) {
      const providers=await repository.listAiProviders(); const provider=providers.find((item)=>item.id===providerId); if(!provider) throw new ConflictError("Provider 不存在");
      const makeDefault=input.isDefault || (!providers.some((item)=>item.models.some((model)=>model.isDefault)) && input.enabled && provider.enabled);
      const {data,error}=await client.from("ai_model_configs").insert({user_id:userId,provider_id:providerId,model_id:input.modelId,display_name:input.displayName,enabled:input.enabled,is_default:false,capabilities:input.capabilities}).select().single();fail(error,"添加模型");
      if(makeDefault){const{error:defaultError}=await client.rpc("set_ai_default_model",{p_model_id:Number(data.id)});fail(defaultError,"设置默认模型");data.is_default=true;}
      return modelFromRow(data);
    },
    async updateAiModelConfig(id, input: AiModelConfigInput) {
      const {data:current,error:currentError}=await client.from("ai_model_configs").select("*").eq("id",id).maybeSingle();fail(currentError,"读取模型配置");if(!current)return null;
      if(Boolean(current.is_default)&&(!input.isDefault||!input.enabled)) throw new ConflictError("请先把另一个已启用模型设为全局默认，再停用或取消当前默认模型");
      if(input.isDefault){const provider=await repository.getAiProvider(Number(current.provider_id));if(!provider?.enabled||!input.enabled)throw new ConflictError("只有已启用 Provider 下的已启用模型可以设为默认");const{error}=await client.rpc("set_ai_default_model",{p_model_id:id});fail(error,"更新默认模型");}
      const{data,error}=await client.from("ai_model_configs").update({model_id:input.modelId,display_name:input.displayName,enabled:input.enabled,is_default:input.isDefault,capabilities:input.capabilities}).eq("id",id).select().maybeSingle();fail(error,"保存模型");return data?modelFromRow(data):null;
    },
    async deleteAiModelConfig(id) {
      const [{count:sessions,error:sessionError},{count:messages,error:messageError},{data:current,error:currentError}] = await Promise.all([client.from("chat_sessions").select("id",{count:"exact",head:true}).eq("model_config_id",id),client.from("chat_messages").select("id",{count:"exact",head:true}).eq("model_config_id",id),client.from("ai_model_configs").select("is_default").eq("id",id).maybeSingle()]);fail(sessionError,"检查会话引用");fail(messageError,"检查消息引用");fail(currentError,"读取模型配置");if(!current)return false;if(current.is_default)throw new ConflictError("这是全局默认模型，请先把另一个模型设为默认");if((sessions??0)+(messages??0)>0)throw new ConflictError(`这个模型仍被 ${(sessions??0)+(messages??0)} 条会话或消息使用，不能删除；可以先停用`);
      const{data,error}=await client.from("ai_model_configs").delete().eq("id",id).select("id,is_default").maybeSingle();fail(error,"删除模型");
      if(data?.is_default){const{data:replacement,error:replacementError}=await client.from("ai_model_configs").select("id,ai_providers!inner(enabled)").eq("enabled",true).eq("ai_providers.enabled",true).order("id").limit(1).maybeSingle();fail(replacementError,"选择默认模型");if(replacement)await client.from("ai_model_configs").update({is_default:true}).eq("id",replacement.id);}
      return Boolean(data);
    },
    async listChatSessions() {
      const { data, error } = await client.from("chat_sessions").select("*,ai_providers(name),ai_model_configs(display_name)").order("updated_at", { ascending: false }).order("id", { ascending: false });
      fail(error, "读取会话"); return Promise.all((data as Row[]).map((row) => oneSession(client, row)));
    },
    async getChatSession(id) {
      const { data, error } = await client.from("chat_sessions").select("*,ai_providers(name),ai_model_configs(display_name)").eq("id", id).maybeSingle();
      fail(error, "读取会话"); return data ? oneSession(client, data) : null;
    },
    async createChatSession(title = "New conversation", requestedModelConfigId) {
      const {data:model,error:modelError}=requestedModelConfigId
        ? await client.from("ai_model_configs").select("*").eq("id",requestedModelConfigId).maybeSingle()
        : await client.from("ai_model_configs").select("*").eq("is_default",true).maybeSingle();
      fail(modelError,"读取默认模型");if(requestedModelConfigId&&(!model||!model.enabled))throw new ConflictError("选择的模型不存在或已停用");
      if(model){const{data:provider,error:providerError}=await client.from("ai_providers").select("enabled").eq("id",model.provider_id).maybeSingle();fail(providerError,"读取 Provider");if(!provider?.enabled)throw new ConflictError("这个模型所属的 Provider 已停用");}
      const { data, error } = await client.from("chat_sessions").insert({ user_id: userId, title, provider_id:model?.provider_id??null,model_config_id:model?.id??null,model:model?.model_id??null }).select("*,ai_providers(name),ai_model_configs(display_name)").single();
      fail(error, "创建会话"); return sessionFromRow(data);
    },
    async updateChatSession(id, input) {
      const patch:Row={};if(input.title!==undefined)patch.title=input.title;
      if(input.modelConfigId!==undefined){const{data:model,error:modelError}=await client.from("ai_model_configs").select("*,ai_providers(enabled)").eq("id",input.modelConfigId).maybeSingle();fail(modelError,"读取模型配置");const provider=model?.ai_providers as Row|undefined;if(!model||!model.enabled||!provider?.enabled)throw new ConflictError("选择的模型不存在或已停用");patch.provider_id=model.provider_id;patch.model_config_id=model.id;patch.model=model.model_id;}
      const { data, error } = await client.from("chat_sessions").update(patch).eq("id", id).select("*,ai_providers(name),ai_model_configs(display_name)").maybeSingle();
      fail(error, "更新会话"); return data ? oneSession(client, data) : null;
    },
    async deleteChatSession(id) {
      const { data, error } = await client.from("chat_sessions").delete().eq("id", id).select("id").maybeSingle();
      fail(error, "删除会话"); return Boolean(data);
    },
    async listChatMessages(sessionId) {
      const { data, error } = await client.from("chat_messages").select("*").eq("session_id", sessionId).order("id");
      fail(error, "读取消息"); return (data as Row[]).map(messageFromRow);
    },
    async addChatMessage(sessionId, role, content, model = null, providerId = null, modelConfigId = null) {
      const { data, error } = await client.from("chat_messages").insert({ user_id: userId, session_id: sessionId, role, content, model, provider_id:providerId, model_config_id:modelConfigId }).select().single();
      fail(error, "保存消息");
      const sessionPatch = model ? { model } : { updated_at: new Date().toISOString() };
      const { error: sessionError } = await client.from("chat_sessions").update(sessionPatch).eq("id", sessionId);
      fail(sessionError, "更新会话"); return messageFromRow(data);
    },
    async listInbox(status = "inbox") {
      let request = client.from("inbox_items").select("*");
      if (agent?.inboxClientId) request = request.eq("agent_client_id", agent.inboxClientId);
      if (status !== "all") request = request.eq("status", status);
      const { data, error } = await request.order("created_at", { ascending: false }).order("id", { ascending: false }); fail(error,"读取 Inbox"); return (data as Row[]).map(inboxFromRow);
    },
    async getInboxItem(id) {
      let query = client.from("inbox_items").select("*").eq("id",id);
      if (agent?.inboxClientId) query = query.eq("agent_client_id",agent.inboxClientId);
      const {data,error}=await query.maybeSingle();fail(error,"读取 Inbox");return data?inboxFromRow(data):null; },
    async createInboxItem(input) {
      if (agent) {
        const {data,error}=await client.rpc("evaorbit_agent_capture", { p_content:input.content,p_request_id:agent.requestId ?? null });
        if (error?.code === "23505") throw new ConflictError("This request_id was already used with different Inbox content.");
        fail(error,"写入 Inbox");
        if (!data?.id) throw new ConflictError("The Inbox record for this request was removed.");
        return inboxFromRow(data);
      }
      const {data,error}=await client.from("inbox_items").insert({user_id:userId,content:input.content,source:input.source}).select().single();fail(error,"写入 Inbox");return inboxFromRow(data); },
    async updateInboxItem(id,input) { const patch=mappedPatch(input,{content:"content",status:"status",processedAt:"processed_at",convertedType:"converted_type",convertedId:"converted_id"});if(!Object.keys(patch).length)return repository.getInboxItem(id);let query=client.from("inbox_items").update(patch).eq("id",id);
      if(agent?.inboxClientId)query=query.eq("agent_client_id",agent.inboxClientId);
      const{data,error}=await query.select().maybeSingle();fail(error,"更新 Inbox");return data?inboxFromRow(data):null; },
    async deleteInboxItem(id){const{data,error}=await client.from("inbox_items").delete().eq("id",id).select("id").maybeSingle();fail(error,"删除 Inbox");return Boolean(data);},
    async listFoodLogs(input={}) { let request=client.from("food_logs").select("*,food_places(name,branch,city,location,address),food_dishes(name),meal_drink:drink_logs!food_logs_meal_drink_fkey(id,name,custom_name,consumed_volume_ml,estimated_kcal)");if(input.query){const pattern=postgrestQuoted(`%${input.query.replace(/[\\%_]/g,"\\$&")}%`);request=request.or(`search_text.ilike.${pattern}`);}if(input.mealType)request=request.eq("meal_type",input.mealType);if(input.from)request=request.gte("occurred_at",input.from);if(input.to)request=request.lt("occurred_at",input.to);if(input.foodPlaceId)request=request.contains("food_place_ids",[input.foodPlaceId]);if(input.foodDishId)request=request.contains("food_dish_ids",[input.foodDishId]);const limit=Math.min(Math.max(input.limit??500,1),500);const{data,error}=await request.order("occurred_at",{ascending:false}).order("id",{ascending:false}).limit(limit);fail(error,"读取饮食记录");return attachFoodDishes((data as Row[]).map(foodFromRow));},
    async getFoodLog(id){const{data,error}=await client.from("food_logs").select("*,food_places(name,branch,city,location,address),food_dishes(name),meal_drink:drink_logs!food_logs_meal_drink_fkey(id,name,custom_name,consumed_volume_ml,estimated_kcal)").eq("id",id).maybeSingle();fail(error,"读取饮食记录");return data?(await attachFoodDishes([foodFromRow(data)]))[0]:null;},
    async createFoodLog(input,drink){const food={user_id:userId,occurred_at:input.occurredAt,occurred_has_explicit_time:input.occurredHasExplicitTime??true,meal_type:input.mealType,title:input.title,description:input.description,scene:input.scene,rating:input.rating,estimated_kcal:input.estimatedKcal,kcal_min:input.kcalMin,kcal_max:input.kcalMax,confidence:input.confidence,image_url:input.imageUrl,attachment_id:input.attachmentId,food_library_id:input.foodLibraryId??null,food_library_items:input.foodLibraryItems??[],food_kcal_mode:input.foodKcalMode??"manual",consumed_weight_g:input.consumedWeightG??null,food_place_id:input.foodPlaceId,food_dish_id:input.foodDishIds?.[0]??input.foodDishId,food_dish_ids:input.foodDishIds??(input.foodDishId?[input.foodDishId]:[])};const result=drink?await client.rpc("create_food_with_drink",{p_food:food,p_drink:{name:drink.name,drink_type:drink.drinkType,consumed_volume_ml:drink.consumedVolumeMl??null,nutrition_reference:drink.nutritionReference??null,drink_kcal_mode:drink.drinkKcalMode??null,sugar_level:drink.sugarLevel,temperature:drink.temperature,rating:drink.rating,estimated_kcal:drink.estimatedKcal,kcal_min:drink.kcalMin,kcal_max:drink.kcalMax,confidence:drink.confidence,drink_menu_id:drink.drinkMenuId??null,food_place_id:drink.foodPlaceId??null,food_library_id:drink.foodLibraryId,notes:drink.notes}}):await client.from("food_logs").insert(food).select("id").single();const {data,error}=result;fail(error,"创建饮食记录");if(!data)throw new ConflictError("未能确认饮食记录的保存结果，请先查询记录再重试");const record=await repository.getFoodLog(Number(drink?data:data.id));if(!record)throw new ConflictError("饮食记录已创建，但未能读取保存结果，请先查询记录再重试");return record;},
    async updateFoodLog(id,input){const patch=mappedPatch(input,{occurredAt:"occurred_at",occurredHasExplicitTime:"occurred_has_explicit_time",mealType:"meal_type",title:"title",description:"description",scene:"scene",rating:"rating",estimatedKcal:"estimated_kcal",kcalMin:"kcal_min",kcalMax:"kcal_max",confidence:"confidence",imageUrl:"image_url",attachmentId:"attachment_id",foodPlaceId:"food_place_id",foodDishId:"food_dish_id",foodDishIds:"food_dish_ids",foodLibraryId:"food_library_id",foodLibraryItems:"food_library_items",foodKcalMode:"food_kcal_mode",consumedWeightG:"consumed_weight_g"});if(!Object.keys(patch).length)return repository.getFoodLog(id);const{data,error}=await client.from("food_logs").update(patch).eq("id",id).select("id").maybeSingle();fail(error,"更新饮食记录");return data?repository.getFoodLog(id):null;},
    async deleteFoodLog(id){const{data,error}=await client.from("food_logs").delete().eq("id",id).select("id").maybeSingle();fail(error,"删除饮食记录");return Boolean(data);},
    async searchFoodLibrary(query="",brand="",options:FoodLibrarySearchOptions={}){let request=client.from("food_library").select("*").is("archived_at",null);const keyword=foodLibrarySearchValue(query);if(keyword)request=request.or(`name.ilike.%${keyword}%,brand.ilike.%${keyword}%`);if(options.name)request=request.ilike("name",`%${foodLibrarySearchValue(options.name)}%`);if(brand)request=request.eq("brand",brand);if(options.category)request=request.eq("category",options.category);if(options.foodPlaceId!==undefined)request=request.eq("food_place_id",options.foodPlaceId);const limit=Math.min(Math.max(options.limit??100,1),100);const{data,error}=await request.order("updated_at",{ascending:false}).limit(limit);fail(error,"搜索 Food Library");return(data as Row[]).map(libraryFromRow);},
    async getFoodLibraryItem(id){const{data,error}=await client.from("food_library").select("*").eq("id",id).maybeSingle();fail(error,"读取 Food Library");return data?libraryFromRow(data):null;},
    async upsertFoodLibraryItem(input){const values={user_id:userId,name:input.name,brand:input.brand,category:input.category,drink_type:input.drinkType??null,food_place_id:input.foodPlaceId??null,default_portion:input.defaultPortion,...(input.drinkVariants===undefined?{}:{drink_variants:input.drinkVariants}),...(input.defaultQuantityUnit===undefined?{}:{default_quantity_unit:input.defaultQuantityUnit}),reference_type:input.referenceType,reference_energy_kj:input.referenceEnergyKj,reference_kcal:input.referenceKcal,serving_weight:input.servingWeight,serving_kcal:input.servingKcal,data_source:input.dataSource,notes:input.notes,archived_at:null};const{data,error}=await client.from("food_library").upsert(values,{onConflict:"user_id,name,brand"}).select().single();fail(error,"保存 Food Library");return libraryFromRow(data);},
    async updateFoodLibraryItem(id,input){const values={name:input.name,brand:input.brand,category:input.category,drink_type:input.drinkType??null,food_place_id:input.foodPlaceId??null,default_portion:input.defaultPortion,...(input.drinkVariants===undefined?{}:{drink_variants:input.drinkVariants}),...(input.defaultQuantityUnit===undefined?{}:{default_quantity_unit:input.defaultQuantityUnit}),reference_type:input.referenceType,reference_energy_kj:input.referenceEnergyKj,reference_kcal:input.referenceKcal,serving_weight:input.servingWeight,serving_kcal:input.servingKcal,data_source:input.dataSource,notes:input.notes};const{data,error}=await client.from("food_library").update(values).eq("id",id).is("archived_at",null).select().maybeSingle();fail(error,"更新 Food Library");return data?libraryFromRow(data):null;},
    async removeFoodLibraryItem(id){const{data:item,error:itemError}=await client.from("food_library").select("id").eq("id",id).maybeSingle();fail(itemError,"读取 Food Library");if(!item)return null;const{count,error:countError}=await client.from("drink_logs").select("id",{count:"exact",head:true}).eq("food_library_id",id);fail(countError,"检查 Food Library 引用");const{count:drinkCount,error:drinkCountError}=await client.from("food_logs").select("id",{count:"exact",head:true}).or(`food_library_id.eq.${id},food_library_items.cs.[{"foodLibraryId":${id}}]`);fail(drinkCountError,"检查食品库引用");const{count:menuCount,error:menuError}=await client.from("food_dishes").select("id",{count:"exact",head:true}).eq("food_library_id",id);fail(menuError,"检查菜单营养引用");if((count??0)+(drinkCount??0)+(menuCount??0)>0){const{data,error}=await client.from("food_library").update({archived_at:new Date().toISOString()}).eq("id",id).select("id").maybeSingle();fail(error,"归档 Food Library");return data?{id,action:"archived"}:null;}const{data,error}=await client.from("food_library").delete().eq("id",id).select("id").maybeSingle();fail(error,"删除 Food Library");return data?{id,action:"deleted"}:null;},
    async listFoodPlaces(query="",options={}){let request=client.from("food_places").select("*");if(!options.includeArchived)request=request.is("archived_at",null);if(query.trim()){const pattern=postgrestQuoted(`%${query.trim().replace(/[\\%_]/g,"\\$&")}%`);request=request.or(`name.ilike.${pattern},branch.ilike.${pattern},city.ilike.${pattern},location.ilike.${pattern},address.ilike.${pattern},category.ilike.${pattern},notes.ilike.${pattern}`);}if(options.purpose)request=request.in("service_type",[options.purpose,"both"]);if(options.kind)request=request.eq("kind",options.kind);if(options.scope)request=request.eq("scope",options.scope);if(options.serviceType)request=request.eq("service_type",options.serviceType);if(options.city)request=request.eq("city",options.city);if(options.rating==="unrated")request=request.is("rating",null);else if(options.rating)request=request.eq("rating",options.rating);if(options.status)request=request.eq("status",options.status);if(options.category)request=request.eq("category",options.category);const limit=Math.min(Math.max(options.limit??100,1),200);const{data,error}=await request.order("updated_at",{ascending:false}).limit(limit);fail(error,"读取店铺库");const rows=data as Row[],ids=rows.map(row=>Number(row.id));if(!ids.length)return[];const [{data:dishes,error:dishError},{data:usage,error:usageError}]=await Promise.all([client.from("food_dishes").select("id,food_place_id,kind,archived_at").in("food_place_id",ids),client.from("food_place_record_usage").select("*").eq("user_id",userId).in("food_place_id",ids)]);fail(dishError,"统计店铺菜品");fail(usageError,"统计来源频率");return rows.map(row=>{const id=Number(row.id),activeDishes=(dishes as Row[]).filter(item=>Number(item.food_place_id)===id&&!item.archived_at),stats=(usage as Row[]).find(item=>Number(item.food_place_id)===id);return foodPlaceFromRow(row,{dishCount:activeDishes.filter(item=>item.kind!=="drink").length,drinkMenuCount:activeDishes.filter(item=>item.kind==="drink").length,foodVisitCount:Number(stats?.food_visit_count??0),drinkVisitCount:Number(stats?.drink_visit_count??0),visitCount:Number(stats?.visit_count??0),lastVisitedAt:stats?.last_visited_at?String(stats.last_visited_at):null});});},
    async getFoodPlace(id){const [{data,error},{data:dishes,error:dishError},{data:stats,error:statsError}]=await Promise.all([client.from("food_places").select("*").eq("id",id).maybeSingle(),client.from("food_dishes").select("id,kind,archived_at").eq("food_place_id",id),client.from("food_place_record_usage").select("*").eq("user_id",userId).eq("food_place_id",id).maybeSingle()]);fail(error,"读取来源");fail(dishError,"统计菜单");fail(statsError,"统计来源频率");return data?foodPlaceFromRow(data,{dishCount:(dishes as Row[]).filter(item=>!item.archived_at&&item.kind!=="drink").length,drinkMenuCount:(dishes as Row[]).filter(item=>!item.archived_at&&item.kind==="drink").length,foodVisitCount:Number(stats?.food_visit_count??0),drinkVisitCount:Number(stats?.drink_visit_count??0),visitCount:Number(stats?.visit_count??0),lastVisitedAt:stats?.last_visited_at?String(stats.last_visited_at):null}):null;},
    async getPlaceLibraryItems(id){const {data,error}=await client.from("food_place_library_usage").select("*").eq("user_id",userId).eq("food_place_id",id).order("last_recorded_at",{ascending:false});fail(error,"读取关联包装食品");const usage=data as Row[];if(!usage.length)return[];const {data:items,error:itemError}=await client.from("food_library").select("*").in("id",usage.map(row=>Number(row.food_library_id)));fail(itemError,"读取食品库");return usage.flatMap(row=>{const item=(items as Row[]).find(item=>Number(item.id)===Number(row.food_library_id));return item?[{item:libraryFromRow(item),recordCount:Number(row.record_count),lastRecordedAt:row.last_recorded_at?String(row.last_recorded_at):null}]:[];});},
    async createFoodPlace(input){const{data,error}=await client.from("food_places").insert({user_id:userId,kind:input.kind??(input.serviceType==="drink"?"drink":"restaurant"),scope:input.scope??(input.kind==="homemade"?"virtual":input.kind==="drink"||input.kind==="retail"||input.serviceType==="drink"?"brand":"branch"),address:input.address??"",service_type:input.serviceType??"food",name:input.name,branch:input.branch,city:input.city,location:input.location,category:input.category,rating:input.rating,status:input.status,notes:input.notes}).select().single();fail(error,"创建店铺");return foodPlaceFromRow(data);},
    async updateFoodPlace(id,input){const patch=mappedPatch(input,{kind:"kind",scope:"scope",address:"address",serviceType:"service_type",name:"name",branch:"branch",city:"city",location:"location",category:"category",rating:"rating",status:"status",notes:"notes"});if(!Object.keys(patch).length)return repository.getFoodPlace(id);const{data,error}=await client.from("food_places").update(patch).eq("id",id).select().maybeSingle();fail(error,"更新店铺");return data?repository.getFoodPlace(id):null;},
    async removeFoodPlace(id){const place=await repository.getFoodPlace(id);if(!place)return null;const{count,error:countError}=await client.from("food_logs").select("id",{count:"exact",head:true}).contains("food_place_ids",[id]);fail(countError,"检查店铺引用");const{count:drinkCount,error:drinkCountError}=await client.from("drink_logs").select("id",{count:"exact",head:true}).eq("food_place_id",id);fail(drinkCountError,"检查饮品店铺引用");const{count:catalogCount,error:catalogError}=await client.from("food_library").select("id",{count:"exact",head:true}).eq("food_place_id",id);fail(catalogError,"检查店铺物品");if((count??0)+(drinkCount??0)+(catalogCount??0)>0){const{data,error}=await client.from("food_places").update({status:"closed",archived_at:new Date().toISOString()}).eq("id",id).select("id").maybeSingle();fail(error,"归档店铺");return data?{id,action:"archived"}:null;}const{data,error}=await client.from("food_places").delete().eq("id",id).select("id").maybeSingle();fail(error,"删除店铺");return data?{id,action:"deleted"}:null;},
    async listFoodDishes(query="",options={}){let request=client.from("food_dishes").select("*");if(!options.includeArchived)request=request.is("archived_at",null);if(query.trim()){const pattern=postgrestQuoted(`%${query.trim().replace(/[\\%_]/g,"\\$&")}%`);request=request.or(`name.ilike.${pattern},category.ilike.${pattern},notes.ilike.${pattern}`);}if(options.kind)request=request.eq("kind",options.kind);if(options.foodPlaceId)request=request.eq("food_place_id",options.foodPlaceId);if(options.recommended!==undefined)request=request.eq("recommended",options.recommended);if(options.rating!==undefined)request=options.rating===null?request.is("rating",null):request.eq("rating",options.rating);const limit=Math.min(Math.max(options.limit??100,1),200);const{data,error}=await request.order("recommended",{ascending:false}).order("updated_at",{ascending:false}).limit(limit);fail(error,"读取店铺菜品");const rows=data as Row[],ids=rows.map(row=>Number(row.id));if(!ids.length)return[];const{data:logs,error:logError}=await client.from("food_logs").select("id,food_dish_ids,occurred_at").overlaps("food_dish_ids",ids);fail(logError,"统计菜品记录");const{data:drinkLogs,error:drinkError}=await client.from("drink_logs").select("drink_menu_id,occurred_at").in("drink_menu_id",ids);fail(drinkError,"统计饮品菜单");return rows.map(row=>{const id=Number(row.id),eaten=[...(logs as Row[]).filter(item=>(item.food_dish_ids as number[]).includes(id)),...(drinkLogs as Row[]).filter(item=>Number(item.drink_menu_id)===id)];return foodDishFromRow(row,{eatCount:eaten.length,lastEatenAt:eaten.reduce<string|null>((latest,item)=>!latest||String(item.occurred_at)>latest?String(item.occurred_at):latest,null)});});},
    async getFoodDish(id){const{data,error}=await client.from("food_dishes").select("*").eq("id",id).maybeSingle();fail(error,"读取菜品");if(!data)return null;const{data:logs,error:logError}=await client.from("food_logs").select("occurred_at").contains("food_dish_ids",[id]);fail(logError,"统计菜品记录");const{data:drinks,error:drinkError}=await client.from("drink_logs").select("occurred_at").eq("drink_menu_id",id);fail(drinkError,"统计饮品菜单");const eaten=[...(logs as Row[]),...(drinks as Row[])];return foodDishFromRow(data,{eatCount:eaten.length,lastEatenAt:eaten.reduce<string|null>((latest,item)=>!latest||String(item.occurred_at)>latest?String(item.occurred_at):latest,null)});},
    async createFoodDish(input){const{data,error}=await client.from("food_dishes").insert({user_id:userId,kind:input.kind??"food",food_library_id:input.foodLibraryId??null,drink_type:input.drinkType??null,food_place_id:input.foodPlaceId,name:input.name,category:input.category,rating:input.rating,recommended:input.recommended,notes:input.notes}).select().single();fail(error,"创建菜品");return foodDishFromRow(data);},
    async updateFoodDish(id,input){const patch=mappedPatch(input,{kind:"kind",foodLibraryId:"food_library_id",drinkType:"drink_type",foodPlaceId:"food_place_id",name:"name",category:"category",rating:"rating",recommended:"recommended",notes:"notes"});if(!Object.keys(patch).length)return repository.getFoodDish(id);const{data,error}=await client.from("food_dishes").update(patch).eq("id",id).select().maybeSingle();fail(error,"更新菜品");return data?foodDishFromRow(data):null;},
    async removeFoodDish(id){
      if (agent) {
        // Never fall back to the owner removal path, including when the migration is missing.
        const {data,error}=await client.rpc("evaorbit_agent_delete_own_food_dish",{p_dish_id:id});
        if(error?.code==="42501"||error?.code==="23514")throw new ConflictError("Only your own newly created, unreferenced menu items can be deleted.");
        fail(error,"删除自己新建的菜品");
        return data===id?{id,action:"deleted"}:null;
      }
      const dish=await repository.getFoodDish(id);if(!dish)return null;const{count,error:countError}=await client.from("food_logs").select("id",{count:"exact",head:true}).contains("food_dish_ids",[id]);fail(countError,"检查菜品引用");const{count:drinkCount,error:drinkError}=await client.from("drink_logs").select("id",{count:"exact",head:true}).eq("drink_menu_id",id);fail(drinkError,"检查饮品菜单引用");if((count??0)+(drinkCount??0)>0){const{data,error}=await client.from("food_dishes").update({archived_at:new Date().toISOString()}).eq("id",id).select("id").maybeSingle();fail(error,"归档菜品");return data?{id,action:"archived"}:null;}const{data,error}=await client.from("food_dishes").delete().eq("id",id).select("id").maybeSingle();fail(error,"删除菜品");return data?{id,action:"deleted"}:null;},
    async listHealthRecords(input:HealthRecordListInput={}){let request=client.from("health_records").select("*");if(input.status)request=request.eq("status",input.status);if(input.type)request=request.eq("type",input.type);if(input.from)request=request.gte("occurred_at",input.from);if(input.to)request=request.lt("occurred_at",input.to);if(input.followUpsFrom)request=request.gte("details->__eoEpisode->>lastAt",input.followUpsFrom);const limit=Math.min(Math.max(input.limit??100,1),100);const{data,error}=await request.order("occurred_at",{ascending:false}).order("id",{ascending:false}).range(input.offset??0,(input.offset??0)+limit-1);fail(error,"读取健康记录");return(data as Row[]).map(healthRecordFromRow);},
    async getHealthRecord(id){const{data,error}=await client.from("health_records").select("*").eq("id",id).maybeSingle();fail(error,"读取健康记录");return data?healthRecordFromRow(data):null;},
    async createHealthRecord(input){const{data,error}=await client.from("health_records").insert({user_id:userId,occurred_at:input.occurredAt,occurred_has_explicit_time:input.occurredHasExplicitTime,type:input.type,title:input.title,summary:input.summary,status:input.status,started_at:input.startedAt,started_has_explicit_time:input.startedHasExplicitTime,ended_at:input.endedAt,ended_has_explicit_time:input.endedHasExplicitTime,details:input.details}).select().single();fail(error,"创建健康记录");return healthRecordFromRow(data);},
    async updateHealthRecord(id,input){const patch=mappedPatch(input,{occurredAt:"occurred_at",occurredHasExplicitTime:"occurred_has_explicit_time",type:"type",title:"title",summary:"summary",status:"status",startedAt:"started_at",startedHasExplicitTime:"started_has_explicit_time",endedAt:"ended_at",endedHasExplicitTime:"ended_has_explicit_time",details:"details"});if(!Object.keys(patch).length)return repository.getHealthRecord(id);
      let request=client.from("health_records").update(patch).eq("id",id);
      if(input.expectedVersion) request=request.eq("updated_at",input.expectedVersion);
      const {data,error}=await request.select().maybeSingle();
      if(!error && !data && input.expectedVersion) throw new ConflictError("记录已变更，请刷新后重试");
      fail(error,"更新健康记录");return data?healthRecordFromRow(data):null;},
    async deleteHealthRecord(id){const{data,error}=await client.from("health_records").delete().eq("id",id).select("id").maybeSingle();fail(error,"删除健康记录");return Boolean(data);},
    async listTrainingLogs(input={}){let request=client.from("training_logs").select("*").eq("workout_deleted",false);if(input.pendingDetails)request=request.not("workout_sample_id","is",null).is("details_completed_at",null);if(input.workoutSourceIds){const ids=input.workoutSourceIds.filter(id=>Number.isSafeInteger(id)&&id>0);if(!ids.length)return [];request=request.or(ids.map(id=>`session_details->workoutLogIds.cs.[${id}]`).join(","));}if(input.afterId!==undefined)request=request.gt("id",input.afterId);if(input.from)request=request.gte("occurred_at",input.from);if(input.to)request=request.lt("occurred_at",input.to);const limit=Math.min(Math.max(input.limit??100,1),100);const{data,error}=await (input.afterId === undefined ? request.order("occurred_at",{ascending:false}).order("id",{ascending:false}) : request.order("id",{ascending:true})).limit(limit);fail(error,"读取训练记录");return(data as Row[]).map(trainingLogFromRow);},
    async getTrainingLog(id){const{data,error}=await client.from("training_logs").select("*").eq("id",id).maybeSingle();fail(error,"读取训练记录");return data?trainingLogFromRow(data):null;},
    async createTrainingLog(input){const{data,error}=await client.from("training_logs").insert({user_id:userId,occurred_at:input.occurredAt,occurred_has_explicit_time:input.occurredHasExplicitTime,training_type:input.trainingType,body_parts:input.bodyParts,teacher:input.teacher,course:input.course,duration_minutes:input.durationMinutes,notes:input.notes,training_content:input.trainingContent??"",session_details:input.sessionDetails??null}).select().single();failTrainingWorkoutLinks(error);fail(error,"创建训练记录");return trainingLogFromRow(data);},
    async updateTrainingLog(id,input){const patch=mappedPatch(input,{occurredAt:"occurred_at",occurredHasExplicitTime:"occurred_has_explicit_time",trainingType:"training_type",bodyParts:"body_parts",teacher:"teacher",course:"course",durationMinutes:"duration_minutes",notes:"notes",trainingContent:"training_content",sessionDetails:"session_details"});if(!Object.keys(patch).length)return repository.getTrainingLog(id);const{data,error}=await client.from("training_logs").update(patch).eq("id",id).select().maybeSingle();fail(error,"更新训练记录");return data?trainingLogFromRow(data):null;},
    async deleteTrainingLog(id){const{data,error}=await client.from("training_logs").delete().eq("id",id).select("id").maybeSingle();fail(error,"删除训练记录");return Boolean(data);},
    async listWeightRecords(input={}){let request=client.from("weight_records").select("*");if(input.from)request=request.gte("occurred_at",input.from);if(input.to)request=request.lt("occurred_at",input.to);const limit=Math.min(Math.max(input.limit??100,1),2000);const{data,error}=await request.order("occurred_at",{ascending:false}).order("id",{ascending:false}).limit(limit);fail(error,"读取体重记录");return(data as Row[]).map(weightRecordFromRow);},
    async getWeightRecord(id){const{data,error}=await client.from("weight_records").select("*").eq("id",id).maybeSingle();fail(error,"读取体重记录");return data?weightRecordFromRow(data):null;},
    async createWeightRecord(input){const syncIdentifier=`evaorbit.weight.${crypto.randomUUID()}`;const{data,error}=await client.from("weight_records").insert({user_id:userId,occurred_at:input.occurredAt,occurred_has_explicit_time:input.occurredHasExplicitTime,weight_kg:input.weightKg,source:"manual",healthkit_sync_identifier:syncIdentifier}).select().single();fail(error,"创建体重记录");return weightRecordFromRow(data);},
    async updateWeightRecord(id,input){const patch=mappedPatch(input,{occurredAt:"occurred_at",occurredHasExplicitTime:"occurred_has_explicit_time",weightKg:"weight_kg"});if(!Object.keys(patch).length)return repository.getWeightRecord(id);const current=await repository.getWeightRecord(id);if(!current)return null;patch.healthkit_sync_version=current.healthKitSyncVersion+1;const{data,error}=await client.from("weight_records").update(patch).eq("id",id).select().maybeSingle();fail(error,"更新体重记录");return data?weightRecordFromRow(data):null;},
    async deleteWeightRecord(id){const{data,error}=await client.from("weight_records").delete().eq("id",id).select("id").maybeSingle();fail(error,"删除体重记录");return Boolean(data);},
    async getWeightSettings(){const{data,error}=await client.from("weight_settings").select("*").maybeSingle();fail(error,"读取体重设置");return weightSettingsFromRow(data??undefined);},
    async updateWeightSettings(input){const{data,error}=await client.from("weight_settings").upsert({user_id:userId,target_weight_kg:input.targetWeightKg,reminder_enabled:input.reminderEnabled,reminder_time:input.reminderTime},{onConflict:"user_id"}).select().single();fail(error,"保存体重设置");return weightSettingsFromRow(data);},
    async listMenstrualPeriods(input={}){let request=client.from("menstrual_periods").select("*");if(input.activeOnly)request=request.is("ended_on",null);if(input.from)request=request.gte("started_on",input.from);if(input.to)request=request.lt("started_on",input.to);const limit=Math.min(Math.max(input.limit??100,1),500);const{data,error}=await request.order("started_on",{ascending:false}).order("id",{ascending:false}).limit(limit);fail(error,"读取经期");return(data as Row[]).map(menstrualPeriodFromRow);},
    async getMenstrualPeriod(id){const{data,error}=await client.from("menstrual_periods").select("*").eq("id",id).maybeSingle();fail(error,"读取经期");return data?menstrualPeriodFromRow(data):null;},
    async createMenstrualPeriod(input){if(input.endedOn===null){const{count,error:countError}=await client.from("menstrual_periods").select("id",{count:"exact",head:true}).is("ended_on",null);fail(countError,"检查当前经期");if((count??0)>0)throw new ConflictError("请先结束当前经期，再开始新的经期");}const{data,error}=await client.from("menstrual_periods").insert({user_id:userId,started_on:input.startedOn,ended_on:input.endedOn,notes:input.notes}).select().single();fail(error,"创建经期");return menstrualPeriodFromRow(data);},
    async updateMenstrualPeriod(id,input){const current=await repository.getMenstrualPeriod(id);if(!current)return null;const startedOn=input.startedOn??current.startedOn,endedOn=input.endedOn===undefined?current.endedOn:input.endedOn;if(endedOn&&endedOn<startedOn)throw new ConflictError("经期结束日期不能早于开始日期");const patch=mappedPatch(input,{startedOn:"started_on",endedOn:"ended_on",notes:"notes"});if(!Object.keys(patch).length)return current;const{data,error}=await client.from("menstrual_periods").update(patch).eq("id",id).select().maybeSingle();fail(error,"更新经期");return data?menstrualPeriodFromRow(data):null;},
    async deleteMenstrualPeriod(id){const[{count:flows,error:flowError},{count:doses,error:doseError}]=await Promise.all([client.from("menstrual_flow_records").select("id",{count:"exact",head:true}).eq("period_id",id),client.from("medication_dose_events").select("id",{count:"exact",head:true}).eq("period_id",id)]);fail(flowError,"检查经期引用");fail(doseError,"检查经期引用");if((flows??0)+(doses??0)>0)throw new ConflictError("经期仍有关联记录，不能删除");const{data,error}=await client.from("menstrual_periods").delete().eq("id",id).select("id").maybeSingle();fail(error,"删除经期");return Boolean(data);},
    async listMenstrualFlowRecords(input={}){let request=client.from("menstrual_flow_records").select("*");if(!input.includeDeleted)request=request.is("deleted_at",null);if(input.periodId)request=request.eq("period_id",input.periodId);if(input.from)request=request.gte("occurred_at",input.from);if(input.to)request=request.lt("occurred_at",input.to);const limit=Math.min(Math.max(input.limit??100,1),500);const{data,error}=await request.order("occurred_at",{ascending:false}).order("id",{ascending:false}).limit(limit);fail(error,"读取经量记录");return(data as Row[]).map(menstrualFlowFromRow);},
    async getMenstrualFlowRecord(id){const{data,error}=await client.from("menstrual_flow_records").select("*").eq("id",id).maybeSingle();fail(error,"读取经量记录");return data?menstrualFlowFromRow(data):null;},
    async createMenstrualFlowRecord(input){const syncIdentifier=`evaorbit.menstrual_flow.${crypto.randomUUID()}`;const{data,error}=await client.from("menstrual_flow_records").insert({user_id:userId,period_id:input.periodId,occurred_at:input.occurredAt,ended_at:input.occurredAt,occurred_has_explicit_time:input.occurredHasExplicitTime,flow:input.flow,is_cycle_start:input.isCycleStart,notes:input.notes,source:"manual",healthkit_sync_identifier:syncIdentifier,healthkit_sync_status:"pending"}).select().single();fail(error,"创建经量记录");return menstrualFlowFromRow(data);},
    async updateMenstrualFlowRecord(id,input){const current=await repository.getMenstrualFlowRecord(id);if(!current||current.deletedAt)return null;if(current.source==="apple_health")throw new ConflictError("请在 Apple Health 中修改这条导入记录");const periodId=input.periodId===undefined?current.periodId:input.periodId,isCycleStart=input.isCycleStart??current.isCycleStart;if(isCycleStart&&periodId===null)throw new ConflictError("周期开始记录必须关联经期");const patch=mappedPatch(input,{periodId:"period_id",occurredAt:"occurred_at",occurredHasExplicitTime:"occurred_has_explicit_time",flow:"flow",isCycleStart:"is_cycle_start",notes:"notes"});if(!Object.keys(patch).length)return current;patch.ended_at=input.occurredAt??current.occurredAt;patch.healthkit_sync_version=current.healthKitSyncVersion+1;patch.healthkit_sync_status="pending";patch.healthkit_sample_id=null;const{data,error}=await client.from("menstrual_flow_records").update(patch).eq("id",id).select().maybeSingle();fail(error,"更新经量记录");return data?menstrualFlowFromRow(data):null;},
    async deleteMenstrualFlowRecord(id){const current=await repository.getMenstrualFlowRecord(id);if(!current)return false;if(current.source==="apple_health")throw new ConflictError("请在 Apple Health 中删除这条导入记录");if(!current.healthKitSampleId&&!current.healthKitSyncIdentifier)return repository.finalizeMenstrualFlowRecordDeletion(id);const{data,error}=await client.from("menstrual_flow_records").update({deleted_at:new Date().toISOString(),healthkit_sync_status:"pending_delete"}).eq("id",id).select("id").maybeSingle();fail(error,"删除经量记录");return Boolean(data);},
    async finalizeMenstrualFlowRecordDeletion(id){const{data,error}=await client.from("menstrual_flow_records").delete().eq("id",id).select("id").maybeSingle();fail(error,"完成经量同步删除");return Boolean(data);},
    async listMedicationPresets(input={}){let request=client.from("medication_presets").select("*");if(!input.includeArchived)request=request.is("archived_at",null);const limit=Math.min(Math.max(input.limit??100,1),500);const{data,error}=await request.order("name").order("id").limit(limit);fail(error,"读取药物配置");return(data as Row[]).map(medicationPresetFromRow);},
    async getMedicationPreset(id){const{data,error}=await client.from("medication_presets").select("*").eq("id",id).maybeSingle();fail(error,"读取药物配置");return data?medicationPresetFromRow(data):null;},
    async createMedicationPreset(input){const{data,error}=await client.from("medication_presets").insert({user_id:userId,name:input.name,default_dose_text:input.defaultDoseText,min_reminder_interval_minutes:input.minReminderIntervalMinutes,reminder_enabled:input.reminderEnabled,period_link_enabled:input.periodLinkEnabled,notes:input.notes}).select().single();fail(error,"创建药物配置");return medicationPresetFromRow(data);},
    async updateMedicationPreset(id,input){const patch=mappedPatch(input,{name:"name",defaultDoseText:"default_dose_text",minReminderIntervalMinutes:"min_reminder_interval_minutes",reminderEnabled:"reminder_enabled",periodLinkEnabled:"period_link_enabled",notes:"notes",archivedAt:"archived_at"});if(!Object.keys(patch).length)return repository.getMedicationPreset(id);const{data,error}=await client.from("medication_presets").update(patch).eq("id",id).select().maybeSingle();fail(error,"更新药物配置");return data?medicationPresetFromRow(data):null;},
    async deleteMedicationPreset(id){const current=await repository.getMedicationPreset(id);if(!current)return false;const{data,error}=await client.from("medication_presets").update({archived_at:new Date().toISOString(),reminder_enabled:false,period_link_enabled:false}).eq("id",id).select("id").maybeSingle();fail(error,"归档药物配置");return Boolean(data);},
    async listMedicationDoseEvents(input={}){let request=client.from("medication_dose_events").select("*");if(input.medicationPresetId)request=request.eq("medication_preset_id",input.medicationPresetId);if(input.periodId)request=request.eq("period_id",input.periodId);if(input.from)request=request.gte("taken_at",input.from);if(input.to)request=request.lt("taken_at",input.to);const limit=Math.min(Math.max(input.limit??100,1),500);const{data,error}=await request.order("taken_at",{ascending:false}).order("id",{ascending:false}).limit(limit);fail(error,"读取服药记录");return(data as Row[]).map(medicationDoseFromRow);},
    async getMedicationDoseEvent(id){const{data,error}=await client.from("medication_dose_events").select("*").eq("id",id).maybeSingle();fail(error,"读取服药记录");return data?medicationDoseFromRow(data):null;},
    async createMedicationDoseEvent(input){const preset=await repository.getMedicationPreset(input.medicationPresetId);if(!preset||preset.archivedAt)throw new ConflictError("药物配置不存在或已归档");const{data,error}=await client.from("medication_dose_events").insert({user_id:userId,medication_preset_id:input.medicationPresetId,period_id:input.periodId,taken_at:input.takenAt,medication_name_snapshot:preset.name,dose_text:input.doseText,notes:input.notes}).select().single();fail(error,"创建服药记录");return medicationDoseFromRow(data);},
    async updateMedicationDoseEvent(id,input){const patch=mappedPatch(input,{medicationPresetId:"medication_preset_id",periodId:"period_id",takenAt:"taken_at",doseText:"dose_text",notes:"notes"});if(input.medicationPresetId!==undefined){const preset=await repository.getMedicationPreset(input.medicationPresetId);if(!preset||preset.archivedAt)throw new ConflictError("药物配置不存在或已归档");patch.medication_name_snapshot=preset.name;}if(!Object.keys(patch).length)return repository.getMedicationDoseEvent(id);const{data,error}=await client.from("medication_dose_events").update(patch).eq("id",id).select().maybeSingle();fail(error,"更新服药记录");return data?medicationDoseFromRow(data):null;},
    async deleteMedicationDoseEvent(id){const{data,error}=await client.from("medication_dose_events").delete().eq("id",id).select("id").maybeSingle();fail(error,"删除服药记录");return Boolean(data);},
    async listMediaItems(input={}){let request=client.from("media_items").select("*,media_series(name)");if(input.query){const pattern=postgrestQuoted(`%${input.query.replace(/[\\%_]/g,"\\$&")}%`);request=request.or(`title.ilike.${pattern},original_title.ilike.${pattern},translated_title.ilike.${pattern},season_title.ilike.${pattern}`);}if(input.mediaType)request=request.eq("media_type",input.mediaType);if(input.status)request=request.eq("status",input.status);if(input.rating)request=request.eq("rating",input.rating);if(input.seriesId)request=request.eq("series_id",input.seriesId);if(input.favorite!==undefined)request=request.eq("is_favorite",input.favorite);const limit=Math.min(Math.max(input.limit??100,1),200);const{data,error}=await request.order("updated_at",{ascending:false}).order("id",{ascending:false}).range(input.offset??0,(input.offset??0)+limit-1);fail(error,"读取 Media");return(data as Row[]).map(mediaItemFromRow);},
    async getMediaItem(id){const{data,error}=await client.from("media_items").select("*,media_series(name)").eq("id",id).maybeSingle();fail(error,"读取 Media");return data?mediaItemFromRow(data):null;},
    async listMediaSeries(){const{data,error}=await client.from("media_series").select("*,media_items(id)").order("name");fail(error,"读取 Media Series");return(data as Row[]).map(mediaSeriesFromRow);},
    async getMediaSeries(id){const{data,error}=await client.from("media_series").select("*,media_items(id)").eq("id",id).maybeSingle();fail(error,"读取 Media Series");return data?mediaSeriesFromRow(data):null;},
    async createMediaSeries(name){const existing=(await repository.listMediaSeries()).find(series=>series.name.toLocaleLowerCase()===name.toLocaleLowerCase());if(existing)return existing;const{data,error}=await client.from("media_series").insert({user_id:userId,name}).select("*,media_items(id)").single();fail(error,"创建 Media Series");return mediaSeriesFromRow(data);},
    async updateMediaSeries(id,name){const{data,error}=await client.from("media_series").update({name}).eq("id",id).select("*,media_items(id)").maybeSingle();if(error?.code==="23505")throw new ConflictError("A series with this name already exists.");fail(error,"更新 Media Series");return data?mediaSeriesFromRow(data):null;},
    async completeMediaItem(id,input,watchedDate){const patch=mappedPatch(input,{title:"title",originalTitle:"original_title",translatedTitle:"translated_title",mediaType:"media_type",status:"status",rating:"rating",isFavorite:"is_favorite",note:"note",seriesId:"series_id",seasonNumber:"season_number",seasonTitle:"season_title"});const{data,error}=await client.rpc("complete_media_item",{p_media_id:id,p_patch:patch,p_watched_date:watchedDate});fail(error,"保存 Media 与完成日期");return data?repository.getMediaItem(id):null;},
    async createMediaItem(input){const{data,error}=await client.from("media_items").insert({user_id:userId,title:input.title,original_title:input.originalTitle,translated_title:input.translatedTitle,media_type:input.mediaType,status:input.status,rating:input.rating,is_favorite:input.isFavorite,note:input.note,cover_url:input.coverUrl,series_id:input.seriesId,season_number:input.seasonNumber,season_title:input.seasonTitle}).select("*,media_series(name)").single();fail(error,"创建 Media");return mediaItemFromRow(data);},
    async updateMediaItem(id,input:MediaItemPatch){const patch=mappedPatch(input,{title:"title",originalTitle:"original_title",translatedTitle:"translated_title",mediaType:"media_type",status:"status",rating:"rating",isFavorite:"is_favorite",note:"note",coverUrl:"cover_url",seriesId:"series_id",seasonNumber:"season_number",seasonTitle:"season_title"});if(!Object.keys(patch).length)return repository.getMediaItem(id);const{data,error}=await client.from("media_items").update(patch).eq("id",id).select("*,media_series(name)").maybeSingle();fail(error,"更新 Media");return data?mediaItemFromRow(data):null;},
    async deleteMediaItem(id){const{data,error}=await client.from("media_items").delete().eq("id",id).select("id").maybeSingle();fail(error,"删除 Media");return Boolean(data);},
    async listMediaViewings(mediaId){const rows:Row[]=[];for(let offset=0;;offset+=1000){let request=client.from("media_viewings").select("*");if(mediaId!==undefined)request=request.eq("media_id",mediaId);const{data,error}=await request.order("media_id").order("viewing_number").order("id").range(offset,offset+999);fail(error,"读取观看记录");const page=(data??[]) as Row[];rows.push(...page);if(page.length<1000)break;if(offset>=99000)throw new ConflictError("Media viewing history exceeds the read boundary.");}return rows.map(mediaViewingFromRow);},
    async getMediaViewing(id){const{data,error}=await client.from("media_viewings").select("*").eq("id",id).maybeSingle();fail(error,"读取观看记录");return data?mediaViewingFromRow(data):null;},
    async createMediaViewing(input){const{data,error}=await client.from("media_viewings").insert({user_id:userId,media_id:input.mediaId,watched_date:input.watchedDate}).select().single();fail(error,"创建观看记录");return mediaViewingFromRow(data);},
    async updateMediaViewing(id,watchedDate){const{data,error}=await client.from("media_viewings").update({watched_date:watchedDate}).eq("id",id).select().maybeSingle();fail(error,"更新观看日期");return data?mediaViewingFromRow(data):null;},
    async deleteMediaViewing(id){const{data,error}=await client.from("media_viewings").delete().eq("id",id).gt("viewing_number",1).select("id").maybeSingle();fail(error,"删除重温记录");return Boolean(data);},
    async listChronicleEntries(input = {}) {
      let request = client.from("chronicle_entries").select("*");
      if (input.before) {
        const { date, id } = input.before;
        request = request.or(`date.lt.${date},and(date.eq.${date},id.lt.${id})`);
      }
      const query = input.query?.trim();
      const dates = chronicleSearchDates(query);
      if (dates) {
        request = request.gte("date", dates.from).lte("date", dates.to);
      } else if (query) {
        const pattern = postgrestQuoted(`%${query.replace(/[\\%_]/g, "\\$&")}%`);
        request = request.or(`title.ilike.${pattern},content_md.ilike.${pattern}`);
      }
      const limit = Math.min(Math.max(input.limit ?? 100, 1), 200);
      const { data, error } = await request.order("date", { ascending: false }).order("id", { ascending: false }).limit(limit);
      fail(error, "读取 Chronicle");
      return (data as Row[]).map(chronicleEntryFromRow);
    },
    async getChronicleEntry(id){const{data,error}=await client.from("chronicle_entries").select("*").eq("id",id).maybeSingle();fail(error,"读取 Chronicle");return data?chronicleEntryFromRow(data):null;},
    async createChronicleEntry(input){const{data,error}=await client.from("chronicle_entries").insert({user_id:userId,date:input.date,title:input.title,content_md:input.contentMd,source:input.source}).select().single();fail(error,"创建 Chronicle");return chronicleEntryFromRow(data);},
    async updateChronicleEntry(id,input:ChronicleEntryPatch){const patch=mappedPatch(input,{date:"date",title:"title",contentMd:"content_md",source:"source"});if(!Object.keys(patch).length)return repository.getChronicleEntry(id);const{data,error}=await client.from("chronicle_entries").update(patch).eq("id",id).select().maybeSingle();fail(error,"更新 Chronicle");return data?chronicleEntryFromRow(data):null;},
    async deleteChronicleEntry(id){const{data,error}=await client.from("chronicle_entries").delete().eq("id",id).select("id").maybeSingle();fail(error,"删除 Chronicle");return Boolean(data);},

    async listJournalDocuments(input={}){
      let query=client.from("daily_journal_entries").select("*").eq("user_id",userId).not("journal_payload","is",null);
      if(input.id!==undefined)query=query.eq("id",input.id);
      if(input.from)query=query.gte("journal_end_date",input.from);
      if(input.to)query=query.lte("date",input.to);
      if(input.search)query=query.ilike("content","%"+input.search.replace(/[%_\\]/g,"\\$&")+"%");
      const ascending=input.sort==="asc",limit=Math.min(Math.max(input.limit??60,1),200),offset=Math.max(input.offset??0,0);
      const {data,error}=await query.order("date",{ascending}).order("journal_time",{ascending,nullsFirst:false}).order("id",{ascending}).range(offset,offset+limit-1);
      fail(error,"Read journal");return(data as Row[]).map(journalRow);
    },
    async saveJournalDocument(id,draft){
      const row=journalFields(draft);
      const query=id===null?client.from("daily_journal_entries").insert({...row,user_id:userId}):client.from("daily_journal_entries").update(row).eq("user_id",userId).eq("id",id).not("journal_payload","is",null);
      const {data,error}=await query.select().maybeSingle();fail(error,"Save journal");return data?journalRow(data):null;
    },
    async deleteJournalDocument(id){const {data,error}=await client.from("daily_journal_entries").delete().eq("user_id",userId).eq("id",id).not("journal_payload","is",null).select("id").maybeSingle();fail(error,"Delete journal");return Boolean(data);},
    async listDailyJournalEntries(input={}){let request=client.from("daily_journal_entries").select("*").is("journal_payload",null);if(input.date)request=request.eq("date",input.date);const limit=Math.min(Math.max(input.limit??100,1),200);const{data,error}=await request.order("date",{ascending:false}).order("id",{ascending:false}).limit(limit);fail(error,"读取今日一记");return(data as Row[]).map(dailyJournalEntryFromRow);},
    async getDailyJournalEntry(id){const{data,error}=await client.from("daily_journal_entries").select("*").eq("id",id).is("journal_payload",null).maybeSingle();fail(error,"读取今日一记");return data?dailyJournalEntryFromRow(data):null;},
    async createDailyJournalEntry(input){const{data,error}=await client.from("daily_journal_entries").insert({user_id:userId,date:input.date,content:input.content,mood_score:input.moodScore,energy_level:input.energyLevel,has_full_diary:input.hasFullDiary,emotion:input.emotion}).select().single();fail(error,"创建今日一记");return dailyJournalEntryFromRow(data);},
    async updateDailyJournalEntry(id,input:DailyJournalEntryPatch){const patch=mappedPatch(input,{date:"date",content:"content",moodScore:"mood_score",energyLevel:"energy_level",hasFullDiary:"has_full_diary",emotion:"emotion"});if(!Object.keys(patch).length)return repository.getDailyJournalEntry(id);const{data,error}=await client.from("daily_journal_entries").update(patch).eq("id",id).is("journal_payload",null).select().maybeSingle();fail(error,"更新今日一记");return data?dailyJournalEntryFromRow(data):null;},
    async deleteDailyJournalEntry(id){const{data,error}=await client.from("daily_journal_entries").delete().eq("id",id).is("journal_payload",null).select("id").maybeSingle();fail(error,"删除今日一记");return Boolean(data);},
    async listProjects(input={}){let request=client.from("projects").select("*,project_items(status)");if(agent?.projectIds)request=request.in("id",agent.projectIds);if(input.query)request=request.or(`name.ilike.${postgrestQuoted(`%${input.query}%`)},description.ilike.${postgrestQuoted(`%${input.query}%`)}`);if(input.status)request=request.eq("status",input.status);const{data,error}=await request.order("updated_at",{ascending:false}).order("id",{ascending:false}).limit(Math.min(Math.max(input.limit??100,1),200));fail(error,"读取 Projects");return(data as Row[]).map((row)=>{const items:unknown[]=Array.isArray(row.project_items)?row.project_items:[];return projectFromRow({...row,doing_count:items.filter((item:unknown)=>item&&typeof item==="object"&&(item as Row).status==="doing").length,idea_count:items.filter((item:unknown)=>item&&typeof item==="object"&&(item as Row).status==="idea").length,to_solve_count:items.filter((item:unknown)=>item&&typeof item==="object"&&(item as Row).status==="to_solve").length});});},
    async getProject(id){if(agent?.projectIds&&!agent.projectIds.includes(id))return null;const{data,error}=await client.from("projects").select("*,project_items(status)").eq("id",id).maybeSingle();fail(error,"读取 Project");if(!data)return null;const items:unknown[]=Array.isArray(data.project_items)?data.project_items:[];return projectFromRow({...data,doing_count:items.filter((item:unknown)=>item&&typeof item==="object"&&(item as Row).status==="doing").length,idea_count:items.filter((item:unknown)=>item&&typeof item==="object"&&(item as Row).status==="idea").length,to_solve_count:items.filter((item:unknown)=>item&&typeof item==="object"&&(item as Row).status==="to_solve").length});},
    async createProject(input){const{data,error}=await client.from("projects").insert({user_id:userId,name:input.name,description:input.description,status:input.status}).select().single();fail(error,"创建 Project");return projectFromRow(data);},
    async updateProject(id,input:ProjectPatch){const patch=mappedPatch(input,{name:"name",description:"description",status:"status"});const{data,error}=await client.from("projects").update(patch).eq("id",id).select().maybeSingle();fail(error,"更新 Project");return data?projectFromRow(data):null;},
    async listProjectItems(input={}){let request=client.from("project_items").select("*,projects!inner(name)");if(agent?.projectIds)request=request.in("project_id",agent.projectIds);if(input.projectId)request=request.eq("project_id",input.projectId);if(input.project)request=request.eq("projects.name",input.project);if(input.status)request=request.eq("status",input.status);if(input.type)request=request.eq("type",input.type);if(input.module)request=request.eq("module",input.module);if(input.query){const pattern=postgrestQuoted(`%${input.query}%`);request=request.or(`title.ilike.${pattern},description.ilike.${pattern},resolution.ilike.${pattern}`);}const{data,error}=await request.order("updated_at",{ascending:false}).order("id",{ascending:false}).limit(Math.min(Math.max(input.limit??100,1),200));fail(error,"读取 Project Items");return(data as Row[]).map((row)=>projectItemFromRow({...row,project_name:(row.projects as Row|undefined)?.name}));},
    async getProjectItem(id){
      let request=client.from("project_items").select("*,projects(name)").eq("id",id);
      if(agent?.projectIds)request=request.in("project_id",agent.projectIds);
      const{data,error}=await request.maybeSingle();fail(error,"读取 Project Item");return data?projectItemFromRow({...data,project_name:(data.projects as Row|undefined)?.name}):null;},
    async createProjectItem(input){const now=new Date().toISOString();const life=input.status==="doing"?{started_at:now}:input.status==="done"?{completed_at:now}:input.status==="verified"?{completed_at:now,verified_at:now}:{};const{data,error}=await client.from("project_items").insert({user_id:userId,project_id:input.projectId,title:input.title,description:input.description,type:input.type,status:input.status,module:input.module,priority:input.priority,next_step:input.nextStep,resolution:input.resolution,...life}).select().single();fail(error,"创建 Project Item");await client.from("projects").update({updated_at:now}).eq("id",input.projectId);return projectItemFromRow(data);},
    async updateProjectItem(id,input:ProjectItemPatch){const existing=await repository.getProjectItem(id);if(!existing)return null;
      if(agent&&!canChangeProjectStatus(existing.status,input.status))throw new ConflictError("This project status change requires the owner.");
      const now=new Date().toISOString();const life=input.status==="doing"&&!existing.startedAt?{started_at:now}:input.status==="done"&&!existing.completedAt?{completed_at:now}:input.status==="verified"?{...(existing.completedAt?{}:{completed_at:now}),...(existing.verifiedAt?{}:{verified_at:now})}:{};const patch={...mappedPatch(input,{projectId:"project_id",title:"title",description:"description",type:"type",status:"status",module:"module",priority:"priority",nextStep:"next_step",resolution:"resolution"}),...life};let request=client.from("project_items").update(patch).eq("id",id);
      if(agent)request=request.eq("project_id",existing.projectId).eq("status",existing.status);
      const{data,error}=await request.select().maybeSingle();fail(error,"更新 Project Item");if(!data)return null;await client.from("projects").update({updated_at:now}).in("id",[existing.projectId,input.projectId??existing.projectId]);return data?projectItemFromRow(data):null;},
    async listSubscriptions(input={}){let request=client.from("subscriptions").select("*,subscription_payments(*),subscription_price_changes(*)");if(input.query)request=request.ilike("name",`%${input.query}%`);if(input.status)request=request.eq("status",input.status);const{data,error}=await request.order("next_renewal_on").order("id").limit(Math.min(Math.max(input.limit??200,1),500));fail(error,"读取订阅");return(data as Row[]).map(subscriptionFromRow);},
    async getSubscription(id){const{data,error}=await client.from("subscriptions").select("*,subscription_payments(*),subscription_price_changes(*)").eq("id",id).maybeSingle();fail(error,"读取订阅");return data?subscriptionFromRow(data):null;},
    async createSubscription(input){const{data,error}=await client.from("subscriptions").insert({user_id:userId,mode:input.mode??"recurring",expires_on:input.expiresOn??null,name:input.name,current_amount_minor:input.currentAmountMinor,currency:input.currency,billing_interval_value:input.billingIntervalValue,billing_interval_unit:input.billingIntervalUnit,started_on:input.startedOn,next_renewal_on:input.nextRenewalOn,status:input.status??"active",auto_renew:input.autoRenew,reminder_enabled:input.reminderEnabled,reminder_days_before:input.reminderDaysBefore,reminder_time:input.reminderTime,notes:input.notes}).select().single();fail(error,"创建订阅");return subscriptionFromRow(data);},
    async updateSubscription(id,input,effectiveOn=new Date().toISOString().slice(0,10)){const current=await repository.getSubscription(id);if(!current)return null;const amount=input.currentAmountMinor??current.currentAmountMinor,currency=input.currency??current.currency;if(amount!==current.currentAmountMinor||currency!==current.currency){const{error}=await client.rpc("change_subscription_price",{p_subscription_id:id,p_amount_minor:amount,p_currency:currency,p_effective_on:effectiveOn});fail(error,"保存订阅价格历史");}const patch=mappedPatch(input,{name:"name",mode:"mode",expiresOn:"expires_on",billingIntervalValue:"billing_interval_value",billingIntervalUnit:"billing_interval_unit",startedOn:"started_on",nextRenewalOn:"next_renewal_on",autoRenew:"auto_renew",reminderEnabled:"reminder_enabled",reminderDaysBefore:"reminder_days_before",reminderTime:"reminder_time",reminderId:"reminder_id",iconPath:"icon_path",notes:"notes"});if(Object.keys(patch).length){const{error}=await client.from("subscriptions").update(patch).eq("id",id);fail(error,"更新订阅");}return repository.getSubscription(id);},
    async setSubscriptionStatus(id,status,nextRenewalOn){const now=new Date().toISOString(),patch:Row={status,paused_at:status==="paused"?now:null,ended_at:status==="ended"?now:null};if(nextRenewalOn)patch.next_renewal_on=nextRenewalOn;const{data,error}=await client.from("subscriptions").update(patch).eq("id",id).select().maybeSingle();fail(error,"更新订阅状态");return data?repository.getSubscription(id):null;},
    async listSubscriptionPayments(subscriptionId){const{data,error}=await client.from("subscription_payments").select("*").eq("subscription_id",subscriptionId).order("paid_on",{ascending:false}).order("id",{ascending:false});fail(error,"读取扣款历史");return(data as Row[]).map(subscriptionPaymentFromRow);},
    async listSubscriptionPriceChanges(subscriptionId){const{data,error}=await client.from("subscription_price_changes").select("*").eq("subscription_id",subscriptionId).order("effective_on",{ascending:false}).order("id",{ascending:false});fail(error,"读取价格历史");return(data as Row[]).map(subscriptionPriceChangeFromRow);},
    async updateSubscriptionPurchase(subscriptionId,paymentId,input,original){
      const {data,error}=await client.rpc("update_subscription_purchase",{p_subscription_id:subscriptionId,p_payment_id:paymentId,p_input:input,p_original:original});
      if(error?.message.includes("Purchase changed"))throw new ConflictError("购买记录已被修改，请刷新后重试");
      if(error?.message.includes("not found"))throw new ConflictError("手动会员购买记录不存在");
      if(error?.message.includes("Purchase key"))throw new ConflictError("不能更改购买请求标识");
      fail(error,"修改会员购买");return subscriptionPaymentFromRow(data as Row);
    },
    async recordSubscriptionPurchase(subscriptionId,input){const {data,error}=await client.rpc("record_subscription_purchase",{p_subscription_id:subscriptionId,p_purchase_key:input.purchaseKey,p_paid_on:input.paidOn,p_amount_minor:input.amountMinor,p_currency:input.currency,p_note:input.note,p_valid_until:input.validUntil,p_purchased_value:input.purchasedValue,p_purchased_unit:input.purchasedUnit,p_bonus_value:input.bonusValue,p_bonus_unit:input.bonusUnit});if(error?.message.includes("Purchase key"))throw new ConflictError("购买请求标识已用于另一笔购买");fail(error,"记录会员购买");return subscriptionPaymentFromRow(data as Row);},
    async updateSubscriptionPaymentDate(subscriptionId,paymentId,paidOn,expectedPaidOn){
      const {data,error}=await client.from("subscription_payments").update({paid_on:paidOn}).eq("user_id",userId).eq("subscription_id",subscriptionId).eq("id",paymentId).eq("paid_on",expectedPaidOn).select().maybeSingle();
      fail(error,"修正付款日期");if(!data)throw new ConflictError("付款日期已被修改或记录不存在，请刷新后重试");return subscriptionPaymentFromRow(data);
    },
    async recordSubscriptionPayment(subscriptionId,input,nextRenewalOn){const{data,error}=await client.rpc("record_subscription_payment",{p_subscription_id:subscriptionId,p_scheduled_for:input.scheduledFor,p_paid_on:input.paidOn,p_amount_minor:input.amountMinor,p_currency:input.currency,p_note:input.note,p_next_renewal_on:nextRenewalOn,p_update_current_price:input.updateCurrentPrice});if(error?.message.includes("duplicate key"))throw new ConflictError("这个账期已经记录过扣款");fail(error,"记录订阅扣款");return subscriptionPaymentFromRow(data as Row);},
    async listMemos(input={}){let request=client.from("memos").select("*");const query=input.query?.trim();if(query){const pattern=`%${query.replace(/[\\%_]/g,"\\$&")}%`;request=request.or(`title.ilike.${postgrestQuoted(pattern)},content.ilike.${postgrestQuoted(pattern)}`);}if(input.tag)request=request.contains("tags",[input.tag]);if(input.type)request=request.eq("type",input.type);if(input.status)request=request.eq("status",input.status);const limit=Math.min(Math.max(input.limit??100,1),200);const{data,error}=await request.order("updated_at",{ascending:false}).order("id",{ascending:false}).limit(limit);fail(error,"读取 Memo");return(data as Row[]).map(memoFromRow);},
    async getMemo(id){const{data,error}=await client.from("memos").select("*").eq("id",id).maybeSingle();fail(error,"读取 Memo");return data?memoFromRow(data):null;},
    async createMemo(input){const{data,error}=await client.from("memos").insert({user_id:userId,title:input.title,content:input.content,type:input.type,status:input.status,tags:input.tags,event_date:input.eventDate,confirmed_at:input.confirmedAt,merged_into_id:input.mergedIntoId,source_system:input.sourceSystem,source_id:input.sourceId,source_url:input.sourceUrl,imported_at:input.importedAt}).select().single();fail(error,"创建 Memo");return memoFromRow(data);},
    async updateMemo(id,input:MemoPatch){const patch=mappedPatch(input,{title:"title",content:"content",type:"type",status:"status",tags:"tags",eventDate:"event_date",confirmedAt:"confirmed_at",mergedIntoId:"merged_into_id",sourceSystem:"source_system",sourceId:"source_id",sourceUrl:"source_url",importedAt:"imported_at"});if(!Object.keys(patch).length)return repository.getMemo(id);const{data,error}=await client.from("memos").update(patch).eq("id",id).select().maybeSingle();fail(error,"更新 Memo");return data?memoFromRow(data):null;},
    async deleteMemo(id){const{data,error}=await client.from("memos").delete().eq("id",id).select("id").maybeSingle();fail(error,"删除 Memo");return Boolean(data);},
    async listDrinkLogs(input={}){let request=client.from("drink_logs").select("*,food_places(name,branch,city,location,address),food_dishes(name)");if(input.from)request=request.gte("occurred_at",input.from);if(input.to)request=request.lt("occurred_at",input.to);if(input.drinkMenuId)request=request.eq("drink_menu_id",input.drinkMenuId);if(input.foodPlaceId)request=request.eq("food_place_id",input.foodPlaceId);if(input.drinkType)request=request.eq("drink_type",input.drinkType);if(input.limit)request=request.limit(Math.min(Math.max(input.limit,1),10000));const{data,error}=await request.order("occurred_at",{ascending:false}).order("id",{ascending:false});fail(error,"读取饮品记录");return(data as Row[]).map(drinkFromRow);},
    async getDrinkLog(id){const{data,error}=await client.from("drink_logs").select("*,food_places(name,branch,city,location,address),food_dishes(name)").eq("id",id).maybeSingle();fail(error,"读取饮品记录");return data?drinkFromRow(data):null;},
    async createDrinkLog(input){const{data,error}=await client.from("drink_logs").insert({user_id:userId,occurred_at:input.occurredAt,occurred_has_explicit_time:input.occurredHasExplicitTime,name:input.name,drink_type:input.drinkType,consumed_volume_ml:input.consumedVolumeMl??null,nutrition_reference:input.nutritionReference??null,...(input.drinkKcalMode!==undefined?{drink_kcal_mode:input.drinkKcalMode}:{}),...(input.customName!==undefined?{custom_name:input.customName}:{}),sugar_level:input.sugarLevel,temperature:input.temperature,rating:input.rating,estimated_kcal:input.estimatedKcal,kcal_min:input.kcalMin,kcal_max:input.kcalMax,confidence:input.confidence,drink_menu_id:input.drinkMenuId??null,food_place_id:input.foodPlaceId??null,food_library_id:input.foodLibraryId,notes:input.notes}).select("id").single();fail(error,"创建饮品记录");if(!data)throw new ConflictError("未能确认饮品记录的保存结果，请先查询记录再重试");const record=await repository.getDrinkLog(Number(data.id));if(!record)throw new ConflictError("饮品记录已创建，但未能读取保存结果，请先查询记录再重试");return record;},
    async updateDrinkLog(id,input){const patch=mappedPatch(input,{occurredAt:"occurred_at",occurredHasExplicitTime:"occurred_has_explicit_time",name:"name",drinkType:"drink_type",consumedVolumeMl:"consumed_volume_ml",nutritionReference:"nutrition_reference",drinkKcalMode:"drink_kcal_mode",customName:"custom_name",sugarLevel:"sugar_level",temperature:"temperature",rating:"rating",estimatedKcal:"estimated_kcal",kcalMin:"kcal_min",kcalMax:"kcal_max",confidence:"confidence",drinkMenuId:"drink_menu_id",foodPlaceId:"food_place_id",foodLibraryId:"food_library_id",notes:"notes"});if(!Object.keys(patch).length)return repository.getDrinkLog(id);const{data,error}=await client.from("drink_logs").update(patch).eq("id",id).select("id").maybeSingle();fail(error,"更新饮品记录");return data?repository.getDrinkLog(id):null;},
    async deleteDrinkLog(id){const{data,error}=await client.from("drink_logs").delete().eq("id",id).select("id").maybeSingle();fail(error,"删除饮品记录");return Boolean(data);},
    async listDrinkLimits(){const{data,error}=await client.from("drink_limits").select("*").order("enabled",{ascending:false}).order("id");fail(error,"读取饮品限制");return(data as Row[]).map(limitFromRow);},
    async createDrinkLimit(input){const{data,error}=await client.from("drink_limits").insert({user_id:userId,name:input.name,target_type:input.targetType,period:input.period,limit_value:input.limitValue,enabled:input.enabled}).select().single();fail(error,"创建饮品限制");return limitFromRow(data);},
    async updateDrinkLimit(id,input){const patch=mappedPatch(input,{name:"name",targetType:"target_type",period:"period",limitValue:"limit_value",enabled:"enabled"});const{data,error}=await client.from("drink_limits").update(patch).eq("id",id).select().maybeSingle();fail(error,"更新饮品限制");return data?limitFromRow(data):null;},
    async deleteDrinkLimit(id){const{data,error}=await client.from("drink_limits").delete().eq("id",id).select("id").maybeSingle();fail(error,"删除饮品限制");return Boolean(data);},
    async listTrackers(){
      let request=client.from("trackers").select("*");
      if(agent?.trackerIds)request=request.in("id",agent.trackerIds);
      const{data,error}=await request.order("group_name").order("name");fail(error,"读取 Trackers");return(data as Row[]).map(trackerFromRow);},
    async getTracker(id){if(agent?.trackerIds&&!agent.trackerIds.includes(id))return null;const{data,error}=await client.from("trackers").select("*").eq("id",id).maybeSingle();fail(error,"读取 Tracker");return data?trackerFromRow(data):null;},
    async createTracker(input){const{data,error}=await client.from("trackers").insert({user_id:userId,name:input.name,icon:input.icon,icon_type:input.iconType,icon_value:input.iconValue,group_name:input.groupName,time_type:"point",quick_capture_enabled:input.quickCaptureEnabled,stats_config:input.statsConfig}).select().single();fail(error,"创建 Tracker");return trackerFromRow(data);},
    async updateTracker(id,input){const patch=mappedPatch(input,{name:"name",icon:"icon",iconType:"icon_type",iconValue:"icon_value",groupName:"group_name",quickCaptureEnabled:"quick_capture_enabled",statsConfig:"stats_config",archivedAt:"archived_at"});if(!Object.keys(patch).length)return repository.getTracker(id);const{data,error}=await client.from("trackers").update(patch).eq("id",id).select().maybeSingle();fail(error,"更新 Tracker");return data?trackerFromRow(data):null;},
    async deleteTracker(id){const{data,error}=await client.from("trackers").delete().eq("id",id).select("id").maybeSingle();fail(error,"删除 Tracker");return Boolean(data);},
    async listTrackerFields(trackerId){const{data,error}=await client.from("tracker_fields").select("*").eq("tracker_id",trackerId).order("sort_order").order("id");fail(error,"读取 Tracker 字段");return(data as Row[]).map(trackerFieldFromRow);},
    async createTrackerField(input){const{data,error}=await client.from("tracker_fields").insert({user_id:userId,tracker_id:input.trackerId,field_key:input.key,name:input.name,type:input.type,required:input.required,default_value:input.defaultValue,options_json:input.options,show_after_quick_capture:input.showAfterQuickCapture,include_in_stats:input.includeInStats,sort_order:input.sortOrder,unit:input.unit,precision:input.precision,config_json:input.config,archived_at:input.archivedAt}).select().single();fail(error,"创建 Tracker 字段");return trackerFieldFromRow(data);},
    async updateTrackerField(id,input){const patch=mappedPatch(input,{name:'name',required:'required',includeInStats:'include_in_stats',archivedAt:'archived_at'});const{data,error}=await client.from('tracker_fields').update(patch).eq('id',id).select().maybeSingle();fail(error,'更新 Tracker 属性');return data?trackerFieldFromRow(data):null;},
    async purgeTrackerField(id){const{data,error}=await client.rpc('delete_tracker_field_permanently',{p_field_id:id});fail(error,'永久删除 Tracker 属性');return Boolean(data);},
    async deleteTrackerField(id){const{data,error}=await client.from("tracker_fields").update({archived_at:new Date().toISOString()}).eq("id",id).is("archived_at",null).select("id").maybeSingle();fail(error,"归档 Tracker 字段");return Boolean(data);},
    async listTrackerEntries(trackerId,input={}) {
      let request=client.from("tracker_entries").select("*");
      if(trackerId!==undefined)request=request.eq("tracker_id",trackerId);
      if(input.from)request=request.gte("occurred_at",input.from);
      if(input.to)request=request.lt("occurred_at",input.to);
      if(input.afterId!==undefined)request=request.gt("id",input.afterId).order("id");
      else request=request.order("occurred_at",{ascending:false}).order("id",{ascending:false});
      if(input.limit!==undefined)request=request.limit(Math.min(Math.max(input.limit,1),200));
      const{data,error}=await request;fail(error,"读取 Tracker 记录");
      const entries=(data as Row[]).map(trackerEntryFromRow);
      if(!input.query)return entries;
      const query=input.query.toLocaleLowerCase();
      return entries.filter(entry=>`${entry.note} ${JSON.stringify(entry.values)}`.toLocaleLowerCase().includes(query));
    },
    async getTrackerEntry(id){const{data,error}=await client.from("tracker_entries").select("*").eq("id",id).maybeSingle();fail(error,"读取 Tracker 记录");return data?trackerEntryFromRow(data):null;},
    async createTrackerEntry(input){const{data,error}=await client.from("tracker_entries").insert({user_id:userId,tracker_id:input.trackerId,occurred_at:input.occurredAt,end_at:input.endAt,values_json:input.values,note:input.note}).select().single();fail(error,"创建 Tracker 记录");return trackerEntryFromRow(data);},
    async updateTrackerEntry(id,input){const patch=mappedPatch(input,{occurredAt:"occurred_at",endAt:"end_at",values:"values_json",note:"note"});if(!Object.keys(patch).length)return repository.getTrackerEntry(id);const{data,error}=await client.from("tracker_entries").update(patch).eq("id",id).select().maybeSingle();fail(error,"更新 Tracker 记录");return data?trackerEntryFromRow(data):null;},
    async deleteTrackerEntry(id){const{data,error}=await client.from("tracker_entries").delete().eq("id",id).select("id").maybeSingle();fail(error,"删除 Tracker 记录");return Boolean(data);},
    async listTrackerGoals(trackerId){const{data,error}=await client.from("tracker_goals").select("*").eq("tracker_id",trackerId).order("enabled",{ascending:false}).order("id");fail(error,"读取 Tracker Goal");return(data as Row[]).map(trackerGoalFromRow);},
    async createTrackerGoal(input){const{data,error}=await client.from("tracker_goals").insert({user_id:userId,tracker_id:input.trackerId,operator:input.operator,target_value:input.targetValue,period_type:input.periodType,custom_period:input.customPeriod,enabled:input.enabled}).select().single();fail(error,"创建 Tracker Goal");return trackerGoalFromRow(data);},
    async deleteTrackerGoal(id){const{data,error}=await client.from("tracker_goals").delete().eq("id",id).select("id").maybeSingle();fail(error,"删除 Tracker Goal");return Boolean(data);},
    async listTrackerReminders(trackerId){const{data,error}=await client.from("tracker_reminders").select("*").eq("tracker_id",trackerId).order("enabled",{ascending:false}).order("id");fail(error,"读取 Tracker Reminder");return(data as Row[]).map(trackerReminderFromRow);},
    async getTrackerReminder(id){const{data,error}=await client.from("tracker_reminders").select("*").eq("id",id).maybeSingle();fail(error,"读取 Tracker Reminder");return data?trackerReminderFromRow(data):null;},
    async createTrackerReminder(input){const legacyType=input.reminderMode==="standard"?"scheduled":"interval";const{data,error}=await client.from("tracker_reminders").insert({user_id:userId,tracker_id:input.trackerId,reminder_type:legacyType,schedule_rule:input.configuredTime,interval_days:input.periodDays,notification_mode:input.reminderMode,configured_time:input.configuredTime,period_days:input.periodDays,anchor_date:input.anchorDate,next_due_at:input.nextDueAt,timezone:input.timezone,reminder_id:input.reminderId,enabled:input.enabled}).select().single();fail(error,"创建 Tracker Reminder");return trackerReminderFromRow(data);},
    async updateTrackerReminder(id,input){return catUpdate("tracker_reminders",id,input,{reminderMode:"notification_mode",configuredTime:"configured_time",periodDays:"period_days",anchorDate:"anchor_date",nextDueAt:"next_due_at",timezone:"timezone",reminderId:"reminder_id",enabled:"enabled"},trackerReminderFromRow);},
    async deleteTrackerReminder(id){const{data,error}=await client.from("tracker_reminders").delete().eq("id",id).select("id").maybeSingle();fail(error,"删除 Tracker Reminder");return Boolean(data);},
    async listPets(includeInactive=false){let request=client.from("pets").select("*");if(!includeInactive)request=request.eq("is_active",true);const{data,error}=await request.order("is_active",{ascending:false}).order("name");fail(error,"读取猫咪档案");return(data as Row[]).map(petFromRow);},
    async getPet(id){const{data,error}=await client.from("pets").select("*").eq("id",id).maybeSingle();fail(error,"读取猫咪档案");return data?petFromRow(data):null;},
    async createPet(input){const{data,error}=await client.from("pets").insert({user_id:userId,name:input.name,avatar_url:input.avatarUrl,sex:input.sex,birthday:input.birthday,adoption_date:input.adoptionDate,notes:input.notes,is_active:input.isActive}).select().single();fail(error,"创建猫咪档案");return petFromRow(data);},
    async updatePet(id,input){return catUpdate("pets",id,input,{name:"name",avatarUrl:"avatar_url",sex:"sex",birthday:"birthday",adoptionDate:"adoption_date",notes:"notes",isActive:"is_active"},petFromRow);},
    async archivePet(id){const{data,error}=await client.from("pets").update({is_active:false}).eq("id",id).select("id").maybeSingle();fail(error,"归档猫咪档案");return Boolean(data);},
    async listCatFoodItems(query="",includeArchived=false){let request=client.from("cat_food_items").select("*");if(!includeArchived)request=request.is("archived_at",null);const value=foodLibrarySearchValue(query);if(value)request=request.or(`name.ilike.%${value}%,brand.ilike.%${value}%,flavor.ilike.%${value}%`);const{data,error}=await request.order("updated_at",{ascending:false}).order("id",{ascending:false});fail(error,"读取猫食库");return(data as Row[]).map(catFoodItemFromRow);},
    async getCatFoodItem(id){const{data,error}=await client.from("cat_food_items").select("*").eq("id",id).maybeSingle();fail(error,"读取猫食档案");return data?catFoodItemFromRow(data):null;},
    async createCatFoodItem(input:NewCatFoodItem){const{data,error}=await client.from("cat_food_items").insert({user_id:userId,name:input.name,brand:input.brand,category:input.category,flavor:input.flavor,notes:input.notes,low_stock_threshold_packages:input.lowStockThresholdPackages,restock_interval_days:input.restockIntervalDays,restock_lead_days:input.restockLeadDays,restock_reminder_time:input.restockReminderTime}).select().single();fail(error,"创建猫食档案");return catFoodItemFromRow(data);},
    async updateCatFoodItem(id,input:CatFoodItemPatch){return catUpdate("cat_food_items",id,input,{name:"name",brand:"brand",category:"category",flavor:"flavor",notes:"notes",lowStockThresholdPackages:"low_stock_threshold_packages",restockIntervalDays:"restock_interval_days",restockLeadDays:"restock_lead_days",restockReminderTime:"restock_reminder_time",restockReminderId:"restock_reminder_id",archivedAt:"archived_at"},catFoodItemFromRow);},
    async removeCatFoodItem(id){const{count,error:countError}=await client.from("cat_food_purchases").select("id",{count:"exact",head:true}).eq("item_id",id);fail(countError,"检查猫食购买记录");if(count){const{data,error}=await client.from("cat_food_items").update({archived_at:new Date().toISOString()}).eq("id",id).select("id").maybeSingle();fail(error,"归档猫食档案");return data?{id,action:"archived" as const}:null;}const{data,error}=await client.from("cat_food_items").delete().eq("id",id).select("id").maybeSingle();fail(error,"删除猫食档案");return data?{id,action:"deleted" as const}:null;},
    async listCatFoodPurchases(itemId){let request=client.from("cat_food_purchases").select("*");if(itemId!==undefined)request=request.eq("item_id",itemId);const{data,error}=await request.order("purchased_on",{ascending:false}).order("id",{ascending:false});fail(error,"读取猫食购买记录");return(data as Row[]).map(catFoodPurchaseFromRow);},
    async getCatFoodPurchase(id){const{data,error}=await client.from("cat_food_purchases").select("*").eq("id",id).maybeSingle();fail(error,"读取猫食购买记录");return data?catFoodPurchaseFromRow(data):null;},
    async createCatFoodPurchase(input:NewCatFoodPurchase){const{data,error}=await client.from("cat_food_purchases").insert({user_id:userId,item_id:input.itemId,purchased_on:input.purchasedOn,merchant:input.merchant,package_count:input.packageCount,remaining_package_count:input.remainingPackageCount,amount_per_package:input.amountPerPackage,amount_unit:input.amountUnit,paid_amount_minor:input.paidAmountMinor,currency:input.currency,notes:input.notes}).select().single();fail(error,"创建猫食购买记录");return catFoodPurchaseFromRow(data);},
    async updateCatFoodPurchase(id,input:CatFoodPurchasePatch){return catUpdate("cat_food_purchases",id,input,{purchasedOn:"purchased_on",merchant:"merchant",packageCount:"package_count",remainingPackageCount:"remaining_package_count",amountPerPackage:"amount_per_package",amountUnit:"amount_unit",paidAmountMinor:"paid_amount_minor",currency:"currency",notes:"notes"},catFoodPurchaseFromRow);},
    async deleteCatFoodPurchase(id){const{data,error}=await client.from("cat_food_purchases").delete().eq("id",id).select("id").maybeSingle();fail(error,"删除猫食购买记录");return Boolean(data);},
    async listCatEvents(petId){return catList("cat_events",catEventFromRow,petId);},
    async getCatEvent(id){const{data,error}=await client.from("cat_events").select("*").eq("id",id).maybeSingle();fail(error,"读取猫咪护理记录");return data?catEventFromRow(data):null;},
    async createCatEvent(input){const{data,error}=await client.from("cat_events").insert({user_id:userId,pet_id:input.petId,event_type:input.eventType,occurred_at:input.occurredAt,occurred_has_explicit_time:input.occurredHasExplicitTime,title:input.title,note:input.note,source_type:input.sourceType,source_id:input.sourceId}).select().single();fail(error,"创建猫咪护理记录");return catEventFromRow(data);},
    async updateCatEvent(id,input){return catUpdate("cat_events",id,input,{petId:"pet_id",eventType:"event_type",occurredAt:"occurred_at",occurredHasExplicitTime:"occurred_has_explicit_time",title:"title",note:"note",sourceType:"source_type",sourceId:"source_id"},catEventFromRow);},
    async deleteCatEvent(id){const{data,error}=await client.from("cat_events").delete().eq("id",id).select("id").maybeSingle();fail(error,"删除猫咪护理记录");return Boolean(data);},
    async listCatSymptoms(petId){return catList("cat_symptoms",catSymptomFromRow,petId);},
    async getCatSymptom(id){const{data,error}=await client.from("cat_symptoms").select("*").eq("id",id).maybeSingle();fail(error,"读取症状记录");return data?catSymptomFromRow(data):null;},
    async createCatSymptom(input){const{data,error}=await client.from("cat_symptoms").insert({user_id:userId,pet_id:input.petId,occurred_at:input.occurredAt,occurred_has_explicit_time:input.occurredHasExplicitTime,title:input.title,severity:input.severity,description:input.description,body_area:input.bodyArea,note:input.note}).select().single();fail(error,"创建症状记录");return catSymptomFromRow(data);},
    async updateCatSymptom(id,input){return catUpdate("cat_symptoms",id,input,{petId:"pet_id",occurredAt:"occurred_at",occurredHasExplicitTime:"occurred_has_explicit_time",title:"title",severity:"severity",description:"description",bodyArea:"body_area",note:"note"},catSymptomFromRow);},
    async deleteCatSymptom(id){const{data,error}=await client.from("cat_symptoms").delete().eq("id",id).select("id").maybeSingle();fail(error,"删除症状记录");return Boolean(data);},
    async listCatVetVisits(petId){return catList("vet_visits",catVetVisitFromRow,petId);},
    async getCatVetVisit(id){const{data,error}=await client.from("vet_visits").select("*").eq("id",id).maybeSingle();fail(error,"读取就诊记录");return data?catVetVisitFromRow(data):null;},
    async createCatVetVisit(input){const{data,error}=await client.from("vet_visits").insert({user_id:userId,pet_id:input.petId,occurred_at:input.occurredAt,occurred_has_explicit_time:input.occurredHasExplicitTime,clinic:input.clinic,doctor:input.doctor,reason:input.reason,symptoms:input.symptoms,diagnosis:input.diagnosis,examinations:input.examinations,treatment:input.treatment,prescriptions:input.prescriptions,cost:input.cost,follow_up_at:input.followUpAt,notes:input.notes}).select().single();fail(error,"创建就诊记录");return catVetVisitFromRow(data);},
    async updateCatVetVisit(id,input){return catUpdate("vet_visits",id,input,{petId:"pet_id",occurredAt:"occurred_at",occurredHasExplicitTime:"occurred_has_explicit_time",clinic:"clinic",doctor:"doctor",reason:"reason",symptoms:"symptoms",diagnosis:"diagnosis",examinations:"examinations",treatment:"treatment",prescriptions:"prescriptions",cost:"cost",followUpAt:"follow_up_at",notes:"notes"},catVetVisitFromRow);},
    async deleteCatVetVisit(id){const{data,error}=await client.from("vet_visits").delete().eq("id",id).select("id").maybeSingle();fail(error,"删除就诊记录");return Boolean(data);},
    async listCatMedications(petId){return catList("cat_medications",catMedicationFromRow,petId,"started_at");},
    async getCatMedication(id){const{data,error}=await client.from("cat_medications").select("*").eq("id",id).maybeSingle();fail(error,"读取用药记录");return data?catMedicationFromRow(data):null;},
    async createCatMedication(input){const{data,error}=await client.from("cat_medications").insert({user_id:userId,pet_id:input.petId,name:input.name,dose:input.dose,unit:input.unit,frequency_text:input.frequencyText,started_at:input.startedAt,started_has_explicit_time:input.startedHasExplicitTime,ended_at:input.endedAt,ended_has_explicit_time:input.endedHasExplicitTime,reason:input.reason,active:input.active,notes:input.notes}).select().single();fail(error,"创建用药记录");return catMedicationFromRow(data);},
    async updateCatMedication(id,input){return catUpdate("cat_medications",id,input,{petId:"pet_id",name:"name",dose:"dose",unit:"unit",frequencyText:"frequency_text",startedAt:"started_at",startedHasExplicitTime:"started_has_explicit_time",endedAt:"ended_at",endedHasExplicitTime:"ended_has_explicit_time",reason:"reason",active:"active",notes:"notes"},catMedicationFromRow);},
    async deleteCatMedication(id){const{data,error}=await client.from("cat_medications").delete().eq("id",id).select("id").maybeSingle();fail(error,"删除用药记录");return Boolean(data);},
    async listCatMeasurements(petId){return catList("cat_measurements",catMeasurementFromRow,petId);},
    async getCatMeasurement(id){const{data,error}=await client.from("cat_measurements").select("*").eq("id",id).maybeSingle();fail(error,"读取测量记录");return data?catMeasurementFromRow(data):null;},
    async createCatMeasurement(input){const{data,error}=await client.from("cat_measurements").insert({user_id:userId,pet_id:input.petId,occurred_at:input.occurredAt,occurred_has_explicit_time:input.occurredHasExplicitTime,measurement_type:input.measurementType,value:input.value,unit:input.unit,note:input.note}).select().single();fail(error,"创建测量记录");return catMeasurementFromRow(data);},
    async updateCatMeasurement(id,input){return catUpdate("cat_measurements",id,input,{petId:"pet_id",occurredAt:"occurred_at",occurredHasExplicitTime:"occurred_has_explicit_time",measurementType:"measurement_type",value:"value",unit:"unit",note:"note"},catMeasurementFromRow);},
    async deleteCatMeasurement(id){const{data,error}=await client.from("cat_measurements").delete().eq("id",id).select("id").maybeSingle();fail(error,"删除测量记录");return Boolean(data);},
    async listCatRoutines(input={}){let request=client.from("cat_routines").select("*");if(input.scope)request=request.eq("scope",input.scope);if(input.petId===null)request=request.is("pet_id",null);else if(typeof input.petId==="number")request=request.eq("pet_id",input.petId);if(input.enabledOnly)request=request.eq("enabled",true);const{data,error}=await request.order("enabled",{ascending:false}).order("next_due_at").order("id");fail(error,"读取护理日程");return(data as Row[]).map(catRoutineFromRow);},
    async getCatRoutine(id){const{data,error}=await client.from("cat_routines").select("*").eq("id",id).maybeSingle();fail(error,"读取护理日程");return data?catRoutineFromRow(data):null;},
    async createCatRoutine(input){const{data,error}=await client.from("cat_routines").insert({user_id:userId,scope:input.scope,pet_id:input.petId,title:input.title,interval_value:input.intervalValue,interval_unit:input.intervalUnit,recurrence_mode:input.recurrenceMode,anchor_date:input.anchorDate,first_due_date:input.firstDueDate,next_due_date:input.nextDueDate,configured_reminder_time:input.configuredReminderTime,timezone:input.timezone,first_due_at:input.firstDueAt,next_due_at:input.nextDueAt,reminder_lead_minutes:input.reminderLeadMinutes,repeat_while_overdue:input.repeatWhileOverdue,notes:input.notes,enabled:input.enabled,reminder_id:input.reminderId}).select().single();fail(error,"创建护理日程");return catRoutineFromRow(data);},
    async updateCatRoutine(id,input){return catUpdate("cat_routines",id,input,{scope:"scope",petId:"pet_id",title:"title",intervalValue:"interval_value",intervalUnit:"interval_unit",recurrenceMode:"recurrence_mode",anchorDate:"anchor_date",firstDueDate:"first_due_date",nextDueDate:"next_due_date",configuredReminderTime:"configured_reminder_time",timezone:"timezone",firstDueAt:"first_due_at",lastCompletedAt:"last_completed_at",lastCompletedOn:"last_completed_on",completionUndo:"completion_undo",nextDueAt:"next_due_at",reminderLeadMinutes:"reminder_lead_minutes",repeatWhileOverdue:"repeat_while_overdue",notes:"notes",enabled:"enabled",reminderId:"reminder_id"},catRoutineFromRow);},
    async deleteCatRoutine(id){const{data,error}=await client.from("cat_routines").delete().eq("id",id).select("id").maybeSingle();fail(error,"删除护理日程");return Boolean(data);},
    async archiveCatRoutine(id){const{data,error}=await client.from("cat_routines").update({enabled:false}).eq("id",id).select("id").maybeSingle();fail(error,"停用护理日程");return Boolean(data);},
    async listReminders(input={}){let request=client.from("reminders").select("*");if(input.targetType)request=request.eq("target_type",input.targetType);if(input.targetId===null)request=request.is("target_id",null);else if(typeof input.targetId==="number")request=request.eq("target_id",input.targetId);if(input.activeOnly)request=request.eq("is_active",true);if(input.dueBefore)request=request.or(`and(snoozed_until.not.is.null,snoozed_until.lte.${input.dueBefore}),and(snoozed_until.is.null,next_due_at.lte.${input.dueBefore})`);const{data,error}=await request.order("next_due_at").order("id");fail(error,"读取提醒");return(data as Row[]).map(reminderFromRow);},
    async getReminder(id){const{data,error}=await client.from("reminders").select("*").eq("id",id).maybeSingle();fail(error,"读取提醒");return data?reminderFromRow(data):null;},
    async createReminder(input){const{data,error}=await client.from("reminders").insert({user_id:userId,title:input.title,target_type:input.targetType,target_id:input.targetId,source_type:input.sourceType,source_id:input.sourceId,schedule_type:input.scheduleType,starts_at:input.startsAt,next_due_at:input.nextDueAt,overdue_after:input.overdueAfter,due_has_explicit_time:input.dueHasExplicitTime,interval_value:input.intervalValue,interval_unit:input.intervalUnit,times_of_day:input.timesOfDay,ends_at:input.endsAt,timezone:input.timezone,note:input.note,lead_time_minutes:input.leadTimeMinutes,repeat_while_overdue:input.repeatWhileOverdue,delivery_channel:input.deliveryChannel??"pwa",status:input.status,is_active:input.isActive}).select().single();fail(error,"创建提醒");return reminderFromRow(data);},
    async updateReminder(id,input){return catUpdate("reminders",id,input,{title:"title",targetType:"target_type",targetId:"target_id",sourceType:"source_type",sourceId:"source_id",scheduleType:"schedule_type",startsAt:"starts_at",nextDueAt:"next_due_at",overdueAfter:"overdue_after",dueHasExplicitTime:"due_has_explicit_time",intervalValue:"interval_value",intervalUnit:"interval_unit",timesOfDay:"times_of_day",endsAt:"ends_at",timezone:"timezone",note:"note",leadTimeMinutes:"lead_time_minutes",repeatWhileOverdue:"repeat_while_overdue",deliveryChannel:"delivery_channel",status:"status",sentAt:"sent_at",cancelledAt:"cancelled_at",isActive:"is_active",lastCompletedAt:"last_completed_at",snoozedUntil:"snoozed_until",lastNotifiedAt:"last_notified_at"},reminderFromRow);},
    async deleteReminder(id){const{data,error}=await client.from("reminders").delete().eq("id",id).select("id").maybeSingle();fail(error,"删除提醒");return Boolean(data);},
    async listReminderOccurrences(range,date) {
      const query=client.from("reminder_occurrences").select("*").eq("user_id",userId).eq("action","completed").order("acted_at").order("id");
      const {data,error}=await (date ? query.or(`completed_on.eq.${date},and(completed_on.is.null,acted_at.gte.${range.from},acted_at.lt.${range.to})`) : query.gte("acted_at",range.from).lt("acted_at",range.to));
      fail(error,"读取提醒完成记录");return (data as Row[]).map(reminderOccurrenceFromRow);
    },
    async completeCatRoutineOccurrence(id,expected,completion){
      const {data,error}=await client.rpc("complete_cat_routine_occurrence",{p_id:id,p_expected_due_at:expected.nextDueAt,p_expected_completed_at:expected.lastCompletedAt,p_completed_at:completion.lastCompletedAt,p_anchor_date:completion.anchorDate,p_next_due_date:completion.nextDueDate,p_next_due_at:completion.nextDueAt,p_completed_on:completion.completedOn,p_occurred_at:completion.occurredAt,p_previous_completed_on:completion.previousCompletedOn});
      if(error && ["42883","PGRST202"].includes(error.code)) throw new HttpError("护理完成服务尚未升级，请先应用数据库迁移后重试。",503);
      fail(error,"完成猫咪护理");
      return data ? {routine:catRoutineFromRow(data.routine),event:catEventFromRow(data.event)} : null;
    },
    async changeCatCompletion(eventId,edit) {
      const {data,error}=await client.rpc("change_cat_completion",{p_event_id:eventId,p_edit:edit});
      fail(error,"更正猫咪护理完成记录");
      return data ? catEventFromRow(data) : null;
    },
    async getReminderOccurrence(reminderId,occurrenceId) {
      const {data,error}=await client.from("reminder_occurrences").select("*").eq("reminder_id",reminderId).eq("id",occurrenceId).maybeSingle();
      fail(error,"读取提醒完成记录");return data ? reminderOccurrenceFromRow(data) : null;
    },
    async correctReminderCompletion(reminderId,occurrenceId,completedOn,schedule) {
      const {data,error}=await client.rpc("correct_reminder_completion",{p_reminder_id:reminderId,p_occurrence_id:occurrenceId,p_completed_on:completedOn,p_schedule:schedule??null});
      fail(error,"更正提醒完成日期");return data===true;
    },
    async createReminderOccurrence(input){const{data,error}=await client.from("reminder_occurrences").insert({user_id:userId,reminder_id:input.reminderId,action:input.action,scheduled_for:input.scheduledFor,acted_at:input.actedAt,completed_on:input.completedOn??null,created_event_id:input.createdEventId}).select().single();fail(error,"保存提醒操作");return reminderOccurrenceFromRow(data);},
    async listNotificationDeliveries(limit=100){const{data,error}=await client.from("notification_deliveries").select("*").order("created_at",{ascending:false}).order("id",{ascending:false}).limit(limit);fail(error,"读取通知历史");return(data as Row[]).map(notificationDeliveryFromRow);},
    async createNotificationDelivery(input){const{data,error}=await client.from("notification_deliveries").insert({user_id:userId,reminder_id:input.reminderId,title:input.title,source_type:input.sourceType,source_id:input.sourceId,target_type:input.targetType,target_id:input.targetId,scheduled_at:input.scheduledAt,scheduled_has_explicit_time:input.scheduledHasExplicitTime,sent_at:input.sentAt,status:input.status}).select().single();fail(error,"保存通知历史");return notificationDeliveryFromRow(data);},
    async listMealReminderRules(){const{data,error}=await client.from("meal_reminder_rules").select("meal_type,remind_at,enabled,updated_at").order("remind_at");fail(error,"读取三餐提醒");return(data as Row[]).map(mealReminderRuleFromRow);},
    async updateMealReminderRules(input){const rows=input.map(rule=>({user_id:userId,meal_type:rule.mealType,remind_at:rule.remindAt,enabled:rule.enabled}));const{error}=await client.from("meal_reminder_rules").upsert(rows,{onConflict:"user_id,meal_type"});fail(error,"保存三餐提醒");return repository.listMealReminderRules();},
    async listPushSubscriptions(){const{data,error}=await client.from("push_subscriptions").select("*").order("id");fail(error,"读取通知订阅");return(data as Row[]).map(pushSubscriptionFromRow);},
    async getBarkSettings(){const{data,error}=await client.from("bark_notification_settings").select("enabled,open_in_host,ciphertext,iv,auth_tag").eq("user_id",userId).maybeSingle();failBarkSettings(error,"读取 Bark 设置");return data?{enabled:Boolean(data.enabled),openInHost:Boolean(data.open_in_host),ciphertext:String(data.ciphertext),iv:String(data.iv),authTag:String(data.auth_tag)}:null;},
    async saveBarkSettings(input){const{error}=await client.from("bark_notification_settings").upsert({user_id:userId,enabled:input.enabled,open_in_host:Boolean(input.openInHost),ciphertext:input.ciphertext,iv:input.iv,auth_tag:input.authTag,updated_at:new Date().toISOString()},{onConflict:"user_id"});failBarkSettings(error,"保存 Bark 设置");},
    async upsertPushSubscription(input){const{data,error}=await client.from("push_subscriptions").upsert({user_id:userId,endpoint:input.endpoint,p256dh:input.p256dh,auth:input.auth,last_used_at:new Date().toISOString()},{onConflict:"user_id,endpoint"}).select().single();fail(error,"保存通知订阅");return pushSubscriptionFromRow(data);},
    async deletePushSubscription(endpoint){const{data,error}=await client.from("push_subscriptions").delete().eq("endpoint",endpoint).select("id").maybeSingle();fail(error,"删除通知订阅");return Boolean(data);},
    async getNutritionSettings(date){const{data,error}=await client.from("daily_nutrition_summaries").select("resting_energy_kcal,active_energy_kcal,notes").eq("date",date).maybeSingle();fail(error,"读取能量设置");return{restingEnergyKcal:data?.resting_energy_kcal===null||data?.resting_energy_kcal===undefined?null:Number(data.resting_energy_kcal),activeEnergyKcal:data?.active_energy_kcal===null||data?.active_energy_kcal===undefined?null:Number(data.active_energy_kcal),notes:data?String(data.notes):""};},
    async listNutritionSettings(limit=30){const size=Math.min(Math.max(Math.trunc(limit),1),90);const{data,error}=await client.from("daily_nutrition_summaries").select("date,resting_energy_kcal,active_energy_kcal,notes").or("resting_energy_kcal.not.is.null,active_energy_kcal.not.is.null").order("date",{ascending:false}).limit(size);fail(error,"读取能量历史");return(data as Row[]).map((row)=>({date:String(row.date),restingEnergyKcal:row.resting_energy_kcal===null||row.resting_energy_kcal===undefined?null:Number(row.resting_energy_kcal),activeEnergyKcal:row.active_energy_kcal===null||row.active_energy_kcal===undefined?null:Number(row.active_energy_kcal),notes:String(row.notes??"")}));},
    async updateNutritionSettings(date,input){const{error}=await client.from("daily_nutrition_summaries").upsert({date,user_id:userId,resting_energy_kcal:input.restingEnergyKcal,active_energy_kcal:input.activeEnergyKcal,notes:input.notes},{onConflict:"date,user_id"});fail(error,"保存能量设置");},
    async autoTitleChatSession(id, content) {
      const session = await repository.getChatSession(id);
      if (!session || session.messageCount > 1 || !["新对话", "New conversation"].includes(session.title)) return;
      const compact = content.replace(/\s+/g, " ").trim();
      const title = compact.length > 28 ? `${compact.slice(0, 28)}…` : compact;
      const { error } = await client.from("chat_sessions").update({ title }).eq("id", id);
      fail(error, "生成会话标题");
    },
  };
  return repository;
}

export async function createSupabaseRepository(): Promise<EvaOrbitRepository> {
  const client = await createSupabaseServerClient();
  return buildSupabaseRepository(client, await identity(client));
}

export function createMcpSupabaseRepository(client: SupabaseClient, userId: string, scope: AgentDataScope) {
  return buildSupabaseRepository(client, userId, scope);
}
