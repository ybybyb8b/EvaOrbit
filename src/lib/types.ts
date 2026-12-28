import type { RelationPhotoCrop } from "./relation-photo-crop";

export type TaskPriority = "low" | "medium" | "high";

export interface Task {
  id: number;
  title: string;
  notes: string;
  completed: boolean;
  completedAt: string | null;
  completedOn?: string | null;
  dueDate: string | null;
  dueTime: string | null;
  reminderId: number | null;
  reminders?: TaskReminder[];
  priority: TaskPriority;
  tags: string[];
  createdAt: string;
  updatedAt: string;
}

export interface Memory {
  id: number;
  title: string;
  content: string;
  category: string;
  createdAt: string;
  updatedAt: string;
}

export type MemoryEntityStatus = "active" | "archived" | "merged";
export interface MemoryEntity {
  id: string;
  canonicalName: string;
  entityType: string;
  aliases: string[];
  description: string | null;
  status: MemoryEntityStatus;
  mergedIntoEntityId: string | null;
  createdAt: string;
  updatedAt: string;
}

export type MemoryFactStatus = "active" | "invalidated";
export type MemoryEpistemicType = "direct_statement" | "recorded_observation" | "derived" | "agent_judgment" | "external_report" | "unknown";
export interface MemoryFact {
  id: string;
  subjectEntityId: string;
  predicate: string;
  objectEntityId: string | null;
  objectValue: unknown | null;
  perspectiveEntityId: string | null;
  epistemicType: MemoryEpistemicType;
  supersedesFactId: string | null;
  confidence: number;
  importance: number;
  validFrom: string | null;
  validTo: string | null;
  status: MemoryFactStatus;
  invalidatedAt: string | null;
  invalidationReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MemorySource {
  id: string;
  factId: string;
  sourceResource: string;
  sourceRecordId: string | null;
  sourceUrl: string | null;
  excerpt: string | null;
  note: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MemoryEntityDetail {
  entity: MemoryEntity;
  facts: MemoryFact[];
  factsPage?: { has_more: boolean; next_cursor: string | null };
}

export interface MemoryFactDetail {
  fact: MemoryFact;
  sources: MemorySource[];
  sourcesPage?: { has_more: boolean; next_cursor: string | null };
}

export interface MemoryEntityMergeResult {
  entity: MemoryEntity;
  redirectedFacts: number;
  selfLoops: number;
}

export interface DashboardSummary {
  openTasks: number;
  dueToday: number;
  memories: number;
  recentTasks: Task[];
  recentMemories: Memory[];
}

export interface ApiError {
  error: string;
}

export interface UiPreferences {
  homeModuleOrder: import("./home-modules").HomeModuleId[];
  appearanceMode: import("./theme").AppearanceMode;
  uiLanguage: import("./locale").UiLanguage;
  chineseFont: import("./font-preferences").ChineseFont;
  englishFont: import("./font-preferences").EnglishFont;
  updatedAt: string;
}

export type MealReminderType = "breakfast" | "lunch" | "dinner";

export interface MealReminderRule {
  mealType: MealReminderType;
  remindAt: string;
  enabled: boolean;
  updatedAt: string;
}

export type ChatRole = "user" | "assistant";
export type AvatarType = "default" | "emoji" | "image";

export interface ChatPreferences {
  userDisplayName: string;
  userAvatarType: AvatarType;
  userAvatarValue: string;
  assistantDisplayName: string;
  assistantAvatarType: AvatarType;
  assistantAvatarValue: string;
  showUserName: boolean;
  showAssistantName: boolean;
  showAvatars: boolean;
}

export interface AiSettings extends ChatPreferences {
  providerPreset: string;
  providerName: string;
  baseUrl: string;
  model: string;
  hasApiKey: boolean;
  maskedApiKey: string | null;
  enabled: boolean;
  temperature: number;
  systemPrompt: string;
  responseLength: "brief" | "balanced" | "detailed";
  initiative: "quiet" | "balanced" | "active";
  allowSuggestions: boolean;
  allowTeasing: boolean;
  includeTasks: boolean;
  includeMemories: boolean;
  allowWriteActions: boolean;
  updatedAt: string;
}

export interface AiModelConfig {
  id: number;
  providerId: number;
  modelId: string;
  displayName: string;
  enabled: boolean;
  isDefault: boolean;
  capabilities: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface AiProvider {
  id: number;
  name: string;
  providerType: string;
  baseUrl: string;
  enabled: boolean;
  hasApiKey: boolean;
  maskedApiKey: string | null;
  models: AiModelConfig[];
  createdAt: string;
  updatedAt: string;
}

export interface ChatSession {
  id: number;
  title: string;
  model: string | null;
  providerId: number | null;
  modelConfigId: number | null;
  providerName: string | null;
  modelDisplayName: string | null;
  createdAt: string;
  updatedAt: string;
  preview: string;
  messageCount: number;
}

export interface ChatMessage {
  id: number;
  sessionId: number;
  role: ChatRole;
  content: string;
  model: string | null;
  providerId: number | null;
  modelConfigId: number | null;
  createdAt: string;
}

export type InboxStatus = "inbox" | "processed" | "archived";
export interface InboxItem {
  id: number;
  content: string;
  status: InboxStatus;
  source: string;
  processedAt: string | null;
  convertedType: string | null;
  convertedId: number | null;
  createdAt: string;
  updatedAt: string;
}

export type TimelineSourceType = "food" | "drink" | "tracker" | "cat" | "health" | "training" | "person" | "subscription" | "media" | "chronicle" | "calendar" | "journal";

export interface TimelineEvent {
  association?: import("./timeline-association").TimelineAssociation;
  id: string;
  eventType: string;
  sourceType: TimelineSourceType;
  sourceId: number | string;
  title: string;
  detail: string;
  occurredAt: string;
  hasExplicitTime: boolean;
  endAt: string | null;
  href: string;
  relatedPeople: Array<number | string>;
  relatedPets: Array<number | string>;
  metadata: Record<string, unknown>;
}

export interface TimelineMonthSummary {
  month: string;
  days: Record<string, TimelineDaySummary>;
  periods: MenstrualPeriod[];
}

export type TaskReminderTriggerType = "absolute" | "relative";
export interface TaskReminder {
  id: number;
  taskId: number;
  reminderId: number | null;
  triggerType: TaskReminderTriggerType;
  absoluteDate: string | null;
  absoluteTime: string | null;
  relativeTo: "due" | null;
  offsetMinutes: number | null;
  timezone: string;
  repeatWhileOverdue: boolean;
  deliveryChannel: "pwa" | "apple_reminders";
  createdAt: string;
  updatedAt: string;
}

export type CalendarEventStatus = "confirmed" | "tentative" | "cancelled";
export interface CalendarEvent {
  calendarSource?: { name: string; color?: string };
  id: number;
  title: string;
  notes: string;
  startAt: string;
  endAt: string;
  isAllDay: boolean;
  timezone: string | null;
  location: string;
  status: CalendarEventStatus;
  createdAt: string;
  updatedAt: string;
}

export type MemoryRecallChannel = "exact" | "literal" | "lexical" | "graph";
export interface MemoryRecallHit extends MemoryFactDetail {
  subject: MemoryEntity;
  objectEntity: MemoryEntity | null;
  perspectiveEntity: MemoryEntity | null;
  channels: MemoryRecallChannel[];
  score: number;
  explanation: string;
}

export interface MemoryGraphSnapshot {
  entities: MemoryEntity[];
  facts: MemoryFact[];
  sources: MemorySource[];
  candidates: MemoryFactCandidate[];
}

export interface TimelineDaySummary {
  count: number;
  highlighted: boolean;
}

export type TrackerTimeType = "point" | "range";
export type TrackerIconType = "default" | "image";
export type TrackerFieldType = "number" | "single_select" | "multi_select" | "text" | "boolean" | "rating" | "time_range";
export type TrackerGoalOperator = "<=" | ">=" | "=";
export type TrackerPeriodType = "daily" | "weekly" | "monthly" | "yearly" | "custom";
export type TrackerReminderMode = "standard" | "missing";

export interface Tracker {
  id: number;
  name: string;
  icon: string;
  iconType: TrackerIconType;
  iconValue: string;
  groupName: string;
  timeType: TrackerTimeType;
  quickCaptureEnabled: boolean;
  statsConfig: Record<string, unknown>;
  archivedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TrackerField {
  id: number;
  trackerId: number;
  key: string;
  name: string;
  type: TrackerFieldType;
  required: boolean;
  defaultValue: unknown;
  options: string[];
  showAfterQuickCapture: boolean;
  includeInStats: boolean;
  sortOrder: number;
  unit: string;
  precision: number;
  config: Record<string, unknown>;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TrackerEntry {
  id: number;
  trackerId: number;
  occurredAt: string;
  endAt: string | null;
  values: Record<string, unknown>;
  note: string;
  createdAt: string;
  updatedAt: string;
}

export interface TrackerGoal {
  id: number;
  trackerId: number;
  operator: TrackerGoalOperator;
  targetValue: number;
  periodType: TrackerPeriodType;
  customPeriod: string;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface TrackerReminder {
  id: number;
  trackerId: number;
  reminderMode: TrackerReminderMode;
  configuredTime: string;
  periodDays: number;
  anchorDate: string;
  nextDueAt: string;
  timezone: string;
  reminderId: number | null;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface TrackerStats {
  today: number;
  week: number;
  month: number;
  year: number;
  total: number;
  lastOccurredAt: string | null;
  reminderDue: boolean;
}

export interface TrackerHeatmapDay {
  date: string;
  count: number;
}

export interface TrackerDistributionItem {
  key: string;
  label: string;
  count: number;
  percentage: number;
}

export interface TrackerNumericInsight {
  fieldKey: string;
  name: string;
  unit: string;
  count: number;
  average: number;
  minimum: number;
  maximum: number;
  latest: number;
}

export interface TrackerChoiceInsight {
  fieldKey: string;
  name: string;
  values: TrackerDistributionItem[];
}

export interface TrackerInsights {
  heatmap: TrackerHeatmapDay[];
  monthly: TrackerDistributionItem[];
  weekdays: TrackerDistributionItem[];
  dayParts: TrackerDistributionItem[];
  activeDays: number;
  numericFields: TrackerNumericInsight[];
  choiceFields: TrackerChoiceInsight[];
}

export interface TrackerSummary extends Tracker {
  stats: TrackerStats;
}

export type MealType = "breakfast" | "lunch" | "dinner" | "snack" | "late_night";
export type FoodScene = "home" | "delivery" | "restaurant" | "packaged_food" | "other";
export const TASTE_RATINGS = ["love", "good", "neutral", "dislike"] as const;
export type TasteRating = typeof TASTE_RATINGS[number];
export type EstimateConfidence = "high" | "medium" | "low";
export type MealDrink = { id: number; name: string; consumedVolumeMl: number | null; estimatedKcal: number | null };
export interface FoodLog {
  mealDrink?: MealDrink | null;
  consumedWeightG?: number | null;
  originalOccurredAt?: string;
  originalHasExplicitTime?: boolean;
  calendarMeal?: { id: number; title: string; startAt: string; endAt: string; notes: string };
  foodLibraryId?: number | null;
  foodLibraryItems?: FoodConsumption[];
  foodKcalMode?: "auto" | "manual";
  id: number;
  occurredAt: string;
  occurredHasExplicitTime?: boolean;
  mealType: MealType;
  title: string;
  description: string;
  scene: FoodScene;
  rating: TasteRating | null;
  estimatedKcal: number | null;
  kcalMin: number | null;
  kcalMax: number | null;
  confidence: EstimateConfidence;
  imageUrl: string | null;
  attachmentId: string | null;
  foodPlaceId?: number | null;
  foodDishId?: number | null;
  foodDishIds?: number[];
  foodDishes?: { id: number; name: string; foodPlaceId?:number; foodLibraryId?:number|null }[];
  foodPlaceIds?: number[];
  foodPlaces?: { id:number; name:string; branch:string; city:string }[];
  foodPlaceName?: string | null;
  foodPlaceBranch?: string | null;
  foodPlaceCity?: string | null;
  foodPlaceLocation?: string | null;
  foodDishName?: string | null;
  createdAt: string;
  updatedAt: string;
}

export const FOOD_PLACE_STATUSES = ["frequent", "occasional", "paused", "avoid", "closed"] as const;
export type FoodPlaceStatus = typeof FOOD_PLACE_STATUSES[number];
export interface FoodPlace {
  kind?: "restaurant" | "drink" | "retail" | "homemade" | "other";
  scope?: "brand" | "branch" | "virtual";
  address?: string;
  /** Number of linked Food and Drink records; never manually edited. */
  frequency?: number;
  serviceType?: "food" | "drink" | "both";
  drinkMenuCount?: number;
  id: number;
  name: string;
  branch: string;
  city: string;
  location: string;
  category: string;
  rating: TasteRating | null;
  status: FoodPlaceStatus;
  notes: string;
  archivedAt: string | null;
  dishCount: number;
  foodVisitCount?: number;
  drinkVisitCount?: number;
  visitCount: number;
  lastVisitedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface FoodDish {
  foodLibraryId?: number | null;
  drinkType?: Exclude<DrinkType, "water"> | null;
  kind?: "food" | "drink";
  id: number;
  foodPlaceId: number;
  name: string;
  category: string;
  rating: TasteRating | null;
  recommended: boolean;
  notes: string;
  archivedAt: string | null;
  eatCount: number;
  lastEatenAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface FoodPlaceDetail {
  packagedFood?: { item: FoodLibraryItem; recordCount: number; lastRecordedAt: string | null }[];
  place: FoodPlace;
  dishes: FoodDish[];
  recentFoodLogs: FoodLog[];
  recentDrinkLogs: DrinkLog[];
  drinkMenu: FoodDish[];
}

export type FoodCategory = "staple" | "dish" | "snack" | "drink" | "other";
export type FoodReferenceType = "per_100g" | "per_100ml" | "per_serving";
export type FoodQuantityUnit = "g" | "ml" | "serving";
export type FoodNutritionReference = Pick<FoodLibraryItem, "referenceType" | "referenceEnergyKj" | "referenceKcal" | "servingWeight" | "servingKcal"> & { drinkProduct?: {brand:string;name:string;portion:string;variants:DrinkVariant[]} };
export interface FoodConsumption {
  /** Entry-form hint, not part of a saved nutrition snapshot. */
  packaged?: boolean;
  foodLibraryId: number;
  quantity: number | null;
  unit: FoodQuantityUnit;
  item?: { id: number; name: string; brand: string; foodPlaceId?: number|null };
  nutritionReference?: FoodNutritionReference;
  calculatedKcal?: number | null;
}
export type FoodDataSource = "package_label" | "official" | "estimated" | "manual";
export interface DrinkVariant {
  sugarLevel: Exclude<SugarLevel,"">;
  temperature: DrinkTemperature;
  servingMl: number|null;
  kcal: number;
  kcalMin: number|null;
  kcalMax: number|null;
  confidence: EstimateConfidence;
  dataSource: FoodDataSource;
}
export interface FoodLibraryItem {
  drinkVariants?: DrinkVariant[];
  foodPlaceId?: number | null;
  drinkType?: Exclude<DrinkType, "water"> | null;
  id: number;
  name: string;
  brand: string;
  category: FoodCategory;
  defaultPortion: string;
  /** null/omitted = automatic; applies to new portions only. */
  defaultQuantityUnit?: FoodQuantityUnit | null;
  referenceType: FoodReferenceType;
  referenceEnergyKj: number | null;
  referenceKcal: number | null;
  servingWeight: number | null;
  servingKcal: number | null;
  dataSource: FoodDataSource;
  notes: string;
  archivedAt: string | null;
  updatedAt: string;
}

export type HealthRecordType = "symptom" | "medication" | "visit" | "test" | "condition" | "treatment" | "measurement" | "note";
export type HealthRecordStatus = "active" | "resolved";
export type HealthRecordDetailValue = string | number | boolean | null;
export type HealthRecordDetails = Record<string, HealthRecordDetailValue>;
export type SymptomChange = "better" | "same" | "worse" | "recovered" | "reopened" | "note";
export type SymptomFollowUp = {
  id: number;
  occurredAt: string;
  hasExplicitTime: boolean;
  change: SymptomChange;
  notes: string;
  severity?: "mild" | "moderate" | "severe";
};
export type SymptomLink = { kind: "record" | "dose"; id: number };
export type SymptomEpisode = {
  updates: SymptomFollowUp[];
  links: SymptomLink[];
  lastAt?: string;
  nextId?: number;
  baseline?: Pick<HealthRecord, "status" | "endedAt" | "endedHasExplicitTime">;
};
export interface HealthRecord {
  episode?: SymptomEpisode;
  id: number;
  occurredAt: string;
  occurredHasExplicitTime: boolean;
  type: HealthRecordType;
  title: string;
  summary: string;
  status: HealthRecordStatus;
  startedAt: string | null;
  startedHasExplicitTime: boolean;
  endedAt: string | null;
  endedHasExplicitTime: boolean;
  details: HealthRecordDetails;
  createdAt: string;
  updatedAt: string;
}

export const ONGOING_HEALTH_RECORD_TYPES = ["symptom", "condition", "medication", "treatment"] as const;
export type TrainingType = "cardio" | "strength" | "mixed";
export const MAX_TRAINING_WORKOUTS = 30;
export const TRAINING_BODY_PARTS = ["胸", "背", "腿", "肩", "手臂", "核心", "全身", "其他"] as const;
export type TrainingBodyPart = typeof TRAINING_BODY_PARTS[number];
export interface TrainingPlanDay {
  courseName?: string;
  courseTeacher?: string;
  id: string;
  name: string;
  trainingType: TrainingType;
  bodyParts: TrainingBodyPart[];
  durationMinutes: number | null;
  content: string;
  videoUrls: string[];
  videoTitles?: Record<string, string>;
  videoTeachers?: Record<string, string>;
  videoLibraryIds?: Record<string, number>;
  exercises?: TrainingExercise[];
  shortVersion?: { durationMinutes: number | null; videos: TrainingVideoRef[]; content?: string; exercises?: TrainingExercise[] };
}
export interface TrainingExercise {
  id: string;
  name: string;
  phase?: "warmup" | "training";
  libraryId?: number;
  image?: string;
  sets: number | null;
  target: string;
}
export type TrainingExercisePreset = Pick<TrainingExercise, "name" | "sets" | "target" | "phase" | "libraryId" | "image">;
export interface TrainingExerciseLog extends TrainingExercise {
  completedSets: number;
  completed: boolean;
}
export type TrainingVideoRef = { url: string; title?: string; teacher?: string; libraryId?: number };
export interface TrainingSessionDetails {
  plan: { name: string; dayName: string; dayNumber: number; content: string } | null;
  workoutLogIds?: number[];
  exercises: TrainingExerciseLog[];
  videos: (TrainingVideoRef & { completed: boolean })[];
}
export interface TrainingPlan {
  name: string;
  days: TrainingPlanDay[];
  currentDayId: string | null;
  version: number;
  updatedAt: string;
}
export interface TrainingLog {
  id: number;
  occurredAt: string;
  occurredHasExplicitTime: boolean;
  trainingType: TrainingType;
  bodyParts: TrainingBodyPart[];
  teacher: string;
  course: string;
  durationMinutes: number | null;
  notes: string;
  sessionDetails?: TrainingSessionDetails | null;
  trainingContent?: string;
  workout?: import("./healthkit-read").HealthKitReadChange | null;
  workoutDeleted?: boolean;
  detailsCompletedAt?: string | null;
  planCompleted?: boolean;
  createdAt: string;
  updatedAt: string;
}
export interface TrainingInputSuggestions {
  exclusions?: TrainingSuggestionExclusion[];
  teachers: string[];
  courses: string[];
  presets: TrainingPreset[];
  exercises?: string[];
  exercisePresets?: TrainingExercisePreset[];
  previousExercises?: TrainingExercisePreset[];
}
export type TrainingSuggestionKind = "teacher" | "course" | "exercise";
export type TrainingSuggestionExclusion = { kind: TrainingSuggestionKind; value: string };
export interface TrainingPreset {
  trainingType: TrainingType;
  bodyParts: TrainingBodyPart[];
  teacher: string;
  course: string;
  durationMinutes: number | null;
  useCount: number;
  lastUsedAt: string;
}

export type WeightSource = "manual" | "apple_health";
export interface WeightRecord {
  id: number;
  occurredAt: string;
  occurredHasExplicitTime: boolean;
  weightKg: number;
  source: WeightSource;
  healthKitSampleId: string | null;
  healthKitSourceBundle: string | null;
  healthKitSourceName: string | null;
  healthKitSyncIdentifier: string | null;
  healthKitSyncVersion: number;
  createdAt: string;
  updatedAt: string;
}

export type MemoryFactCandidateStatus = "pending" | "promoted" | "rejected";
export type MemoryFactCandidateProposer = "user" | "model" | "system" | "import";
export type MemoryFactReviewMode = "manual" | "user_confirmed";
export interface MemoryFactCandidate {
  id: string;
  proposedFact: Omit<MemoryFact, "id" | "status" | "invalidatedAt" | "invalidationReason" | "createdAt" | "updatedAt">;
  proposedSources: Array<Omit<MemorySource, "id" | "factId" | "createdAt" | "updatedAt">>;
  proposedBy: MemoryFactCandidateProposer;
  proposerModel: string | null;
  reviewMode: MemoryFactReviewMode;
  reviewClient: string | null;
  writtenBy: string | null;
  actor: string | null;
  client: string | null;
  requestId: string | null;
  status: MemoryFactCandidateStatus;
  reviewNote: string | null;
  promotedFactId: string | null;
  createdAt: string;
  reviewedAt: string | null;
}
export interface WeightSettings {
  targetWeightKg: number | null;
  reminderEnabled: boolean;
  reminderTime: string;
  updatedAt: string;
}

export interface MenstrualPeriod {
  id: number;
  startedOn: string;
  endedOn: string | null;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export type MenstrualFlow = "none" | "unspecified" | "light" | "medium" | "heavy";
export type MenstrualFlowSource = "manual" | "apple_health";
export type MenstrualFlowHealthKitSyncStatus = "pending" | "synced" | "pending_delete";
export interface MenstrualFlowRecord {
  id: number;
  periodId: number | null;
  occurredAt: string;
  endedAt: string;
  occurredHasExplicitTime: boolean;
  flow: MenstrualFlow;
  isCycleStart: boolean;
  notes: string;
  source: MenstrualFlowSource;
  healthKitSampleId: string | null;
  healthKitSourceBundle: string | null;
  healthKitSourceName: string | null;
  healthKitSyncIdentifier: string | null;
  healthKitSyncVersion: number;
  healthKitSyncStatus: MenstrualFlowHealthKitSyncStatus;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MedicationPreset {
  id: number;
  name: string;
  defaultDoseText: string;
  minReminderIntervalMinutes: number;
  reminderEnabled: boolean;
  periodLinkEnabled: boolean;
  notes: string;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MedicationDoseEvent {
  id: number;
  medicationPresetId: number;
  periodId: number | null;
  takenAt: string;
  medicationNameSnapshot: string;
  doseText: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export type MediaType = "movie" | "tv" | "anime" | "documentary" | "other";
export type MediaStatus = "planned" | "watching" | "completed" | "paused" | "dropped";
export type MediaRatingBase = "goat" | "dope" | "mid" | "nope" | "shit";
export type MediaRating = MediaRatingBase | `${MediaRatingBase}+` | `${MediaRatingBase}-`;
export interface MediaSeries {
  id: number;
  name: string;
  itemCount: number;
  createdAt: string;
  updatedAt: string;
}
export interface MediaItem {
  id: number;
  title: string;
  originalTitle: string | null;
  translatedTitle: string | null;
  mediaType: MediaType;
  status: MediaStatus;
  rating: MediaRating | null;
  isFavorite: boolean;
  note: string | null;
  coverUrl: string | null;
  seriesId: number | null;
  seriesName: string | null;
  seasonNumber: number | null;
  seasonTitle: string | null;
  createdAt: string;
  updatedAt: string;
}
export interface MediaViewing {
  id: number;
  mediaId: number;
  watchedDate: string;
  viewingNumber: number;
  createdAt: string;
}
export interface MediaListItem extends MediaItem {
  latestWatchedDate: string | null;
  viewingCount: number;
}
export interface MediaDetail extends MediaItem {
  viewings: MediaViewing[];
}

export type ChronicleSource = "manual" | "chatgpt";
export interface ChronicleEntry {
  id: number;
  date: string;
  title: string;
  contentMd: string;
  source: ChronicleSource;
  createdAt: string;
  updatedAt: string;
}

export type DailyJournalMood = -2 | -1 | 0 | 1 | 2;
export type DailyJournalEnergy = 1 | 2 | 3;
export type DailyJournalEmotion = "happy" | "excited" | "relaxed" | "grateful" | "neutral" | "low" | "sad" | "irritated" | "angry" | "anxious" | "lonely" | "surprised";
export interface DailyJournalEntry {
  id: number;
  date: string;
  content: string;
  moodScore: DailyJournalMood | null;
  energyLevel: DailyJournalEnergy | null;
  hasFullDiary: boolean;
  emotion: DailyJournalEmotion | null;
  createdAt: string;
  updatedAt: string;
}

export type ProjectStatus = "active" | "paused" | "archived";
export interface Project {
  id: number;
  name: string;
  description: string | null;
  status: ProjectStatus;
  doingCount: number;
  toSolveCount: number;
  ideaCount: number;
  createdAt: string;
  updatedAt: string;
}

export type ProjectItemType = "feature" | "bug" | "ui" | "migration" | "research" | "tech_debt" | "other";
export type ProjectItemStatus = "idea" | "to_solve" | "doing" | "blocked" | "done" | "verified" | "dropped";

export type SubscriptionStatus = "active" | "paused" | "ended";
export type SubscriptionIntervalUnit = "day" | "week" | "month" | "year";
export interface Subscription {
  /** Absent on legacy snapshots, which always use recurring semantics. */
  mode?: "recurring" | "manual";
  expiresOn?: string | null;
  latestPayment?: SubscriptionPayment | null;
  id: number;
  name: string;
  /** Versioned private image key; absent on records created before icon uploads. */
  iconPath?: string;
  currentAmountMinor: number;
  currency: string;
  billingIntervalValue: number;
  billingIntervalUnit: SubscriptionIntervalUnit;
  startedOn: string;
  nextRenewalOn: string;
  status: SubscriptionStatus;
  autoRenew: boolean;
  reminderEnabled: boolean;
  reminderDaysBefore: number;
  reminderTime: string | null;
  reminderId: number | null;
  notes: string;
  pausedAt: string | null;
  endedAt: string | null;
  totalSpentMinor: number;
  spendByCurrency: Record<string, number>;
  paymentCount: number;
  latestPriceChange: SubscriptionPriceChange | null;
  createdAt: string;
  updatedAt: string;
}
export interface SubscriptionPayment {
  purchaseKey?: string | null;
  validUntil?: string | null;
  purchasedValue?: number | null;
  purchasedUnit?: SubscriptionIntervalUnit | null;
  bonusValue?: number | null;
  bonusUnit?: SubscriptionIntervalUnit | null;
  id: number;
  subscriptionId: number;
  scheduledFor: string;
  paidOn: string;
  amountMinor: number;
  currency: string;
  note: string;
  createdAt: string;
}
export interface SubscriptionPriceChange {
  id: number;
  subscriptionId: number;
  effectiveOn: string;
  oldAmountMinor: number;
  newAmountMinor: number;
  oldCurrency: string;
  newCurrency: string;
  createdAt: string;
}
export interface SubscriptionDetail extends Subscription {
  payments: SubscriptionPayment[];
  priceChanges: SubscriptionPriceChange[];
}
export interface ProjectItem {
  id: number;
  projectId: number;
  projectName?: string;
  title: string;
  description: string | null;
  type: ProjectItemType;
  status: ProjectItemStatus;
  module: string | null;
  priority: string | null;
  nextStep: string | null;
  resolution: string | null;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
  verifiedAt: string | null;
  updatedAt: string;
}

export interface MigrationTrace {
  sourceSystem: string | null;
  sourceId: string | null;
  sourceUrl: string | null;
  importedAt: string | null;
}

export type MemoType = "basic" | "supplement" | "event" | "note";
export type MemoStatus = "active" | "merged" | "archived" | "historical";
export interface Memo extends MigrationTrace {
  id: number;
  title: string;
  content: string;
  type: MemoType;
  status: MemoStatus;
  tags: string[];
  eventDate: string | null;
  confirmedAt: string | null;
  mergedIntoId: number | null;
  createdAt: string;
  updatedAt: string;
}

export type DrinkType = "coffee" | "milk_tea" | "tea" | "soda" | "juice" | "water" | "alcohol" | "other";
export const SUGAR_LEVELS = ["无糖", "微糖", "半糖", "少糖", "标准", "多糖"] as const;
export type SugarLevel = "" | typeof SUGAR_LEVELS[number];
export const DRINK_TEMPERATURES = ["normal_ice", "less_ice", "no_ice", "room_temperature", "hot"] as const;
export type DrinkTemperature = typeof DRINK_TEMPERATURES[number];
export const DRINK_KCAL_MODES = ["auto", "serving", "manual"] as const;
export type DrinkKcalMode = typeof DRINK_KCAL_MODES[number];
export interface DrinkLog {
  drinkKcalMode?: DrinkKcalMode | null;
  customName?: string | null;
  consumedVolumeMl?: number | null;
  nutritionReference?: FoodNutritionReference | null;
  drinkMenuId?: number | null;
  drinkMenuName?: string | null;
  foodPlaceId?: number | null;
  foodPlaceName?: string | null;
  foodPlaceBranch?: string | null;
  foodPlaceCity?: string | null;
  foodPlaceLocation?: string | null;
  id: number;
  occurredAt: string;
  occurredHasExplicitTime: boolean;
  name: string;
  drinkType: DrinkType;
  sugarLevel: string;
  temperature: DrinkTemperature | null;
  rating: TasteRating | null;
  estimatedKcal: number | null;
  kcalMin: number | null;
  kcalMax: number | null;
  confidence: EstimateConfidence;
  foodLibraryId: number | null;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export type LimitPeriod = "daily" | "weekly" | "monthly";
export interface DrinkInputSuggestions {
  names: string[];
}
export interface DrinkPreferenceSummary {
  totalRecords: number;
  commonTypes: Array<{ value: DrinkType; count: number }>;
  commonDrinks: Array<{ name: string; sourceName: string; count: number; sourceKey?: string }>;
  preferredDrinks: Array<{ name: string; sourceName: string; count: number; score: number; ratingCount: number; sourceKey?: string }>;
  commonPlaces: Array<{ value: string; count: number }>;
  sugarTendency: Array<{ value: string; count: number }>;
  temperatureTendency: Array<{ value: DrinkTemperature; count: number }>;
  recent: DrinkLog[];
}
export interface DrinkLimit {
  id: number;
  name: string;
  targetType: string;
  period: LimitPeriod;
  limitValue: number;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export type LimitState = "within_limit" | "near_limit" | "reached_limit" | "exceeded_limit";
export interface DrinkLimitStatus {
  limit: DrinkLimit;
  count: number;
  state: LimitState;
}

export interface DailyNutritionSummary {
  date: string;
  estimatedIntakeKcal: number;
  intakeMin: number;
  intakeMax: number;
  restingEnergyKcal: number | null;
  activeEnergyKcal: number | null;
  totalExpenditureKcal: number | null;
  energyBalance: number | null;
  energyBalanceMin: number | null;
  energyBalanceMax: number | null;
  confidence: EstimateConfidence;
  notes: string;
  manualRestingEnergyKcal?: number | null;
  manualActiveEnergyKcal?: number | null;
  healthKitRestingEnergyKcal?: number | null;
  healthKitActiveEnergyKcal?: number | null;
  restingEnergySource?: "manual" | "apple_health" | null;
  activeEnergySource?: "manual" | "apple_health" | null;
  healthKitLastIngestedAt?: string | null;
}

export type PetSex = "female" | "male" | "unknown";
export interface Pet {
  id: number;
  name: string;
  avatarUrl: string;
  sex: PetSex | null;
  birthday: string | null;
  adoptionDate: string | null;
  notes: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export type CatFoodCategory = "dry" | "wet" | "treat" | "supplement" | "other";
export type CatFoodAmountUnit = "g" | "ml" | "piece";

export interface CatFoodItem {
  id: number;
  name: string;
  brand: string;
  category: CatFoodCategory;
  flavor: string;
  notes: string;
  lowStockThresholdPackages: number;
  restockIntervalDays: number | null;
  restockLeadDays: number;
  restockReminderTime: string | null;
  restockReminderId: number | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CatFoodPurchase {
  id: number;
  itemId: number;
  purchasedOn: string;
  merchant: string;
  packageCount: number;
  remainingPackageCount: number;
  amountPerPackage: number;
  amountUnit: CatFoodAmountUnit;
  paidAmountMinor: number;
  currency: "CNY";
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface CatFoodPricePoint extends CatFoodPurchase {
  normalizedPriceMinor: number;
  normalizedUnit: "kg" | "L" | "piece";
  changePercent: number | null;
  isBestPrice: boolean;
}

export interface CatFoodCadenceSuggestion {
  intervalDays: number;
  intervals: number[];
}

export interface CatFoodSummary extends CatFoodItem {
  purchases: CatFoodPricePoint[];
  latestPurchase: CatFoodPricePoint | null;
  bestPriceMinor: number | null;
  stockPackages: number;
  stockByUnit: Partial<Record<CatFoodAmountUnit, number>>;
  cadenceSuggestion: CatFoodCadenceSuggestion | null;
  stockState: "empty" | "low" | "available";
}

export type CatEventType = "deworming" | "grooming" | "care" | "note" | "cleaning" | "shared_note";
export interface CatEvent {
  id: number;
  petId: number | null;
  eventType: CatEventType;
  occurredAt: string;
  occurredHasExplicitTime: boolean;
  title: string;
  note: string;
  sourceType: string | null;
  sourceId: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface CatSymptom {
  id: number;
  petId: number;
  occurredAt: string;
  occurredHasExplicitTime: boolean;
  title: string;
  severity: string;
  description: string;
  bodyArea: string;
  note: string;
  createdAt: string;
  updatedAt: string;
}

export interface CatVetVisit {
  id: number;
  petId: number;
  occurredAt: string;
  occurredHasExplicitTime: boolean;
  clinic: string;
  doctor: string;
  reason: string;
  symptoms: string;
  diagnosis: string;
  examinations: string;
  treatment: string;
  prescriptions: string;
  cost: number | null;
  followUpAt: string | null;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface CatMedication {
  id: number;
  petId: number;
  name: string;
  dose: string;
  unit: string;
  frequencyText: string;
  startedAt: string;
  startedHasExplicitTime: boolean;
  endedAt: string | null;
  endedHasExplicitTime: boolean;
  reason: string;
  active: boolean;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface CatMeasurement {
  id: number;
  petId: number;
  occurredAt: string;
  occurredHasExplicitTime: boolean;
  measurementType: string;
  value: number;
  unit: string;
  note: string;
  createdAt: string;
  updatedAt: string;
}

export type CatRecordKind = "event" | "symptom" | "vet_visit" | "medication" | "measurement";
export interface CatTimelineEntry {
  id: number;
  kind: CatRecordKind;
  petId: number | null;
  occurredAt: string;
  occurredHasExplicitTime: boolean;
  eventType: string;
  title: string;
  summary: string;
  metadata: Record<string, unknown>;
}

export type ReminderTargetType = "cat" | "cat_household" | "cat_food" | "tracker" | "health" | "subscription" | "task" | "important_date";
export type ReminderScheduleType = "one_time" | "interval" | "course";
export type ReminderIntervalUnit = "hour" | "day" | "week" | "month";
export type CatRoutineScope = "cat" | "household";
export type CatRoutineRecurrenceMode = "completion" | "fixed";
export type NotificationStatus = "scheduled" | "sent" | "cancelled" | "failed" | "completed";
export type NotificationDeliveryStatus = "sent" | "failed" | "cancelled";
export type ReminderOccurrenceAction = "completed" | "skipped";
export interface CatRoutine {
  id: number;
  scope: CatRoutineScope;
  petId: number | null;
  title: string;
  intervalValue: number;
  intervalUnit: Exclude<ReminderIntervalUnit, "hour">;
  recurrenceMode: CatRoutineRecurrenceMode;
  anchorDate: string;
  firstDueDate: string;
  nextDueDate: string;
  configuredReminderTime: string;
  timezone: string;
  firstDueAt: string;
  lastCompletedAt: string | null;
  lastCompletedOn?: string | null;
  undoableEventId?: number | null;
  nextDueAt: string;
  reminderLeadMinutes: number;
  repeatWhileOverdue: boolean;
  notes: string;
  enabled: boolean;
  reminderId: number | null;
  createdAt: string;
  updatedAt: string;
}
export interface Reminder {
  id: number;
  title: string;
  targetType: ReminderTargetType;
  targetId: number | null;
  sourceType: string | null;
  sourceId: number | null;
  scheduleType: ReminderScheduleType;
  startsAt: string;
  nextDueAt: string | null;
  overdueAfter?: string | null;
  dueHasExplicitTime: boolean;
  intervalValue: number | null;
  intervalUnit: ReminderIntervalUnit | null;
  timesOfDay: string[];
  endsAt: string | null;
  timezone: string;
  note: string;
  leadTimeMinutes: number;
  repeatWhileOverdue: boolean;
  deliveryChannel?: "pwa" | "apple_reminders";
  status: NotificationStatus;
  isActive: boolean;
  lastCompletedAt: string | null;
  snoozedUntil: string | null;
  lastNotifiedAt: string | null;
  sentAt: string | null;
  cancelledAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ReminderOccurrence {
  id: number;
  reminderId: number;
  action: ReminderOccurrenceAction;
  scheduledFor: string;
  actedAt: string;
  completedOn?: string | null;
  createdEventId: number | null;
  createdAt: string;
}

export interface DueReminder extends Reminder {
  subjectLabel: string;
  dueAt: string;
  overdueMs: number;
}

export interface ScheduledNotification extends Reminder {
  subjectLabel: string;
  scheduledAt: string;
  sourceLabel: string;
  isRoutine: boolean;
}

export interface NativeNotificationSchedule {
  id: string;
  title: string;
  body: string;
  triggerAt: string;
}

export interface NotificationDelivery {
  id: number;
  reminderId: number | null;
  title: string;
  sourceType: string | null;
  sourceId: number | null;
  targetType: ReminderTargetType | "food";
  targetId: number | null;
  scheduledAt: string;
  scheduledHasExplicitTime: boolean;
  sentAt: string | null;
  status: NotificationDeliveryStatus;
  createdAt: string;
}

export interface PushSubscriptionRecord {
  id: number;
  endpoint: string;
  p256dh: string;
  auth: string;
  createdAt: string;
  lastUsedAt: string;
}

export type RelationEventType = "expense" | "gift" | "repayment" | "favor" | "interaction";
export type RelationPartyType = "self" | "person";
export type RelationFlowType = "advance" | "treat" | "gift" | "repayment" | "favor";

export interface RelationPerson {
  id: number;
  name: string;
  nickname: string | null;
  relationLabel: string | null;
  closenessRank: 1 | 2 | 3 | 4 | 5 | null;
  relationshipStatus: "active" | "ended";
  photoPath: string | null;
  birthday: string | null;
  birthdayDayId?: number | null;
  photoCrop?: RelationPhotoCrop;
  likes: string | null;
  avoid: string | null;
  note: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface RelationEventParty {
  id: number;
  partyType: RelationPartyType;
  personId: number | null;
  shareAmountMinor: number | null;
  paidAmountMinor: number | null;
}

export type RelationGiftDirection = "out" | "in";
export interface RelationEventItem { id: number; label: string; amountMinor: number | null; sortOrder: number }
export interface RelationEventFlow {
  id: number;
  fromPartyId: number;
  toPartyId: number;
  flowType: RelationFlowType;
  amountMinor: number;
  settlesFlowId: number | null;
  note: string | null;
}

export interface RelationEvent {
  courtesies?: import("./relation-courtesies").Courtesy[];
  id: number;
  eventType: RelationEventType;
  giftDirection?: RelationGiftDirection | null;
  giftTracked?: boolean;
  giftPurchasedOn?: string | null;
  giftSentOn?: string | null;
  giftDayId?: number | null;
  giftOccasionOn?: string | null;
  sentGiftIds?: number[];
  giftMeetingId?: number | null;
  title: string;
  note: string | null;
  occurredAt: string;
  occurredHasExplicitTime: boolean;
  currency: "CNY";
  totalAmountMinor: number | null;
  isInPerson: boolean | null;
  parties: RelationEventParty[];
  items: RelationEventItem[];
  flows: RelationEventFlow[];
  createdAt: string;
  updatedAt: string;
}

export interface PersonMemoryNote { id: number; personId: number; content: string; createdAt: string; updatedAt: string }
export interface RelationBalance { settlementMinor: number; socialMinor: number }
export interface RelationPersonSummary extends RelationPerson {
  balance: RelationBalance;
  latestEvent: RelationEvent | null;
  lastMetAt: string | null;
  lastMetHasExplicitTime: boolean | null;
}
