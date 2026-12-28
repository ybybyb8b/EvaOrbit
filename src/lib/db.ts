import {journalRow,journalFields} from "./journal.ts";
import { readRelationPhotoCrop } from "./relation-photo-crop";
import { trainingLibraryStorageKey } from "./training-library.ts";
import { normalizeNavigationOrder } from "./navigation-order";
import { ValidationError } from "./validation";
import { isDeepStrictEqual } from "node:util";
import { createHash } from "node:crypto";
import { importantDateColumns,importantDateFromRow, importantDateToRow, importantDateReminderAt, type ImportantDateInput } from "./important-dates";
import { parseImportantDate } from "./important-dates-validation";
import { chronicleSearchDates } from "./chronicle";
import { finishMemoryPage, memoryPageTables, prepareMemoryPage, type MemoryPageInput, type MemoryPageItem, type MemoryResource, type MemorySourceMatch } from "./memory-pagination";
import { assertMemorySourceEvidence, hasMemorySourceEvidence, parseMemoryCandidateSubmission, parseMemorySourceDraft, parseMemorySourcePatch } from "./memory-graph-validation";
import {sameSubscriptionPurchase} from "./subscription-purchase";
import type {NewSubscriptionPurchase} from "./repositories/types";
import { mergePlaceAddress } from "./place-menu";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { createSqliteEvaStore } from "./repositories/eva-sqlite";
import { randomUUID } from "node:crypto";
import { addCalendarInterval, dateInEvaOrbit, shiftDate, zonedDateTimeToUtc } from "./time";
import { catUndoEventId } from "./reminder-engine";
import { insightReportFromRow, insightVersionFromRow, type InsightReportWrite, type InsightPeriodType } from "./insight-reports";
import { insightRunFromRow, insightAttemptFromRow, insightAttemptSummaryFromRow, stableInsightJson, type InsightRunClaimInput, type InsightRunClaim } from "./insight-runs";
import type { InsightSnapshot } from "./insight-reports";
import { libraryEntryFromRow, type LibraryInput } from "./software-library";
import { parseTrainingPlanWrite, trainingDayDraft, type TrainingPlanWrite, type TrainingPlanCompletion } from "./training-plan";
import type { TrainingPlan } from "./types";
import { migrateFoodDrinkRecord } from "./food-drink-record-migration";
import fs from "node:fs";
import path from "node:path";
import { encryptAiApiKey, resolveAiApiKey } from "./ai-secret";
import { ConflictError } from "./errors";
import { readEpisode } from "./symptom-episode";
import { defaultCalendarInterpretation, parseCalendarInterpretation, type CalendarInterpretation } from "./calendar-interpretation";
import { defaultTimelineAssociation, parseTimelineAssociation, type TimelineAssociationSettings } from "./timeline-association";
import { maskApiKey } from "./ai-provider";
import { HOME_MODULE_IDS, normalizeHomeModuleOrder, type HomeModuleId } from "./home-modules";
import { normalizeAppearanceMode, type AppearanceMode } from "./theme";
import { normalizeUiLanguage, type UiLanguage } from "./locale";
import { englishFontStorageKey, normalizeChineseFont, normalizeEnglishFont, type ChineseFont, type EnglishFont } from "./font-preferences";
import type { AiModelConfig, AiProvider, AiSettings, CatEvent, CatMeasurement, CatMedication, CatRoutine, CatSymptom, CatVetVisit, ChatMessage, ChatPreferences, ChatRole, ChatSession, ChronicleEntry, DashboardSummary, DrinkLimit, DrinkLog, FoodDish, FoodLibraryItem, FoodLog, FoodPlace, HealthRecord, InboxItem, MealReminderRule, MedicationDoseEvent, MedicationPreset, MediaItem, MediaSeries, MediaViewing, Memo, Memory, MemoryEntity, MemoryFact, MemoryFactCandidate, MemorySource, MenstrualFlowRecord, MenstrualPeriod, NotificationDelivery, PersonMemoryNote, Pet, Project, ProjectItem, PushSubscriptionRecord, RelationEvent, RelationPerson, Reminder, ReminderOccurrence, Subscription, SubscriptionPayment, SubscriptionPriceChange, Task, TaskReminder, Tracker, TrackerEntry, TrackerField, TrackerGoal, TrackerReminder, TrainingLog, WeightRecord, WeightSettings } from "./types";
import type { RelationEventInput } from "./relations";
import type { CalendarEvent } from "./types";
import type { CatFoodItem, CatFoodPurchase } from "./types";
import type { CalendarEventListInput, CalendarEventPatch, NewCalendarEvent } from "./repositories/types";
import type { CatCompletionEdit, CatFoodItemPatch, CatFoodPurchasePatch, CatRoutineCompletion, NewCatFoodItem, NewCatFoodPurchase } from "./repositories/types";
import type { DailyJournalEntry } from "./types";
import type { DailyJournalEntryPatch, DailyJournalListInput, NewDailyJournalEntry } from "./repositories/types";
import type { AiModelConfigInput, AiProviderInput, AiSettingsInput, ChronicleEntryPatch, ChronicleListInput, FoodDishSearchOptions, FoodLibrarySearchOptions, FoodPlaceSearchOptions, HealthRecordListInput, MediaItemPatch, MediaListInput, MemoListInput, MemoPatch, MemoryEntityListInput, MemoryEntityPatch, MemoryFactCandidateListInput, MemoryFactListInput, MemoryFactPatch, MemorySourceListInput, MemorySourcePatch, NewChronicleEntry, NewFoodDish, NewFoodLog, NewFoodPlace, NewHealthRecord, NewMediaItem, NewMemo, NewMemoryEntity, NewMemoryFact, NewMemoryFactCandidate, NewMemorySource, NewProject, NewProjectItem, NewRelationPerson, NewSubscription, NewSubscriptionPayment, NewTrainingLog, ProjectItemListInput, ProjectItemPatch, ProjectListInput, ProjectPatch, RelationPersonPatch, SubscriptionListInput, SubscriptionPatch, TrainingLogListInput, TrainingLogPatch } from "./repositories/types";

type TaskRow = {
  id: number;
  title: string;
  notes: string;
  completed: number;
  completed_at: string | null;
  completed_on: string | null;
  due_date: string | null;
  due_time: string | null;
  reminder_id: number | null;
  priority: "low" | "medium" | "high";
  tags: string;
  created_at: string;
  updated_at: string;
};

type MemoryRow = {
  id: number;
  title: string;
  content: string;
  category: string;
  created_at: string;
  updated_at: string;
};

type AiSettingsRow = {
  provider_preset: string;
  provider_name: string;
  base_url: string;
  api_key_ciphertext: string | null;
  api_key_iv: string | null;
  api_key_auth_tag: string | null;
  model: string;
  enabled: number;
  temperature: number;
  system_prompt: string;
  response_length: "brief" | "balanced" | "detailed";
  initiative: "quiet" | "balanced" | "active";
  allow_suggestions: number;
  allow_teasing: number;
  include_tasks: number;
  include_memories: number;
  allow_write_actions: number;
  user_display_name: string;
  user_avatar_type: ChatPreferences["userAvatarType"];
  user_avatar_value: string;
  assistant_display_name: string;
  assistant_avatar_type: ChatPreferences["assistantAvatarType"];
  assistant_avatar_value: string;
  show_user_name: number;
  show_assistant_name: number;
  show_avatars: number;
  updated_at: string;
};

type ChatSessionRow = {
  id: number;
  title: string;
  model: string | null;
  provider_id: number | null;
  model_config_id: number | null;
  provider_name?: string | null;
  model_display_name?: string | null;
  created_at: string;
  updated_at: string;
  preview?: string | null;
  message_count?: number;
};

type ChatMessageRow = {
  id: number;
  session_id: number;
  role: ChatRole;
  content: string;
  model: string | null;
  provider_id: number | null;
  model_config_id: number | null;
  created_at: string;
};

type AiProviderRow = { id: number; name: string; provider_type: string; base_url: string; api_key_ciphertext: string | null; api_key_iv: string | null; api_key_auth_tag: string | null; enabled: number; created_at: string; updated_at: string };
type AiModelConfigRow = { id: number; provider_id: number; model_id: string; display_name: string; enabled: number; is_default: number; capabilities: string; created_at: string; updated_at: string };

export type InternalAiSettings = AiSettings & { apiKey: string; providerId: number | null; modelConfigId: number | null };

const legacyDbPath = path.join(process.cwd(), "data", "personal-hub.db");
const defaultDbPath = fs.existsSync(legacyDbPath) ? legacyDbPath : path.join(process.cwd(), "data", "eva-orbit.db");
const dbPath = process.env.EVAORBIT_SQLITE_PATH
  ? path.resolve(process.env.EVAORBIT_SQLITE_PATH)
  : process.env.PERSONAL_HUB_DB_PATH
    ? path.resolve(process.env.PERSONAL_HUB_DB_PATH)
    : defaultDbPath;

fs.mkdirSync(path.dirname(dbPath), { recursive: true });

const database = new DatabaseSync(dbPath);
export const evaStore = createSqliteEvaStore(database);
database.exec("PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON;");
database.exec("PRAGMA journal_mode = WAL;");

function sqliteHasColumn(table: string, column: string) {
  return (database.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name?: string }>).some((item) => item.name === column);
}

database.exec(`
  CREATE TABLE IF NOT EXISTS migrations (
    version INTEGER PRIMARY KEY,
    applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    completed INTEGER NOT NULL DEFAULT 0 CHECK (completed IN (0, 1)),
    due_date TEXT,
    priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high')),
    tags TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS memories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT '其他',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE INDEX IF NOT EXISTS idx_tasks_completed_due ON tasks(completed, due_date);
  CREATE INDEX IF NOT EXISTS idx_memories_category ON memories(category);
  INSERT OR IGNORE INTO migrations(version) VALUES (1);

  CREATE TABLE IF NOT EXISTS ai_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    provider_preset TEXT NOT NULL DEFAULT 'openai',
    provider_name TEXT NOT NULL DEFAULT 'OpenAI',
    base_url TEXT NOT NULL DEFAULT 'https://api.openai.com/v1',
    api_key TEXT NOT NULL DEFAULT '',
    model TEXT NOT NULL DEFAULT 'gpt-4o-mini',
    enabled INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0, 1)),
    temperature REAL NOT NULL DEFAULT 0.6,
    system_prompt TEXT NOT NULL DEFAULT '',
    include_tasks INTEGER NOT NULL DEFAULT 1 CHECK (include_tasks IN (0, 1)),
    include_memories INTEGER NOT NULL DEFAULT 1 CHECK (include_memories IN (0, 1)),
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS chat_sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL DEFAULT 'New conversation',
    model TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS chat_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id INTEGER NOT NULL REFERENCES chat_sessions(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
    content TEXT NOT NULL,
    model TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE INDEX IF NOT EXISTS idx_chat_messages_session ON chat_messages(session_id, id);
  INSERT OR IGNORE INTO ai_settings(id) VALUES (1);
  INSERT OR IGNORE INTO migrations(version) VALUES (2);
`);

const hasV3 = database.prepare("SELECT 1 FROM migrations WHERE version = 3").get();
if (!hasV3) {
  database.exec("ALTER TABLE ai_settings ADD COLUMN allow_write_actions INTEGER NOT NULL DEFAULT 0 CHECK (allow_write_actions IN (0, 1)); INSERT INTO migrations(version) VALUES (3);");
}

const hasV4 = database.prepare("SELECT 1 FROM migrations WHERE version = 4").get();
if (!hasV4) {
  database.exec(`
    ALTER TABLE ai_settings ADD COLUMN response_length TEXT NOT NULL DEFAULT 'balanced' CHECK (response_length IN ('brief', 'balanced', 'detailed'));
    ALTER TABLE ai_settings ADD COLUMN initiative TEXT NOT NULL DEFAULT 'quiet' CHECK (initiative IN ('quiet', 'balanced', 'active'));
    ALTER TABLE ai_settings ADD COLUMN allow_suggestions INTEGER NOT NULL DEFAULT 1 CHECK (allow_suggestions IN (0, 1));
    ALTER TABLE ai_settings ADD COLUMN allow_teasing INTEGER NOT NULL DEFAULT 1 CHECK (allow_teasing IN (0, 1));
    INSERT INTO migrations(version) VALUES (4);
  `);
}

database.exec(`
  CREATE TABLE IF NOT EXISTS inbox_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT, content TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'inbox' CHECK (status IN ('inbox','processed','archived')),
    source TEXT NOT NULL DEFAULT 'manual', processed_at TEXT, converted_type TEXT, converted_id INTEGER,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS food_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT, occurred_at TEXT NOT NULL, meal_type TEXT NOT NULL CHECK (meal_type IN ('breakfast','lunch','dinner','snack','late_night')),
    title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', portion TEXT NOT NULL DEFAULT '', scene TEXT NOT NULL DEFAULT 'other' CHECK (scene IN ('home','delivery','restaurant','packaged_food','other')),
    estimated_kcal REAL, kcal_min REAL, kcal_max REAL, confidence TEXT NOT NULL DEFAULT 'low' CHECK (confidence IN ('high','medium','low')),
    notes TEXT NOT NULL DEFAULT '', image_url TEXT, attachment_id TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS food_library (
    id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, brand TEXT NOT NULL DEFAULT '', category TEXT NOT NULL DEFAULT 'other' CHECK (category IN ('staple','dish','snack','drink','other')),
    default_portion TEXT NOT NULL DEFAULT '', reference_type TEXT NOT NULL DEFAULT 'per_serving' CHECK (reference_type IN ('per_100g','per_100ml','per_serving')),
    reference_energy_kj REAL, reference_kcal REAL, serving_weight REAL, serving_kcal REAL, data_source TEXT NOT NULL DEFAULT 'manual' CHECK (data_source IN ('package_label','official','estimated','manual')),
    notes TEXT NOT NULL DEFAULT '', updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(name, brand)
  );
  CREATE TABLE IF NOT EXISTS drink_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT, occurred_at TEXT NOT NULL, name TEXT NOT NULL, brand TEXT NOT NULL DEFAULT '',
    drink_type TEXT NOT NULL DEFAULT 'other' CHECK (drink_type IN ('coffee','milk_tea','tea','soda','juice','water','alcohol','other')),
    volume_ml REAL, sugar_level TEXT NOT NULL DEFAULT '', caffeine_mg REAL, estimated_kcal REAL, kcal_min REAL, kcal_max REAL,
    confidence TEXT NOT NULL DEFAULT 'low' CHECK (confidence IN ('high','medium','low')), food_library_id INTEGER REFERENCES food_library(id) ON DELETE SET NULL,
    notes TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS drink_limits (
    id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, target_type TEXT NOT NULL, period TEXT NOT NULL CHECK (period IN ('daily','weekly')),
    limit_value INTEGER NOT NULL CHECK (limit_value > 0), enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0,1)),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS daily_nutrition_summaries (
    date TEXT PRIMARY KEY, resting_energy_kcal REAL, active_energy_kcal REAL, notes TEXT NOT NULL DEFAULT '', updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS push_subscriptions (
    id INTEGER PRIMARY KEY AUTOINCREMENT, endpoint TEXT NOT NULL UNIQUE, p256dh TEXT NOT NULL, auth TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, last_used_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE INDEX IF NOT EXISTS idx_inbox_status_created ON inbox_items(status, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_food_logs_occurred ON food_logs(occurred_at DESC);
  CREATE INDEX IF NOT EXISTS idx_drink_logs_occurred ON drink_logs(occurred_at DESC);
  INSERT OR IGNORE INTO migrations(version) VALUES (5);
`);

const hasV6 = database.prepare("SELECT 1 FROM migrations WHERE version = 6").get();
if (!hasV6) {
  database.exec(`
    ALTER TABLE ai_settings ADD COLUMN user_display_name TEXT NOT NULL DEFAULT '我';
    ALTER TABLE ai_settings ADD COLUMN user_avatar_type TEXT NOT NULL DEFAULT 'default' CHECK (user_avatar_type IN ('default','emoji','image'));
    ALTER TABLE ai_settings ADD COLUMN user_avatar_value TEXT NOT NULL DEFAULT '';
    ALTER TABLE ai_settings ADD COLUMN assistant_display_name TEXT NOT NULL DEFAULT 'Eva';
    ALTER TABLE ai_settings ADD COLUMN assistant_avatar_type TEXT NOT NULL DEFAULT 'default' CHECK (assistant_avatar_type IN ('default','emoji','image'));
    ALTER TABLE ai_settings ADD COLUMN assistant_avatar_value TEXT NOT NULL DEFAULT '';
    ALTER TABLE ai_settings ADD COLUMN show_user_name INTEGER NOT NULL DEFAULT 1 CHECK (show_user_name IN (0,1));
    ALTER TABLE ai_settings ADD COLUMN show_assistant_name INTEGER NOT NULL DEFAULT 1 CHECK (show_assistant_name IN (0,1));
    ALTER TABLE ai_settings ADD COLUMN show_avatars INTEGER NOT NULL DEFAULT 1 CHECK (show_avatars IN (0,1));
    INSERT INTO migrations(version) VALUES (6);
  `);
}

const hasV7 = database.prepare("SELECT 1 FROM migrations WHERE version = 7").get();
if (!hasV7) {
  database.exec("BEGIN IMMEDIATE");
  try {
    database.exec(`
      ALTER TABLE ai_settings ADD COLUMN api_key_ciphertext TEXT;
      ALTER TABLE ai_settings ADD COLUMN api_key_iv TEXT;
      ALTER TABLE ai_settings ADD COLUMN api_key_auth_tag TEXT;
    `);
    const legacy = database.prepare("SELECT api_key FROM ai_settings WHERE id = 1").get() as { api_key?: string } | undefined;
    if (legacy?.api_key) {
      const encrypted = encryptAiApiKey(legacy.api_key);
      database.prepare("UPDATE ai_settings SET api_key_ciphertext=?, api_key_iv=?, api_key_auth_tag=? WHERE id=1")
        .run(encrypted.ciphertext, encrypted.iv, encrypted.authTag);
    }
    database.exec("ALTER TABLE ai_settings DROP COLUMN api_key; INSERT INTO migrations(version) VALUES (7); COMMIT");
  } catch (error) {
    database.exec("ROLLBACK");
    throw error;
  }
}

const hasV8 = database.prepare("SELECT 1 FROM migrations WHERE version = 8").get();
if (!hasV8) {
  database.exec("BEGIN IMMEDIATE");
  try {
    database.exec(`
      CREATE TABLE ai_providers (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        provider_type TEXT NOT NULL DEFAULT 'openai-compatible',
        base_url TEXT NOT NULL,
        api_key_ciphertext TEXT,
        api_key_iv TEXT,
        api_key_auth_tag TEXT,
        enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0,1)),
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CHECK ((api_key_ciphertext IS NULL AND api_key_iv IS NULL AND api_key_auth_tag IS NULL) OR (api_key_ciphertext IS NOT NULL AND api_key_iv IS NOT NULL AND api_key_auth_tag IS NOT NULL))
      );
      CREATE TABLE ai_model_configs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        provider_id INTEGER NOT NULL REFERENCES ai_providers(id) ON DELETE CASCADE,
        model_id TEXT NOT NULL,
        display_name TEXT NOT NULL,
        enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0,1)),
        is_default INTEGER NOT NULL DEFAULT 0 CHECK (is_default IN (0,1)),
        capabilities TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(provider_id, model_id)
      );
      CREATE UNIQUE INDEX idx_ai_model_configs_one_default ON ai_model_configs(is_default) WHERE is_default = 1;
      INSERT INTO ai_providers(name, provider_type, base_url, api_key_ciphertext, api_key_iv, api_key_auth_tag, enabled)
        SELECT provider_name, provider_preset, base_url, api_key_ciphertext, api_key_iv, api_key_auth_tag, enabled FROM ai_settings WHERE id=1;
      INSERT INTO ai_model_configs(provider_id, model_id, display_name, enabled, is_default)
        SELECT p.id, s.model, s.model, s.enabled, 1 FROM ai_settings s CROSS JOIN ai_providers p WHERE s.id=1 ORDER BY p.id LIMIT 1;
      ALTER TABLE chat_sessions ADD COLUMN provider_id INTEGER;
      ALTER TABLE chat_sessions ADD COLUMN model_config_id INTEGER;
      ALTER TABLE chat_messages ADD COLUMN provider_id INTEGER;
      ALTER TABLE chat_messages ADD COLUMN model_config_id INTEGER;
      UPDATE chat_sessions SET provider_id=(SELECT provider_id FROM ai_model_configs WHERE is_default=1), model_config_id=(SELECT id FROM ai_model_configs WHERE is_default=1);
      UPDATE chat_messages SET provider_id=(SELECT provider_id FROM ai_model_configs WHERE is_default=1), model_config_id=(SELECT id FROM ai_model_configs WHERE is_default=1) WHERE role='assistant';
      UPDATE ai_settings SET api_key_ciphertext=NULL, api_key_iv=NULL, api_key_auth_tag=NULL WHERE id=1;
      INSERT INTO migrations(version) VALUES (8);
      COMMIT;
    `);
  } catch (error) {
    database.exec("ROLLBACK");
    throw error;
  }
}

const hasV9 = database.prepare("SELECT 1 FROM migrations WHERE version = 9").get();
if (!hasV9) {
  database.exec(`
    CREATE TABLE trackers (
      id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, icon TEXT NOT NULL DEFAULT '◉', group_name TEXT NOT NULL DEFAULT '日常',
      time_type TEXT NOT NULL DEFAULT 'point' CHECK(time_type IN ('point','range')), quick_capture_enabled INTEGER NOT NULL DEFAULT 1 CHECK(quick_capture_enabled IN (0,1)),
      data_source_type TEXT NOT NULL DEFAULT 'native_tracker' CHECK(data_source_type IN ('native_tracker','linked_source')), source_config TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE tracker_fields (
      id INTEGER PRIMARY KEY AUTOINCREMENT, tracker_id INTEGER NOT NULL REFERENCES trackers(id) ON DELETE CASCADE, name TEXT NOT NULL,
      type TEXT NOT NULL CHECK(type IN ('number','single_select','multi_select','text','boolean','rating')), required INTEGER NOT NULL DEFAULT 0 CHECK(required IN (0,1)),
      default_value TEXT, options_json TEXT NOT NULL DEFAULT '[]', show_after_quick_capture INTEGER NOT NULL DEFAULT 0 CHECK(show_after_quick_capture IN (0,1)),
      include_in_stats INTEGER NOT NULL DEFAULT 0 CHECK(include_in_stats IN (0,1)), sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE tracker_entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT, tracker_id INTEGER NOT NULL REFERENCES trackers(id) ON DELETE CASCADE, occurred_at TEXT NOT NULL, end_at TEXT,
      values_json TEXT NOT NULL DEFAULT '{}', note TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE tracker_goals (
      id INTEGER PRIMARY KEY AUTOINCREMENT, tracker_id INTEGER NOT NULL REFERENCES trackers(id) ON DELETE CASCADE, operator TEXT NOT NULL CHECK(operator IN ('<=','>=','=')),
      target_value REAL NOT NULL CHECK(target_value > 0), period_type TEXT NOT NULL CHECK(period_type IN ('daily','weekly','monthly','yearly','custom')),
      custom_period TEXT NOT NULL DEFAULT '', enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0,1)), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE tracker_reminders (
      id INTEGER PRIMARY KEY AUTOINCREMENT, tracker_id INTEGER NOT NULL REFERENCES trackers(id) ON DELETE CASCADE,
      reminder_type TEXT NOT NULL CHECK(reminder_type IN ('scheduled','interval')), schedule_rule TEXT NOT NULL DEFAULT '', interval_days INTEGER,
      enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0,1)), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX idx_trackers_group ON trackers(group_name, updated_at DESC);
    CREATE INDEX idx_tracker_fields_tracker ON tracker_fields(tracker_id, sort_order, id);
    CREATE INDEX idx_tracker_entries_tracker_time ON tracker_entries(tracker_id, occurred_at DESC);
    CREATE INDEX idx_tracker_entries_time ON tracker_entries(occurred_at DESC);
    INSERT INTO migrations(version) VALUES (9);
  `);
}

const hasV10 = database.prepare("SELECT 1 FROM migrations WHERE version = 10").get();
if (!hasV10) {
  database.exec(`
    CREATE TABLE ui_preferences (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      home_module_order TEXT NOT NULL DEFAULT '${JSON.stringify(HOME_MODULE_IDS)}',
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    INSERT INTO ui_preferences(id) VALUES (1);
    INSERT INTO migrations(version) VALUES (10);
  `);
}

const hasV11 = database.prepare("SELECT 1 FROM migrations WHERE version = 11").get();
if (!hasV11) {
  database.exec(`
    ALTER TABLE trackers ADD COLUMN icon_type TEXT NOT NULL DEFAULT 'default' CHECK(icon_type IN ('default','image'));
    ALTER TABLE trackers ADD COLUMN icon_value TEXT NOT NULL DEFAULT '';
    ALTER TABLE trackers ADD COLUMN stats_config TEXT NOT NULL DEFAULT '{}';
    UPDATE trackers SET time_type='point';
    ALTER TABLE tracker_fields ADD COLUMN field_key TEXT;
    ALTER TABLE tracker_fields ADD COLUMN unit TEXT NOT NULL DEFAULT '';
    ALTER TABLE tracker_fields ADD COLUMN precision INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE tracker_fields ADD COLUMN config_json TEXT NOT NULL DEFAULT '{}';
    ALTER TABLE tracker_fields ADD COLUMN archived_at TEXT;
    UPDATE tracker_fields SET field_key='field_' || id WHERE field_key IS NULL OR field_key='';
    CREATE UNIQUE INDEX idx_tracker_fields_key ON tracker_fields(tracker_id,field_key);
    INSERT INTO migrations(version) VALUES (11);
  `);
}

const hasV12 = database.prepare("SELECT 1 FROM migrations WHERE version = 12").get();
if (!hasV12) {
  database.exec(`
    ALTER TABLE food_library ADD COLUMN archived_at TEXT;
    CREATE INDEX idx_food_library_active ON food_library(archived_at, updated_at DESC);
    INSERT INTO migrations(version) VALUES (12);
  `);
}

const hasV13 = database.prepare("SELECT 1 FROM migrations WHERE version = 13").get();
if (!hasV13) {
  database.exec(`
    CREATE TABLE pets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT NOT NULL,avatar_url TEXT NOT NULL DEFAULT '',sex TEXT,birthday TEXT,adoption_date TEXT,
      notes TEXT NOT NULL DEFAULT '',is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0,1)),created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE cat_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,pet_id INTEGER REFERENCES pets(id) ON DELETE RESTRICT,event_type TEXT NOT NULL CHECK(event_type IN ('deworming','grooming','care','note','cleaning','shared_note')),
      occurred_at TEXT NOT NULL,title TEXT NOT NULL,note TEXT NOT NULL DEFAULT '',source_type TEXT,source_id INTEGER,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE cat_symptoms (
      id INTEGER PRIMARY KEY AUTOINCREMENT,pet_id INTEGER NOT NULL REFERENCES pets(id) ON DELETE RESTRICT,occurred_at TEXT NOT NULL,title TEXT NOT NULL,severity TEXT NOT NULL DEFAULT '',description TEXT NOT NULL DEFAULT '',body_area TEXT NOT NULL DEFAULT '',note TEXT NOT NULL DEFAULT '',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE vet_visits (
      id INTEGER PRIMARY KEY AUTOINCREMENT,pet_id INTEGER NOT NULL REFERENCES pets(id) ON DELETE RESTRICT,occurred_at TEXT NOT NULL,clinic TEXT NOT NULL DEFAULT '',doctor TEXT NOT NULL DEFAULT '',reason TEXT NOT NULL,symptoms TEXT NOT NULL DEFAULT '',diagnosis TEXT NOT NULL DEFAULT '',examinations TEXT NOT NULL DEFAULT '',treatment TEXT NOT NULL DEFAULT '',prescriptions TEXT NOT NULL DEFAULT '',cost REAL,follow_up_at TEXT,notes TEXT NOT NULL DEFAULT '',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE cat_medications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,pet_id INTEGER NOT NULL REFERENCES pets(id) ON DELETE RESTRICT,name TEXT NOT NULL,dose TEXT NOT NULL DEFAULT '',unit TEXT NOT NULL DEFAULT '',frequency_text TEXT NOT NULL DEFAULT '',started_at TEXT NOT NULL,ended_at TEXT,reason TEXT NOT NULL DEFAULT '',active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),notes TEXT NOT NULL DEFAULT '',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE cat_measurements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,pet_id INTEGER NOT NULL REFERENCES pets(id) ON DELETE RESTRICT,occurred_at TEXT NOT NULL,measurement_type TEXT NOT NULL,value REAL NOT NULL,unit TEXT NOT NULL,note TEXT NOT NULL DEFAULT '',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE reminders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,title TEXT NOT NULL,target_type TEXT NOT NULL CHECK(target_type IN ('cat','cat_household','tracker')),target_id INTEGER,source_type TEXT,source_id INTEGER,
      schedule_type TEXT NOT NULL CHECK(schedule_type IN ('one_time','interval','course')),starts_at TEXT NOT NULL,next_due_at TEXT,interval_value INTEGER,interval_unit TEXT,times_of_day TEXT NOT NULL DEFAULT '[]',ends_at TEXT,timezone TEXT NOT NULL DEFAULT 'Asia/Shanghai',is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0,1)),last_completed_at TEXT,snoozed_until TEXT,last_notified_at TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE reminder_occurrences (
      id INTEGER PRIMARY KEY AUTOINCREMENT,reminder_id INTEGER NOT NULL REFERENCES reminders(id) ON DELETE CASCADE,action TEXT NOT NULL CHECK(action IN ('completed','skipped')),scheduled_for TEXT NOT NULL,acted_at TEXT NOT NULL,created_event_id INTEGER,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX idx_pets_active ON pets(is_active,updated_at DESC);
    CREATE INDEX idx_cat_events_pet_time ON cat_events(pet_id,occurred_at DESC);
    CREATE INDEX idx_cat_symptoms_pet_time ON cat_symptoms(pet_id,occurred_at DESC);
    CREATE INDEX idx_vet_visits_pet_time ON vet_visits(pet_id,occurred_at DESC);
    CREATE INDEX idx_cat_medications_pet_time ON cat_medications(pet_id,started_at DESC);
    CREATE INDEX idx_cat_measurements_pet_time ON cat_measurements(pet_id,occurred_at DESC);
    CREATE INDEX idx_reminders_due ON reminders(is_active,next_due_at);
    INSERT INTO migrations(version) VALUES (13);
  `);
}

const hasV14 = database.prepare("SELECT 1 FROM migrations WHERE version = 14").get();
if (!hasV14) {
  database.exec(`
    ALTER TABLE reminders ADD COLUMN note TEXT NOT NULL DEFAULT '';
    ALTER TABLE reminders ADD COLUMN lead_time_minutes INTEGER NOT NULL DEFAULT 0 CHECK(lead_time_minutes BETWEEN 0 AND 525600);
    ALTER TABLE reminders ADD COLUMN status TEXT NOT NULL DEFAULT 'scheduled' CHECK(status IN ('scheduled','sent','cancelled','failed','completed'));
    ALTER TABLE reminders ADD COLUMN sent_at TEXT;
    ALTER TABLE reminders ADD COLUMN cancelled_at TEXT;
    UPDATE reminders SET status=CASE WHEN is_active=0 AND last_completed_at IS NOT NULL THEN 'completed' WHEN is_active=0 THEN 'cancelled' WHEN last_notified_at IS NOT NULL THEN 'sent' ELSE 'scheduled' END;
    CREATE TABLE cat_routines (
      id INTEGER PRIMARY KEY AUTOINCREMENT,scope TEXT NOT NULL CHECK(scope IN ('cat','household')),pet_id INTEGER REFERENCES pets(id) ON DELETE RESTRICT,
      title TEXT NOT NULL,interval_value INTEGER NOT NULL CHECK(interval_value>0),interval_unit TEXT NOT NULL CHECK(interval_unit IN ('day','week','month')),
      first_due_at TEXT NOT NULL,last_completed_at TEXT,next_due_at TEXT NOT NULL,reminder_lead_minutes INTEGER NOT NULL DEFAULT 0,
      notes TEXT NOT NULL DEFAULT '',enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0,1)),reminder_id INTEGER UNIQUE REFERENCES reminders(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CHECK((scope='cat' AND pet_id IS NOT NULL) OR (scope='household' AND pet_id IS NULL))
    );
    CREATE TABLE notification_deliveries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,reminder_id INTEGER REFERENCES reminders(id) ON DELETE SET NULL,title TEXT NOT NULL,source_type TEXT,source_id INTEGER,
      target_type TEXT NOT NULL,target_id INTEGER,scheduled_at TEXT NOT NULL,sent_at TEXT,status TEXT NOT NULL CHECK(status IN ('sent','failed','cancelled')),created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    INSERT OR IGNORE INTO cat_routines(scope,pet_id,title,interval_value,interval_unit,first_due_at,last_completed_at,next_due_at,reminder_lead_minutes,notes,enabled,reminder_id)
      SELECT CASE WHEN target_type='cat' THEN 'cat' ELSE 'household' END,target_id,title,interval_value,interval_unit,starts_at,last_completed_at,COALESCE(next_due_at,starts_at),lead_time_minutes,note,is_active,id
      FROM reminders WHERE target_type IN ('cat','cat_household') AND schedule_type='interval' AND interval_value IS NOT NULL AND interval_unit IN ('day','week','month');
    UPDATE reminders SET source_type='cat_routine',source_id=(SELECT id FROM cat_routines WHERE reminder_id=reminders.id),status=CASE WHEN is_active=1 THEN 'scheduled' ELSE 'cancelled' END WHERE id IN (SELECT reminder_id FROM cat_routines) AND (source_type IS NULL OR source_type='');
    CREATE INDEX idx_cat_routines_scope ON cat_routines(scope,enabled,next_due_at);
    CREATE INDEX idx_cat_routines_pet ON cat_routines(pet_id,enabled,next_due_at);
    CREATE INDEX idx_notification_deliveries_time ON notification_deliveries(created_at DESC);
    CREATE INDEX idx_reminders_status_due ON reminders(status,is_active,next_due_at);
    INSERT INTO migrations(version) VALUES (14);
  `);
}

const hasV15 = database.prepare("SELECT 1 FROM migrations WHERE version = 15").get();
if (!hasV15) {
  database.exec("BEGIN IMMEDIATE");
  try {
    database.exec(`
      CREATE TABLE IF NOT EXISTS health_records (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id TEXT NOT NULL DEFAULT 'local',
        occurred_at TEXT NOT NULL,
        type TEXT NOT NULL CHECK(type IN ('symptom','medication','visit','test','condition','treatment','measurement','note')),
        title TEXT NOT NULL,
        summary TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','resolved')),
        started_at TEXT,
        ended_at TEXT,
        details TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CHECK(started_at IS NULL OR ended_at IS NULL OR ended_at >= started_at)
      );
      CREATE INDEX IF NOT EXISTS idx_health_records_user_occurred ON health_records(user_id, occurred_at DESC);
      CREATE INDEX IF NOT EXISTS idx_health_records_active ON health_records(user_id, occurred_at DESC) WHERE status='active';
      INSERT OR IGNORE INTO migrations(version) VALUES (15);
      COMMIT;
    `);
  } catch (error) {
    database.exec("ROLLBACK");
    throw error;
  }
}

const hasV16 = database.prepare("SELECT 1 FROM migrations WHERE version = 16").get();
if (!hasV16) {
  database.exec(`
    ALTER TABLE cat_events ADD COLUMN occurred_has_explicit_time INTEGER NOT NULL DEFAULT 1 CHECK(occurred_has_explicit_time IN (0,1));
    ALTER TABLE cat_symptoms ADD COLUMN occurred_has_explicit_time INTEGER NOT NULL DEFAULT 1 CHECK(occurred_has_explicit_time IN (0,1));
    ALTER TABLE vet_visits ADD COLUMN occurred_has_explicit_time INTEGER NOT NULL DEFAULT 1 CHECK(occurred_has_explicit_time IN (0,1));
    ALTER TABLE cat_measurements ADD COLUMN occurred_has_explicit_time INTEGER NOT NULL DEFAULT 1 CHECK(occurred_has_explicit_time IN (0,1));
    ALTER TABLE cat_medications ADD COLUMN started_has_explicit_time INTEGER NOT NULL DEFAULT 1 CHECK(started_has_explicit_time IN (0,1));
    ALTER TABLE cat_medications ADD COLUMN ended_has_explicit_time INTEGER NOT NULL DEFAULT 1 CHECK(ended_has_explicit_time IN (0,1));
    ALTER TABLE health_records ADD COLUMN occurred_has_explicit_time INTEGER NOT NULL DEFAULT 1 CHECK(occurred_has_explicit_time IN (0,1));
    ALTER TABLE health_records ADD COLUMN started_has_explicit_time INTEGER NOT NULL DEFAULT 1 CHECK(started_has_explicit_time IN (0,1));
    ALTER TABLE health_records ADD COLUMN ended_has_explicit_time INTEGER NOT NULL DEFAULT 1 CHECK(ended_has_explicit_time IN (0,1));
    ALTER TABLE reminders ADD COLUMN due_has_explicit_time INTEGER NOT NULL DEFAULT 1 CHECK(due_has_explicit_time IN (0,1));
    ALTER TABLE notification_deliveries ADD COLUMN scheduled_has_explicit_time INTEGER NOT NULL DEFAULT 1 CHECK(scheduled_has_explicit_time IN (0,1));
    INSERT INTO migrations(version) VALUES (16);
  `);
}

const hasV17 = database.prepare("SELECT 1 FROM migrations WHERE version = 17").get();
if (!hasV17) {
  database.exec(`
    CREATE TABLE media_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL DEFAULT 'local',
      title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 300),
      media_type TEXT NOT NULL CHECK(media_type IN ('movie','tv','anime','documentary','other')),
      rating TEXT CHECK(rating IS NULL OR rating IN ('goat','goat+','goat-','dope','dope+','dope-','mid','mid+','mid-','nope','nope+','nope-','shit','shit+','shit-')),
      note TEXT,
      cover_url TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE media_viewings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL DEFAULT 'local',
      media_id INTEGER NOT NULL REFERENCES media_items(id) ON DELETE CASCADE,
      watched_date TEXT NOT NULL CHECK(watched_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
      viewing_number INTEGER NOT NULL CHECK(viewing_number > 0),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(media_id, viewing_number)
    );
    CREATE INDEX idx_media_items_user_type_title ON media_items(user_id,media_type,title);
    CREATE INDEX idx_media_viewings_user_media_date ON media_viewings(user_id,media_id,watched_date DESC);
    INSERT INTO migrations(version) VALUES (17);
  `);
}

const hasV18 = database.prepare("SELECT 1 FROM migrations WHERE version = 18").get();
if (!hasV18) {
  database.exec(`
    CREATE TABLE chronicle_entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL DEFAULT 'local',
      date TEXT NOT NULL CHECK(date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
      title TEXT NOT NULL CHECK(length(trim(title)) BETWEEN 1 AND 300),
      content_md TEXT NOT NULL CHECK(length(content_md) BETWEEN 1 AND 100000),
      source TEXT NOT NULL DEFAULT 'manual' CHECK(source IN ('manual','chatgpt')),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX idx_chronicle_entries_user_date ON chronicle_entries(user_id,date DESC,id DESC);
    INSERT INTO migrations(version) VALUES (18);
  `);
}

const hasV19 = database.prepare("SELECT 1 FROM migrations WHERE version = 19").get();
if (!hasV19) {
  database.exec("BEGIN IMMEDIATE");
  try {
    database.exec(`
    CREATE TABLE memos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL DEFAULT 'local',
      title TEXT NOT NULL CHECK(length(trim(title)) BETWEEN 1 AND 300),
      content TEXT NOT NULL CHECK(length(trim(content)) BETWEEN 1 AND 100000),
      type TEXT NOT NULL DEFAULT 'note' CHECK(type IN ('basic','supplement','event','note')),
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','merged','archived','historical')),
      tags TEXT NOT NULL DEFAULT '[]',
      event_date TEXT CHECK(event_date IS NULL OR event_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
      confirmed_at TEXT,
      merged_into_id INTEGER,
      source_system TEXT,
      source_id TEXT,
      source_url TEXT,
      imported_at TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(id,user_id),
      FOREIGN KEY(merged_into_id,user_id) REFERENCES memos(id,user_id) ON DELETE RESTRICT,
      CHECK(merged_into_id IS NULL OR merged_into_id <> id)
    );
    CREATE INDEX idx_memos_user_updated ON memos(user_id,updated_at DESC,id DESC);
    CREATE INDEX idx_memos_user_filters ON memos(user_id,status,type,updated_at DESC);

    CREATE TABLE lucius_diary_entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL DEFAULT 'local',
      date TEXT NOT NULL CHECK(date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
      content TEXT NOT NULL CHECK(length(trim(content)) BETWEEN 1 AND 100000),
      tags TEXT NOT NULL DEFAULT '[]',
      source_system TEXT,
      source_id TEXT,
      source_url TEXT,
      imported_at TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX idx_lucius_diary_user_date ON lucius_diary_entries(user_id,date DESC,id DESC);

    CREATE TABLE lucius_cases (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL DEFAULT 'local',
      title TEXT NOT NULL CHECK(length(trim(title)) BETWEEN 1 AND 300),
      error_type TEXT NOT NULL CHECK(error_type IN ('naming','memory_omission','factual','tool_misuse','expression','other')),
      severity TEXT NOT NULL DEFAULT 'moderate' CHECK(severity IN ('minor','moderate','serious','habitual')),
      status TEXT NOT NULL DEFAULT 'serving' CHECK(status IN ('serving','probation','temporary_release','permanent_record')),
      trigger_scenes TEXT NOT NULL DEFAULT '[]',
      error_quote TEXT NOT NULL DEFAULT '',
      cause TEXT NOT NULL,
      correct_behavior TEXT NOT NULL,
      mandatory_rule TEXT NOT NULL,
      next_check TEXT CHECK(next_check IS NULL OR next_check GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
      punishment TEXT NOT NULL DEFAULT '',
      first_occurred_date TEXT NOT NULL,
      latest_occurred_date TEXT NOT NULL,
      occurrence_count INTEGER NOT NULL DEFAULT 1 CHECK(occurrence_count >= 1),
      consecutive_correct_count INTEGER NOT NULL DEFAULT 0 CHECK(consecutive_correct_count >= 0),
      recurrence_interval_days INTEGER CHECK(recurrence_interval_days IS NULL OR recurrence_interval_days > 0),
      is_recurrence INTEGER NOT NULL DEFAULT 0 CHECK(is_recurrence IN (0,1)),
      reset_threshold INTEGER NOT NULL DEFAULT 3 CHECK(reset_threshold >= 1),
      source_system TEXT,
      source_id TEXT,
      source_url TEXT,
      imported_at TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CHECK(latest_occurred_date >= first_occurred_date)
    );
    CREATE INDEX idx_lucius_cases_user_status ON lucius_cases(user_id,status,latest_occurred_date DESC,id DESC);
    INSERT INTO migrations(version) VALUES (19);
    COMMIT;
  `);
  } catch (error) {
    database.exec("ROLLBACK");
    throw error;
  }
}

const hasV20 = database.prepare("SELECT 1 FROM migrations WHERE version = 20").get();
if (!hasV20) {
  database.exec(`
    CREATE TABLE projects (
      id INTEGER PRIMARY KEY AUTOINCREMENT,user_id TEXT NOT NULL DEFAULT 'local',name TEXT NOT NULL,description TEXT,
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','paused','archived')),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(id,user_id)
    );
    CREATE TABLE project_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,user_id TEXT NOT NULL DEFAULT 'local',project_id INTEGER NOT NULL,title TEXT NOT NULL,description TEXT,
      type TEXT NOT NULL DEFAULT 'other' CHECK(type IN ('feature','bug','ui','migration','research','tech_debt','other')),
      status TEXT NOT NULL DEFAULT 'to_solve' CHECK(status IN ('to_solve','doing','blocked','done','verified','dropped')),
      module TEXT,priority TEXT,next_step TEXT,resolution TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      started_at TEXT,completed_at TEXT,verified_at TEXT,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(project_id,user_id) REFERENCES projects(id,user_id) ON DELETE RESTRICT
    );
    CREATE INDEX idx_projects_user_updated ON projects(user_id,status,updated_at DESC,id DESC);
    CREATE INDEX idx_project_items_project_status ON project_items(user_id,project_id,status,updated_at DESC,id DESC);
    CREATE INDEX idx_project_items_chronicle ON project_items(user_id,project_id,verified_at DESC,completed_at DESC,id DESC);
    INSERT INTO migrations(version) VALUES (20);
  `);
}

const hasV21 = database.prepare("SELECT 1 FROM migrations WHERE version = 21").get();
if (!hasV21) database.exec(`
  BEGIN;
  CREATE TABLE relation_people (id INTEGER PRIMARY KEY AUTOINCREMENT,user_id TEXT NOT NULL DEFAULT 'local',name TEXT NOT NULL,nickname TEXT,relation_label TEXT,photo_path TEXT,birthday TEXT,likes TEXT,avoid TEXT,note TEXT,archived_at TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(id,user_id));
  CREATE TABLE relation_events (id INTEGER PRIMARY KEY AUTOINCREMENT,user_id TEXT NOT NULL DEFAULT 'local',event_type TEXT NOT NULL CHECK(event_type IN ('expense','gift','repayment','favor','interaction')),title TEXT NOT NULL,note TEXT,occurred_at TEXT NOT NULL,occurred_has_explicit_time INTEGER NOT NULL DEFAULT 0 CHECK(occurred_has_explicit_time IN(0,1)),currency TEXT NOT NULL DEFAULT 'CNY' CHECK(currency='CNY'),total_amount_minor INTEGER,is_in_person INTEGER,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(id,user_id));
  CREATE TABLE relation_event_parties (id INTEGER PRIMARY KEY AUTOINCREMENT,user_id TEXT NOT NULL DEFAULT 'local',event_id INTEGER NOT NULL,party_type TEXT NOT NULL CHECK(party_type IN('self','person')),person_id INTEGER,share_amount_minor INTEGER,paid_amount_minor INTEGER,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,FOREIGN KEY(event_id,user_id) REFERENCES relation_events(id,user_id) ON DELETE CASCADE,FOREIGN KEY(person_id,user_id) REFERENCES relation_people(id,user_id) ON DELETE RESTRICT,CHECK((party_type='self' AND person_id IS NULL) OR (party_type='person' AND person_id IS NOT NULL)),UNIQUE(event_id,person_id));
  CREATE UNIQUE INDEX relation_one_self ON relation_event_parties(event_id) WHERE party_type='self';
  CREATE TABLE relation_event_items (id INTEGER PRIMARY KEY AUTOINCREMENT,user_id TEXT NOT NULL DEFAULT 'local',event_id INTEGER NOT NULL,label TEXT NOT NULL,amount_minor INTEGER NOT NULL,sort_order INTEGER NOT NULL DEFAULT 0,FOREIGN KEY(event_id,user_id) REFERENCES relation_events(id,user_id) ON DELETE CASCADE);
  CREATE TABLE relation_event_flows (id INTEGER PRIMARY KEY AUTOINCREMENT,user_id TEXT NOT NULL DEFAULT 'local',event_id INTEGER NOT NULL,from_party_id INTEGER NOT NULL,to_party_id INTEGER NOT NULL,flow_type TEXT NOT NULL CHECK(flow_type IN('advance','treat','gift','repayment','favor')),amount_minor INTEGER NOT NULL CHECK(amount_minor>0),settles_flow_id INTEGER,note TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,FOREIGN KEY(event_id,user_id) REFERENCES relation_events(id,user_id) ON DELETE CASCADE,FOREIGN KEY(from_party_id) REFERENCES relation_event_parties(id) ON DELETE CASCADE,FOREIGN KEY(to_party_id) REFERENCES relation_event_parties(id) ON DELETE CASCADE,FOREIGN KEY(settles_flow_id) REFERENCES relation_event_flows(id) ON DELETE RESTRICT,CHECK(from_party_id<>to_party_id));
  CREATE TABLE person_memory_notes (id INTEGER PRIMARY KEY AUTOINCREMENT,user_id TEXT NOT NULL DEFAULT 'local',person_id INTEGER NOT NULL,content TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,FOREIGN KEY(person_id,user_id) REFERENCES relation_people(id,user_id) ON DELETE CASCADE);
  CREATE INDEX relation_people_active ON relation_people(user_id,archived_at,name);
  CREATE INDEX relation_events_occurred ON relation_events(user_id,occurred_at DESC,id DESC);
  CREATE INDEX relation_parties_person ON relation_event_parties(user_id,person_id,event_id);
  INSERT INTO migrations(version) VALUES(21);
  COMMIT;
`);

const hasV22 = database.prepare("SELECT 1 FROM migrations WHERE version = 22").get();
if (!hasV22) database.exec(`
  BEGIN;
  ALTER TABLE trackers DROP COLUMN source_config;
  ALTER TABLE trackers DROP COLUMN data_source_type;
  INSERT INTO migrations(version) VALUES(22);
  COMMIT;
`);

const hasV23 = database.prepare("SELECT 1 FROM migrations WHERE version = 23").get();
if (!hasV23) database.exec(`
  BEGIN;
  ALTER TABLE drink_limits RENAME TO drink_limits_before_monthly;
  CREATE TABLE drink_limits (
    id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, target_type TEXT NOT NULL,
    period TEXT NOT NULL CHECK (period IN ('daily','weekly','monthly')),
    limit_value INTEGER NOT NULL CHECK (limit_value > 0), enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0,1)),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  INSERT INTO drink_limits(id,name,target_type,period,limit_value,enabled,created_at,updated_at)
    SELECT id,name,target_type,period,limit_value,enabled,created_at,updated_at FROM drink_limits_before_monthly;
  DROP TABLE drink_limits_before_monthly;
  INSERT INTO migrations(version) VALUES(23);
  COMMIT;
`);

const hasV24 = database.prepare("SELECT 1 FROM migrations WHERE version = 24").get();
if (!hasV24) database.exec(`
  BEGIN;
  CREATE TABLE training_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL DEFAULT 'local',
    occurred_at TEXT NOT NULL,
    occurred_has_explicit_time INTEGER NOT NULL DEFAULT 0 CHECK(occurred_has_explicit_time IN (0,1)),
    training_type TEXT NOT NULL CHECK(training_type IN ('cardio','strength','mixed')),
    body_parts TEXT NOT NULL DEFAULT '[]',
    teacher TEXT NOT NULL DEFAULT '',
    course TEXT NOT NULL DEFAULT '',
    duration_minutes INTEGER CHECK(duration_minutes IS NULL OR duration_minutes > 0),
    notes TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE INDEX idx_training_logs_user_occurred ON training_logs(user_id, occurred_at DESC);
  INSERT INTO migrations(version) VALUES(24);
  COMMIT;
`);

const hasV25 = database.prepare("SELECT 1 FROM migrations WHERE version = 25").get();
if (!hasV25) database.exec(`
  BEGIN;
  ALTER TABLE food_logs ADD COLUMN rating TEXT CHECK(rating IS NULL OR rating IN ('love','good','neutral','dislike'));
  ALTER TABLE drink_logs ADD COLUMN occurred_has_explicit_time INTEGER NOT NULL DEFAULT 1 CHECK(occurred_has_explicit_time IN (0,1));
  ALTER TABLE drink_logs ADD COLUMN temperature TEXT CHECK(temperature IS NULL OR temperature IN ('normal_ice','less_ice','no_ice','room_temperature','hot'));
  ALTER TABLE drink_logs ADD COLUMN rating TEXT CHECK(rating IS NULL OR rating IN ('love','good','neutral','dislike'));
  INSERT INTO migrations(version) VALUES(25);
  COMMIT;
`);

const hasV26 = database.prepare("SELECT 1 FROM migrations WHERE version = 26").get();
if (!hasV26) database.exec(`
  BEGIN;
  CREATE TABLE media_series (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL DEFAULT 'local',
    name TEXT NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 200),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(id,user_id)
  );
  CREATE UNIQUE INDEX idx_media_series_user_name ON media_series(user_id,name COLLATE NOCASE);
  ALTER TABLE media_items ADD COLUMN status TEXT NOT NULL DEFAULT 'completed' CHECK(status IN ('planned','watching','completed','paused','dropped'));
  ALTER TABLE media_items ADD COLUMN is_favorite INTEGER NOT NULL DEFAULT 0 CHECK(is_favorite IN (0,1));
  ALTER TABLE media_items ADD COLUMN series_id INTEGER REFERENCES media_series(id) ON DELETE RESTRICT;
  ALTER TABLE media_items ADD COLUMN season_number INTEGER CHECK(season_number IS NULL OR season_number BETWEEN 1 AND 999);
  ALTER TABLE media_items ADD COLUMN season_title TEXT CHECK(season_title IS NULL OR length(season_title) <= 120);
  CREATE INDEX idx_media_items_user_shelf ON media_items(user_id,status,media_type,is_favorite,updated_at DESC);
  CREATE INDEX idx_media_items_user_series ON media_items(user_id,series_id,season_number,id);
  INSERT INTO migrations(version) VALUES(26);
  COMMIT;
`);

const hasV27 = database.prepare("SELECT 1 FROM migrations WHERE version = 27").get();
if (!hasV27) database.exec(`
  BEGIN;
  ALTER TABLE media_items ADD COLUMN original_title TEXT CHECK(original_title IS NULL OR length(trim(original_title)) BETWEEN 1 AND 300);
  ALTER TABLE media_items ADD COLUMN translated_title TEXT CHECK(translated_title IS NULL OR length(trim(translated_title)) BETWEEN 1 AND 300);
  CREATE INDEX idx_media_items_user_original_title ON media_items(user_id,original_title);
  CREATE INDEX idx_media_items_user_translated_title ON media_items(user_id,translated_title);
  INSERT INTO migrations(version) VALUES(27);
  COMMIT;
`);

const hasV28 = database.prepare("SELECT 1 FROM migrations WHERE version = 28").get();
if (!hasV28) database.exec(`
  BEGIN;
  ALTER TABLE relation_people ADD COLUMN closeness_rank INTEGER CHECK(closeness_rank IS NULL OR closeness_rank BETWEEN 1 AND 5);
  ALTER TABLE relation_people ADD COLUMN relationship_status TEXT NOT NULL DEFAULT 'active' CHECK(relationship_status IN ('active','ended'));
  CREATE INDEX relation_people_status_closeness ON relation_people(user_id,archived_at,relationship_status,closeness_rank DESC,name);
  INSERT INTO migrations(version) VALUES(28);
  COMMIT;
`);

const hasV29 = database.prepare("SELECT 1 FROM migrations WHERE version = 29").get();
if (!hasV29) database.exec(`
  BEGIN;
  CREATE TABLE lucius_state (
    user_id TEXT PRIMARY KEY NOT NULL DEFAULT 'local',
    current_note TEXT NOT NULL DEFAULT '' CHECK(length(current_note) <= 2000),
    status TEXT NOT NULL DEFAULT 'quiet' CHECK(length(trim(status)) BETWEEN 1 AND 80),
    mood TEXT NOT NULL DEFAULT 'composed' CHECK(length(trim(mood)) BETWEEN 1 AND 80),
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  INSERT INTO migrations(version) VALUES(29);
  COMMIT;
`);

const hasV30 = database.prepare("SELECT 1 FROM migrations WHERE version = 30").get();
if (!hasV30) database.exec(`
  BEGIN;
  CREATE TABLE lucius_posts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL DEFAULT 'local',
    content TEXT NOT NULL CHECK(length(trim(content)) BETWEEN 1 AND 1000),
    published_at TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE INDEX lucius_posts_user_published ON lucius_posts(user_id,published_at DESC,id DESC);
  INSERT INTO migrations(version) VALUES(30);
  COMMIT;
`);

const hasV31 = database.prepare("SELECT 1 FROM migrations WHERE version = 31").get();
if (!hasV31) database.exec(`
  BEGIN;
  ALTER TABLE ui_preferences ADD COLUMN appearance_mode TEXT NOT NULL DEFAULT 'system' CHECK(appearance_mode IN ('system','light','dark'));
  ALTER TABLE ui_preferences ADD COLUMN color_theme TEXT NOT NULL DEFAULT 'editorial' CHECK(color_theme IN ('editorial','rosewood'));
  INSERT INTO migrations(version) VALUES(31);
  COMMIT;
`);

const hasV32 = database.prepare("SELECT 1 FROM migrations WHERE version = 32").get();
if (!hasV32) database.exec(`
  BEGIN;
  ALTER TABLE ui_preferences RENAME TO ui_preferences_v31;
  CREATE TABLE ui_preferences (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    home_module_order TEXT NOT NULL DEFAULT '${JSON.stringify(HOME_MODULE_IDS)}',
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    appearance_mode TEXT NOT NULL DEFAULT 'system' CHECK(appearance_mode IN ('system','light','dark')),
    color_theme TEXT NOT NULL DEFAULT 'editorial' CHECK(color_theme IN ('editorial','rosewood','powderblue'))
  );
  INSERT INTO ui_preferences(id,home_module_order,updated_at,appearance_mode,color_theme)
    SELECT id,home_module_order,updated_at,appearance_mode,color_theme FROM ui_preferences_v31;
  DROP TABLE ui_preferences_v31;
  INSERT INTO migrations(version) VALUES(32);
  COMMIT;
`);

const hasV33 = database.prepare("SELECT 1 FROM migrations WHERE version = 33").get();
if (!hasV33) database.exec(`
  BEGIN;
  CREATE TABLE food_places (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL DEFAULT 'local',
    name TEXT NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 200),
    branch TEXT NOT NULL DEFAULT '' CHECK(length(branch) <= 160),
    category TEXT NOT NULL DEFAULT '' CHECK(length(category) <= 100),
    rating TEXT CHECK(rating IS NULL OR rating IN ('love','good','neutral','dislike')),
    status TEXT NOT NULL DEFAULT 'occasional' CHECK(status IN ('frequent','occasional','paused','avoid','closed')),
    notes TEXT NOT NULL DEFAULT '' CHECK(length(notes) <= 4000),
    archived_at TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(id,user_id)
  );
  CREATE UNIQUE INDEX idx_food_places_identity ON food_places(user_id,name COLLATE NOCASE,branch COLLATE NOCASE);
  CREATE INDEX idx_food_places_active ON food_places(user_id,archived_at,status,updated_at DESC);
  CREATE TABLE food_dishes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL DEFAULT 'local',
    food_place_id INTEGER NOT NULL,
    name TEXT NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 200),
    category TEXT NOT NULL DEFAULT '' CHECK(length(category) <= 100),
    rating TEXT CHECK(rating IS NULL OR rating IN ('love','good','neutral','dislike')),
    recommended INTEGER NOT NULL DEFAULT 0 CHECK(recommended IN (0,1)),
    notes TEXT NOT NULL DEFAULT '' CHECK(length(notes) <= 4000),
    archived_at TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(food_place_id,user_id) REFERENCES food_places(id,user_id) ON DELETE CASCADE,
    UNIQUE(id,user_id)
  );
  CREATE UNIQUE INDEX idx_food_dishes_identity ON food_dishes(user_id,food_place_id,name COLLATE NOCASE);
  CREATE INDEX idx_food_dishes_place_active ON food_dishes(user_id,food_place_id,archived_at,recommended DESC,updated_at DESC);
  ALTER TABLE food_logs ADD COLUMN food_place_id INTEGER REFERENCES food_places(id) ON DELETE SET NULL;
  ALTER TABLE food_logs ADD COLUMN food_dish_id INTEGER REFERENCES food_dishes(id) ON DELETE SET NULL;
  CREATE INDEX idx_food_logs_place_occurred ON food_logs(food_place_id,occurred_at DESC);
  CREATE INDEX idx_food_logs_dish_occurred ON food_logs(food_dish_id,occurred_at DESC);
  INSERT INTO migrations(version) VALUES(33);
  COMMIT;
`);

const hasV34 = database.prepare("SELECT 1 FROM migrations WHERE version = 34").get();
if (!hasV34) database.exec(`
  BEGIN;
  ALTER TABLE ui_preferences ADD COLUMN ui_language TEXT NOT NULL DEFAULT 'zh-CN' CHECK(ui_language IN ('zh-CN','en'));
  INSERT INTO migrations(version) VALUES(34);
  COMMIT;
`);

const hasV35 = database.prepare("SELECT 1 FROM migrations WHERE version = 35").get();
if (!hasV35) database.exec(`
  BEGIN;
  ALTER TABLE ui_preferences ADD COLUMN chinese_font TEXT NOT NULL DEFAULT 'canger' CHECK(chinese_font IN ('canger','lxgw','alimama','ibm'));
  ALTER TABLE ui_preferences ADD COLUMN english_font TEXT NOT NULL DEFAULT 'zen' CHECK(english_font IN ('zen','ibm','polyamine','cormorant'));
  INSERT INTO migrations(version) VALUES(35);
  COMMIT;
`);

const hasV36 = database.prepare("SELECT 1 FROM migrations WHERE version = 36").get();
if (!hasV36) database.exec(`
  BEGIN;
  CREATE TABLE meal_reminder_rules (
    meal_type TEXT PRIMARY KEY CHECK(meal_type IN ('breakfast','lunch','dinner')),
    remind_at TEXT NOT NULL CHECK(remind_at GLOB '[0-2][0-9]:[0-5][0-9]'),
    enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0,1)),
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  INSERT INTO meal_reminder_rules(meal_type,remind_at,enabled) VALUES
    ('breakfast','10:00',1),('lunch','14:00',1),('dinner','20:00',1);
  CREATE UNIQUE INDEX idx_meal_notification_once ON notification_deliveries(target_type,target_id,scheduled_at) WHERE source_type='meal_missing';
  INSERT INTO migrations(version) VALUES(36);
  COMMIT;
`);

const hasV37 = database.prepare("SELECT 1 FROM migrations WHERE version = 37").get();
if (!hasV37) database.exec(`
  BEGIN;
  ALTER TABLE cat_routines ADD COLUMN recurrence_mode TEXT NOT NULL DEFAULT 'completion' CHECK(recurrence_mode IN ('completion','fixed'));
  ALTER TABLE cat_routines ADD COLUMN anchor_date TEXT;
  ALTER TABLE cat_routines ADD COLUMN first_due_date TEXT;
  ALTER TABLE cat_routines ADD COLUMN next_due_date TEXT;
  ALTER TABLE cat_routines ADD COLUMN configured_reminder_time TEXT;
  ALTER TABLE cat_routines ADD COLUMN timezone TEXT NOT NULL DEFAULT 'Asia/Shanghai';
  UPDATE cat_routines SET anchor_date=date(first_due_at,'+8 hours'),first_due_date=date(first_due_at,'+8 hours'),next_due_date=date(next_due_at,'+8 hours'),configured_reminder_time=strftime('%H:%M',first_due_at,'+8 hours');
  ALTER TABLE tracker_reminders ADD COLUMN notification_mode TEXT NOT NULL DEFAULT 'missing' CHECK(notification_mode IN ('standard','missing'));
  ALTER TABLE tracker_reminders ADD COLUMN configured_time TEXT NOT NULL DEFAULT '20:00';
  ALTER TABLE tracker_reminders ADD COLUMN period_days INTEGER NOT NULL DEFAULT 1 CHECK(period_days>0);
  ALTER TABLE tracker_reminders ADD COLUMN anchor_date TEXT NOT NULL DEFAULT '1970-01-01';
  ALTER TABLE tracker_reminders ADD COLUMN next_due_at TEXT;
  ALTER TABLE tracker_reminders ADD COLUMN timezone TEXT NOT NULL DEFAULT 'Asia/Shanghai';
  ALTER TABLE tracker_reminders ADD COLUMN reminder_id INTEGER REFERENCES reminders(id) ON DELETE SET NULL;
  UPDATE tracker_reminders SET notification_mode=CASE WHEN reminder_type='scheduled' THEN 'standard' ELSE 'missing' END,configured_time=CASE WHEN schedule_rule GLOB '[0-2][0-9]:[0-5][0-9]' THEN schedule_rule ELSE configured_time END,period_days=COALESCE(interval_days,1),anchor_date=date('now','+8 hours');
  UPDATE tracker_reminders SET next_due_at=strftime('%Y-%m-%dT%H:%M:%fZ',anchor_date || ' ' || configured_time,printf('+%d days',CASE WHEN notification_mode='missing' THEN period_days-1 ELSE 0 END),'-8 hours');
  INSERT INTO reminders(title,target_type,target_id,source_type,source_id,schedule_type,starts_at,next_due_at,due_has_explicit_time,interval_value,interval_unit,times_of_day,timezone,note,lead_time_minutes,status,is_active)
    SELECT t.name,'tracker',tr.tracker_id,'tracker_' || tr.notification_mode,tr.id,'interval',tr.next_due_at,tr.next_due_at,1,tr.period_days,'day','[]',tr.timezone,'',0,CASE WHEN tr.enabled=1 THEN 'scheduled' ELSE 'cancelled' END,tr.enabled FROM tracker_reminders tr JOIN trackers t ON t.id=tr.tracker_id WHERE tr.reminder_id IS NULL;
  UPDATE tracker_reminders SET reminder_id=(SELECT id FROM reminders WHERE source_id=tracker_reminders.id AND source_type IN ('tracker_standard','tracker_missing') ORDER BY id DESC LIMIT 1) WHERE reminder_id IS NULL;
  CREATE UNIQUE INDEX idx_tracker_notification_once ON notification_deliveries(source_type,source_id,scheduled_at) WHERE source_type IN ('tracker_standard','tracker_missing');
  INSERT INTO migrations(version) VALUES(37);
  COMMIT;
`);

const hasV38 = database.prepare("SELECT 1 FROM migrations WHERE version = 38").get();
if (!hasV38) database.exec(`
  BEGIN;
  CREATE TABLE lucius_post_comments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL DEFAULT 'local',
    post_id INTEGER NOT NULL REFERENCES lucius_posts(id) ON DELETE CASCADE,
    author TEXT NOT NULL CHECK(author IN ('user','lucius')),
    content TEXT NOT NULL CHECK(length(trim(content)) BETWEEN 1 AND 2000),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE INDEX lucius_post_comments_post_created ON lucius_post_comments(user_id,post_id,created_at,id);
  INSERT INTO migrations(version) VALUES(38);
  COMMIT;
`);

const hasV39 = database.prepare("SELECT 1 FROM migrations WHERE version = 39").get();
if (!hasV39) database.exec(`
  BEGIN;
  CREATE TABLE memory_entities (
    id TEXT PRIMARY KEY,user_id TEXT NOT NULL DEFAULT 'local',canonical_name TEXT NOT NULL CHECK(length(trim(canonical_name)) BETWEEN 1 AND 200),
    entity_type TEXT NOT NULL CHECK(length(trim(entity_type)) BETWEEN 1 AND 80),aliases TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(aliases) AND json_type(aliases)='array' AND json_array_length(aliases)<=50),
    description TEXT CHECK(description IS NULL OR length(description)<=5000),status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','archived','merged')),
    merged_into_entity_id TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(id,user_id),
    FOREIGN KEY(merged_into_entity_id,user_id) REFERENCES memory_entities(id,user_id) ON DELETE RESTRICT,
    CHECK(merged_into_entity_id IS NULL OR merged_into_entity_id<>id),CHECK((status='merged')=(merged_into_entity_id IS NOT NULL))
  );
  CREATE TABLE memory_facts (
    id TEXT PRIMARY KEY,user_id TEXT NOT NULL DEFAULT 'local',subject_entity_id TEXT NOT NULL,predicate TEXT NOT NULL CHECK(length(trim(predicate)) BETWEEN 1 AND 120),
    object_entity_id TEXT,object_value TEXT CHECK(object_value IS NULL OR (json_valid(object_value) AND json_type(object_value)<>'null')),perspective_entity_id TEXT,
    confidence REAL NOT NULL DEFAULT 1 CHECK(confidence BETWEEN 0 AND 1),importance INTEGER NOT NULL DEFAULT 3 CHECK(typeof(importance)='integer' AND importance BETWEEN 1 AND 5),
    valid_from TEXT,valid_to TEXT,status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','invalidated')),invalidated_at TEXT,invalidation_reason TEXT CHECK(invalidation_reason IS NULL OR length(invalidation_reason)<=2000),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(id,user_id),
    FOREIGN KEY(subject_entity_id,user_id) REFERENCES memory_entities(id,user_id) ON DELETE RESTRICT,
    FOREIGN KEY(object_entity_id,user_id) REFERENCES memory_entities(id,user_id) ON DELETE RESTRICT,
    FOREIGN KEY(perspective_entity_id,user_id) REFERENCES memory_entities(id,user_id) ON DELETE RESTRICT,
    CHECK((object_entity_id IS NULL)<>(object_value IS NULL)),CHECK(valid_from IS NULL OR valid_to IS NULL OR valid_to>=valid_from),
    CHECK((status='active' AND invalidated_at IS NULL AND invalidation_reason IS NULL) OR (status='invalidated' AND invalidated_at IS NOT NULL))
  );
  CREATE TABLE memory_sources (
    id TEXT PRIMARY KEY,user_id TEXT NOT NULL DEFAULT 'local',fact_id TEXT NOT NULL,source_resource TEXT NOT NULL CHECK(length(trim(source_resource)) BETWEEN 1 AND 100),
    source_record_id TEXT CHECK(source_record_id IS NULL OR length(source_record_id) BETWEEN 1 AND 300),source_url TEXT CHECK(source_url IS NULL OR length(source_url)<=2000),excerpt TEXT CHECK(excerpt IS NULL OR length(excerpt)<=10000),note TEXT CHECK(note IS NULL OR length(note)<=2000),created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(id,user_id),
    FOREIGN KEY(fact_id,user_id) REFERENCES memory_facts(id,user_id) ON DELETE CASCADE,
    CHECK(source_record_id IS NOT NULL OR source_url IS NOT NULL OR excerpt IS NOT NULL OR note IS NOT NULL)
  );
  CREATE INDEX idx_memory_entities_list ON memory_entities(user_id,status,entity_type,updated_at DESC);
  CREATE INDEX idx_memory_entities_name ON memory_entities(user_id,canonical_name COLLATE NOCASE);
  CREATE INDEX idx_memory_facts_subject ON memory_facts(user_id,subject_entity_id,status,updated_at DESC);
  CREATE INDEX idx_memory_facts_object ON memory_facts(user_id,object_entity_id,status,updated_at DESC) WHERE object_entity_id IS NOT NULL;
  CREATE INDEX idx_memory_facts_perspective ON memory_facts(user_id,perspective_entity_id,status,updated_at DESC) WHERE perspective_entity_id IS NOT NULL;
  CREATE INDEX idx_memory_sources_fact ON memory_sources(user_id,fact_id,created_at,id);
  CREATE INDEX idx_memory_sources_origin ON memory_sources(user_id,source_resource,source_record_id);
  CREATE UNIQUE INDEX idx_memory_sources_unique_record ON memory_sources(user_id,fact_id,source_resource,source_record_id) WHERE source_record_id IS NOT NULL;
  INSERT INTO migrations(version) VALUES(39);
  COMMIT;
`);

const hasV40 = database.prepare("SELECT 1 FROM migrations WHERE version = 40").get();
if (!hasV40) database.exec(`
  BEGIN;
  CREATE TABLE weight_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,user_id TEXT NOT NULL DEFAULT 'local',occurred_at TEXT NOT NULL,
    occurred_has_explicit_time INTEGER NOT NULL DEFAULT 1 CHECK(occurred_has_explicit_time IN(0,1)),
    weight_kg REAL NOT NULL CHECK(weight_kg BETWEEN 20 AND 500),source TEXT NOT NULL DEFAULT 'manual' CHECK(source IN('manual','apple_health')),
    healthkit_sample_id TEXT,healthkit_source_bundle TEXT,healthkit_source_name TEXT,healthkit_sync_identifier TEXT,
    healthkit_sync_version INTEGER NOT NULL DEFAULT 1 CHECK(healthkit_sync_version>=1),created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE INDEX idx_weight_records_user_occurred ON weight_records(user_id,occurred_at DESC,id DESC);
  CREATE UNIQUE INDEX idx_weight_records_healthkit_sample ON weight_records(user_id,healthkit_sample_id) WHERE healthkit_sample_id IS NOT NULL;
  CREATE UNIQUE INDEX idx_weight_records_healthkit_sync ON weight_records(user_id,healthkit_sync_identifier) WHERE healthkit_sync_identifier IS NOT NULL;
  CREATE TABLE weight_settings (user_id TEXT PRIMARY KEY NOT NULL DEFAULT 'local',target_weight_kg REAL,reminder_enabled INTEGER NOT NULL DEFAULT 0 CHECK(reminder_enabled IN(0,1)),reminder_time TEXT NOT NULL DEFAULT '08:00',updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
  INSERT INTO weight_settings(user_id) VALUES('local');
  INSERT INTO migrations(version) VALUES(40);
  COMMIT;
`);

const hasV41 = database.prepare("SELECT 1 FROM migrations WHERE version = 41").get();
if (!hasV41) database.exec(`
  BEGIN;
  ALTER TABLE notification_deliveries ADD COLUMN dedupe_key TEXT;
  ALTER TABLE reminders ADD COLUMN repeat_while_overdue INTEGER NOT NULL DEFAULT 0 CHECK(repeat_while_overdue IN (0,1));
  ALTER TABLE cat_routines ADD COLUMN repeat_while_overdue INTEGER NOT NULL DEFAULT 0 CHECK(repeat_while_overdue IN (0,1));
  CREATE UNIQUE INDEX idx_notification_delivery_dedupe ON notification_deliveries(dedupe_key) WHERE dedupe_key IS NOT NULL;
  INSERT INTO migrations(version) VALUES(41);
  COMMIT;
`);

// Older local databases may have recorded migration 41 before the column was added.
if (!sqliteHasColumn("reminders", "repeat_while_overdue")) database.exec("ALTER TABLE reminders ADD COLUMN repeat_while_overdue INTEGER NOT NULL DEFAULT 0 CHECK(repeat_while_overdue IN (0,1));");
if (!sqliteHasColumn("cat_routines", "repeat_while_overdue")) database.exec("ALTER TABLE cat_routines ADD COLUMN repeat_while_overdue INTEGER NOT NULL DEFAULT 0 CHECK(repeat_while_overdue IN (0,1));");

const hasV42 = database.prepare("SELECT 1 FROM migrations WHERE version = 42").get();
if (!hasV42) database.exec(`
  BEGIN;
  CREATE TABLE menstrual_periods (
    id INTEGER PRIMARY KEY AUTOINCREMENT,user_id TEXT NOT NULL DEFAULT 'local',started_on TEXT NOT NULL,ended_on TEXT,
    notes TEXT NOT NULL DEFAULT '' CHECK(length(notes)<=5000),created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(id,user_id),CHECK(ended_on IS NULL OR ended_on>=started_on)
  );
  CREATE TABLE menstrual_flow_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,user_id TEXT NOT NULL DEFAULT 'local',period_id INTEGER,occurred_at TEXT NOT NULL,
    occurred_has_explicit_time INTEGER NOT NULL DEFAULT 0 CHECK(occurred_has_explicit_time IN(0,1)),flow TEXT NOT NULL CHECK(flow IN('none','unspecified','light','medium','heavy')),
    is_cycle_start INTEGER NOT NULL DEFAULT 0 CHECK(is_cycle_start IN(0,1)),notes TEXT NOT NULL DEFAULT '' CHECK(length(notes)<=5000),created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(period_id,user_id) REFERENCES menstrual_periods(id,user_id) ON DELETE RESTRICT,CHECK(NOT is_cycle_start OR period_id IS NOT NULL)
  );
  CREATE TABLE medication_presets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,user_id TEXT NOT NULL DEFAULT 'local',name TEXT NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 200),
    default_dose_text TEXT NOT NULL DEFAULT '' CHECK(length(default_dose_text)<=200),min_reminder_interval_minutes INTEGER NOT NULL CHECK(min_reminder_interval_minutes BETWEEN 1 AND 43200),
    reminder_enabled INTEGER NOT NULL DEFAULT 0 CHECK(reminder_enabled IN(0,1)),period_link_enabled INTEGER NOT NULL DEFAULT 0 CHECK(period_link_enabled IN(0,1)),
    notes TEXT NOT NULL DEFAULT '' CHECK(length(notes)<=5000),archived_at TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(id,user_id)
  );
  CREATE TABLE medication_dose_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,user_id TEXT NOT NULL DEFAULT 'local',medication_preset_id INTEGER NOT NULL,period_id INTEGER,taken_at TEXT NOT NULL,
    medication_name_snapshot TEXT NOT NULL CHECK(length(trim(medication_name_snapshot)) BETWEEN 1 AND 200),dose_text TEXT NOT NULL DEFAULT '' CHECK(length(dose_text)<=200),
    notes TEXT NOT NULL DEFAULT '' CHECK(length(notes)<=5000),created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(medication_preset_id,user_id) REFERENCES medication_presets(id,user_id) ON DELETE RESTRICT,
    FOREIGN KEY(period_id,user_id) REFERENCES menstrual_periods(id,user_id) ON DELETE RESTRICT
  );
  CREATE INDEX idx_menstrual_periods_user_started ON menstrual_periods(user_id,started_on DESC,id DESC);
  CREATE UNIQUE INDEX idx_menstrual_periods_one_open ON menstrual_periods(user_id) WHERE ended_on IS NULL;
  CREATE INDEX idx_menstrual_flow_user_occurred ON menstrual_flow_records(user_id,occurred_at DESC,id DESC);
  CREATE INDEX idx_menstrual_flow_period ON menstrual_flow_records(user_id,period_id,occurred_at DESC);
  CREATE UNIQUE INDEX idx_menstrual_flow_cycle_start ON menstrual_flow_records(user_id,period_id) WHERE is_cycle_start=1 AND period_id IS NOT NULL;
  CREATE INDEX idx_medication_presets_user_active ON medication_presets(user_id,archived_at,name);
  CREATE INDEX idx_medication_doses_user_taken ON medication_dose_events(user_id,taken_at DESC,id DESC);
  CREATE INDEX idx_medication_doses_preset ON medication_dose_events(user_id,medication_preset_id,taken_at DESC);
  INSERT INTO migrations(version) VALUES(42);
  COMMIT;
`);

const hasV43 = database.prepare("SELECT 1 FROM migrations WHERE version = 43").get();
if (!hasV43) database.exec(`
  BEGIN;
  CREATE UNIQUE INDEX IF NOT EXISTS idx_menstrual_periods_one_open ON menstrual_periods(user_id) WHERE ended_on IS NULL;
  INSERT INTO migrations(version) VALUES(43);
  COMMIT;
`);

const hasV44 = database.prepare("SELECT 1 FROM migrations WHERE version = 44").get();
if (!hasV44) {
  database.exec("PRAGMA foreign_keys = OFF");
  try {
    database.exec(`
      BEGIN;
      CREATE TABLE reminders_v44 (
        id INTEGER PRIMARY KEY AUTOINCREMENT,title TEXT NOT NULL,target_type TEXT NOT NULL CHECK(target_type IN ('cat','cat_household','tracker','health')),target_id INTEGER,source_type TEXT,source_id INTEGER,
        schedule_type TEXT NOT NULL CHECK(schedule_type IN ('one_time','interval','course')),starts_at TEXT NOT NULL,next_due_at TEXT,due_has_explicit_time INTEGER NOT NULL DEFAULT 1 CHECK(due_has_explicit_time IN (0,1)),interval_value INTEGER,interval_unit TEXT,times_of_day TEXT NOT NULL DEFAULT '[]',ends_at TEXT,timezone TEXT NOT NULL DEFAULT 'Asia/Shanghai',note TEXT NOT NULL DEFAULT '',lead_time_minutes INTEGER NOT NULL DEFAULT 0 CHECK(lead_time_minutes BETWEEN 0 AND 525600),repeat_while_overdue INTEGER NOT NULL DEFAULT 0 CHECK(repeat_while_overdue IN (0,1)),status TEXT NOT NULL DEFAULT 'scheduled' CHECK(status IN ('scheduled','sent','cancelled','failed','completed')),is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0,1)),last_completed_at TEXT,snoozed_until TEXT,last_notified_at TEXT,sent_at TEXT,cancelled_at TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      INSERT INTO reminders_v44(id,title,target_type,target_id,source_type,source_id,schedule_type,starts_at,next_due_at,due_has_explicit_time,interval_value,interval_unit,times_of_day,ends_at,timezone,note,lead_time_minutes,repeat_while_overdue,status,is_active,last_completed_at,snoozed_until,last_notified_at,sent_at,cancelled_at,created_at,updated_at)
        SELECT id,title,target_type,target_id,source_type,source_id,schedule_type,starts_at,next_due_at,due_has_explicit_time,interval_value,interval_unit,times_of_day,ends_at,timezone,note,lead_time_minutes,repeat_while_overdue,status,is_active,last_completed_at,snoozed_until,last_notified_at,sent_at,cancelled_at,created_at,updated_at FROM reminders;
      DROP TABLE reminders;
      ALTER TABLE reminders_v44 RENAME TO reminders;
      CREATE INDEX idx_reminders_due ON reminders(is_active,next_due_at);
      CREATE INDEX idx_reminders_status_due ON reminders(status,is_active,next_due_at);
      CREATE UNIQUE INDEX idx_reminders_period_medication_projection ON reminders(source_type,source_id) WHERE source_type='period_medication';
      INSERT INTO migrations(version) VALUES(44);
      COMMIT;
    `);
  } catch (error) {
    try { database.exec("ROLLBACK"); } catch {}
    throw error;
  } finally {
    database.exec("PRAGMA foreign_keys = ON");
  }
}

const hasV45 = database.prepare("SELECT 1 FROM migrations WHERE version = 45").get();
if (!hasV45) database.exec(`
  BEGIN;
  ALTER TABLE menstrual_flow_records ADD COLUMN ended_at TEXT;
  ALTER TABLE menstrual_flow_records ADD COLUMN source TEXT NOT NULL DEFAULT 'manual' CHECK(source IN('manual','apple_health'));
  ALTER TABLE menstrual_flow_records ADD COLUMN healthkit_sample_id TEXT;
  ALTER TABLE menstrual_flow_records ADD COLUMN healthkit_source_bundle TEXT;
  ALTER TABLE menstrual_flow_records ADD COLUMN healthkit_source_name TEXT;
  ALTER TABLE menstrual_flow_records ADD COLUMN healthkit_sync_identifier TEXT;
  ALTER TABLE menstrual_flow_records ADD COLUMN healthkit_sync_version INTEGER NOT NULL DEFAULT 1 CHECK(healthkit_sync_version>=1);
  ALTER TABLE menstrual_flow_records ADD COLUMN healthkit_sync_status TEXT NOT NULL DEFAULT 'pending' CHECK(healthkit_sync_status IN('pending','synced','pending_delete'));
  ALTER TABLE menstrual_flow_records ADD COLUMN deleted_at TEXT;
  UPDATE menstrual_flow_records
    SET ended_at=occurred_at,
        healthkit_sync_identifier='evaorbit.menstrual_flow.' || lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))),2) || '-a' || substr(lower(hex(randomblob(2))),2) || '-' || lower(hex(randomblob(6)));
  CREATE UNIQUE INDEX idx_menstrual_flow_healthkit_sample ON menstrual_flow_records(user_id,healthkit_sample_id) WHERE healthkit_sample_id IS NOT NULL;
  CREATE UNIQUE INDEX idx_menstrual_flow_healthkit_sync ON menstrual_flow_records(user_id,healthkit_sync_identifier) WHERE healthkit_sync_identifier IS NOT NULL;
  CREATE INDEX idx_menstrual_flow_healthkit_pending ON menstrual_flow_records(user_id,healthkit_sync_status,updated_at) WHERE healthkit_sync_status<>'synced';
  INSERT INTO migrations(version) VALUES(45);
  COMMIT;
`);

const hasV46 = database.prepare("SELECT 1 FROM migrations WHERE version = 46").get();
if (!hasV46) {
  database.exec("PRAGMA foreign_keys = OFF");
  try {
    database.exec(`
      BEGIN;
      CREATE TABLE reminders_v46 (
        id INTEGER PRIMARY KEY AUTOINCREMENT,title TEXT NOT NULL,target_type TEXT NOT NULL CHECK(target_type IN ('cat','cat_household','tracker','health','subscription')),target_id INTEGER,source_type TEXT,source_id INTEGER,
        schedule_type TEXT NOT NULL CHECK(schedule_type IN ('one_time','interval','course')),starts_at TEXT NOT NULL,next_due_at TEXT,due_has_explicit_time INTEGER NOT NULL DEFAULT 1 CHECK(due_has_explicit_time IN (0,1)),interval_value INTEGER,interval_unit TEXT,times_of_day TEXT NOT NULL DEFAULT '[]',ends_at TEXT,timezone TEXT NOT NULL DEFAULT 'Asia/Shanghai',note TEXT NOT NULL DEFAULT '',lead_time_minutes INTEGER NOT NULL DEFAULT 0 CHECK(lead_time_minutes BETWEEN 0 AND 525600),repeat_while_overdue INTEGER NOT NULL DEFAULT 0 CHECK(repeat_while_overdue IN (0,1)),status TEXT NOT NULL DEFAULT 'scheduled' CHECK(status IN ('scheduled','sent','cancelled','failed','completed')),is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0,1)),last_completed_at TEXT,snoozed_until TEXT,last_notified_at TEXT,sent_at TEXT,cancelled_at TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      INSERT INTO reminders_v46 SELECT * FROM reminders;
      DROP TABLE reminders;
      ALTER TABLE reminders_v46 RENAME TO reminders;
      CREATE INDEX idx_reminders_due ON reminders(is_active,next_due_at);
      CREATE INDEX idx_reminders_status_due ON reminders(status,is_active,next_due_at);
      CREATE UNIQUE INDEX idx_reminders_period_medication_projection ON reminders(source_type,source_id) WHERE source_type='period_medication';
      CREATE UNIQUE INDEX idx_reminders_subscription_projection ON reminders(source_type,source_id) WHERE source_type='subscription_renewal';
      CREATE TABLE subscriptions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,user_id TEXT NOT NULL DEFAULT 'local',name TEXT NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 200),current_amount_minor INTEGER NOT NULL CHECK(current_amount_minor>=0),currency TEXT NOT NULL CHECK(length(currency)=3),billing_interval_value INTEGER NOT NULL CHECK(billing_interval_value>0),billing_interval_unit TEXT NOT NULL CHECK(billing_interval_unit IN('day','week','month','year')),started_on TEXT NOT NULL,next_renewal_on TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'active' CHECK(status IN('active','paused','ended')),auto_renew INTEGER NOT NULL DEFAULT 1 CHECK(auto_renew IN(0,1)),reminder_enabled INTEGER NOT NULL DEFAULT 0 CHECK(reminder_enabled IN(0,1)),reminder_days_before INTEGER NOT NULL DEFAULT 3 CHECK(reminder_days_before BETWEEN 0 AND 3650),reminder_time TEXT,reminder_id INTEGER UNIQUE REFERENCES reminders(id) ON DELETE SET NULL,notes TEXT NOT NULL DEFAULT '' CHECK(length(notes)<=5000),paused_at TEXT,ended_at TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(id,user_id)
      );
      CREATE TABLE subscription_payments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,user_id TEXT NOT NULL DEFAULT 'local',subscription_id INTEGER NOT NULL,scheduled_for TEXT NOT NULL,paid_on TEXT NOT NULL,amount_minor INTEGER NOT NULL CHECK(amount_minor>=0),currency TEXT NOT NULL CHECK(length(currency)=3),note TEXT NOT NULL DEFAULT '' CHECK(length(note)<=5000),created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,FOREIGN KEY(subscription_id,user_id) REFERENCES subscriptions(id,user_id) ON DELETE CASCADE,UNIQUE(user_id,subscription_id,scheduled_for)
      );
      CREATE TABLE subscription_price_changes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,user_id TEXT NOT NULL DEFAULT 'local',subscription_id INTEGER NOT NULL,effective_on TEXT NOT NULL,old_amount_minor INTEGER NOT NULL CHECK(old_amount_minor>=0),new_amount_minor INTEGER NOT NULL CHECK(new_amount_minor>=0),old_currency TEXT NOT NULL,new_currency TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,FOREIGN KEY(subscription_id,user_id) REFERENCES subscriptions(id,user_id) ON DELETE CASCADE
      );
      CREATE INDEX idx_subscriptions_status_due ON subscriptions(status,next_renewal_on);
      CREATE INDEX idx_subscription_payments_subscription ON subscription_payments(subscription_id,paid_on DESC,id DESC);
      CREATE INDEX idx_subscription_price_changes_subscription ON subscription_price_changes(subscription_id,effective_on DESC,id DESC);
      INSERT INTO migrations(version) VALUES(46);
      COMMIT;
    `);
  } catch (error) {
    try { database.exec("ROLLBACK"); } catch {}
    throw error;
  } finally {
    database.exec("PRAGMA foreign_keys = ON");
  }
}

const hasV47 = database.prepare("SELECT 1 FROM migrations WHERE version = 47").get();
if (!hasV47) {
  database.exec("PRAGMA foreign_keys = OFF");
  try {
    database.exec(`
      BEGIN;
      ALTER TABLE tasks ADD COLUMN due_time TEXT;
      ALTER TABLE tasks ADD COLUMN reminder_id INTEGER REFERENCES reminders(id) ON DELETE SET NULL;
      CREATE UNIQUE INDEX idx_tasks_reminder_id ON tasks(reminder_id) WHERE reminder_id IS NOT NULL;
      CREATE TABLE reminders_v47 (
        id INTEGER PRIMARY KEY AUTOINCREMENT,title TEXT NOT NULL,target_type TEXT NOT NULL CHECK(target_type IN ('cat','cat_household','tracker','health','subscription','task')),target_id INTEGER,source_type TEXT,source_id INTEGER,
        schedule_type TEXT NOT NULL CHECK(schedule_type IN ('one_time','interval','course')),starts_at TEXT NOT NULL,next_due_at TEXT,due_has_explicit_time INTEGER NOT NULL DEFAULT 1 CHECK(due_has_explicit_time IN (0,1)),interval_value INTEGER,interval_unit TEXT,times_of_day TEXT NOT NULL DEFAULT '[]',ends_at TEXT,timezone TEXT NOT NULL DEFAULT 'Asia/Shanghai',note TEXT NOT NULL DEFAULT '',lead_time_minutes INTEGER NOT NULL DEFAULT 0 CHECK(lead_time_minutes BETWEEN 0 AND 525600),repeat_while_overdue INTEGER NOT NULL DEFAULT 0 CHECK(repeat_while_overdue IN (0,1)),status TEXT NOT NULL DEFAULT 'scheduled' CHECK(status IN ('scheduled','sent','cancelled','failed','completed')),is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0,1)),last_completed_at TEXT,snoozed_until TEXT,last_notified_at TEXT,sent_at TEXT,cancelled_at TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      INSERT INTO reminders_v47 SELECT * FROM reminders;
      DROP TABLE reminders;
      ALTER TABLE reminders_v47 RENAME TO reminders;
      CREATE INDEX idx_reminders_due ON reminders(is_active,next_due_at);
      CREATE INDEX idx_reminders_status_due ON reminders(status,is_active,next_due_at);
      CREATE UNIQUE INDEX idx_reminders_period_medication_projection ON reminders(source_type,source_id) WHERE source_type='period_medication';
      CREATE UNIQUE INDEX idx_reminders_subscription_projection ON reminders(source_type,source_id) WHERE source_type='subscription_renewal';
      CREATE UNIQUE INDEX idx_reminders_task_projection ON reminders(source_type,source_id) WHERE source_type='task_due';
      INSERT INTO migrations(version) VALUES(47);
      COMMIT;
    `);
  } catch (error) {
    try { database.exec("ROLLBACK"); } catch {}
    throw error;
  } finally {
    database.exec("PRAGMA foreign_keys = ON");
  }
}

const hasV48 = database.prepare("SELECT 1 FROM migrations WHERE version = 48").get();
if (!hasV48) database.exec(`
  BEGIN;
  ALTER TABLE memory_facts ADD COLUMN epistemic_type TEXT NOT NULL DEFAULT 'unknown' CHECK(epistemic_type IN ('direct_statement','recorded_observation','derived','agent_judgment','external_report','unknown'));
  ALTER TABLE memory_facts ADD COLUMN supersedes_fact_id TEXT REFERENCES memory_facts(id) ON DELETE RESTRICT;
  CREATE UNIQUE INDEX idx_memory_facts_supersedes ON memory_facts(user_id,supersedes_fact_id) WHERE supersedes_fact_id IS NOT NULL;
  CREATE TABLE memory_fact_candidates (
    id TEXT PRIMARY KEY,user_id TEXT NOT NULL DEFAULT 'local',proposed_fact TEXT NOT NULL CHECK(json_valid(proposed_fact) AND json_type(proposed_fact)='object'),
    proposed_sources TEXT NOT NULL CHECK(json_valid(proposed_sources) AND json_type(proposed_sources)='array' AND json_array_length(proposed_sources)>0),
    proposed_by TEXT NOT NULL CHECK(proposed_by IN ('user','model','system','import')),proposer_model TEXT,
    status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','promoted','rejected')),review_note TEXT CHECK(review_note IS NULL OR length(review_note)<=2000),
    promoted_fact_id TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,reviewed_at TEXT,
    FOREIGN KEY(promoted_fact_id,user_id) REFERENCES memory_facts(id,user_id) ON DELETE RESTRICT,
    CHECK((status='pending' AND reviewed_at IS NULL AND promoted_fact_id IS NULL) OR (status='promoted' AND reviewed_at IS NOT NULL AND promoted_fact_id IS NOT NULL) OR (status='rejected' AND reviewed_at IS NOT NULL AND promoted_fact_id IS NULL))
  );
  CREATE INDEX idx_memory_fact_candidates_status ON memory_fact_candidates(user_id,status,created_at DESC,id);
  INSERT INTO migrations(version) VALUES(48);
  COMMIT;
`);

const hasV49 = database.prepare("SELECT 1 FROM migrations WHERE version = 49").get();
if (!hasV49) database.exec(`
  BEGIN;
  ALTER TABLE reminders ADD COLUMN overdue_after TEXT;
  CREATE TABLE task_reminders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,user_id TEXT NOT NULL DEFAULT 'local',task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
    reminder_id INTEGER UNIQUE REFERENCES reminders(id) ON DELETE SET NULL,trigger_type TEXT NOT NULL CHECK(trigger_type IN ('absolute','relative')),
    absolute_date TEXT,absolute_time TEXT,relative_to TEXT CHECK(relative_to IN ('due')),offset_minutes INTEGER,timezone TEXT NOT NULL DEFAULT 'Asia/Shanghai',
    repeat_while_overdue INTEGER NOT NULL DEFAULT 0 CHECK(repeat_while_overdue IN (0,1)),created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK((trigger_type='absolute' AND absolute_date IS NOT NULL AND absolute_time IS NOT NULL AND relative_to IS NULL AND offset_minutes IS NULL) OR (trigger_type='relative' AND absolute_date IS NULL AND absolute_time IS NULL AND relative_to='due' AND offset_minutes IS NOT NULL))
  );
  CREATE INDEX idx_task_reminders_task ON task_reminders(user_id,task_id,id);
  CREATE UNIQUE INDEX idx_task_reminder_projection ON reminders(source_type,source_id) WHERE source_type='task_reminder';
  INSERT INTO task_reminders(task_id,reminder_id,trigger_type,relative_to,offset_minutes,timezone,repeat_while_overdue)
    SELECT t.id,t.reminder_id,'relative','due',0,coalesce(r.timezone,'Asia/Shanghai'),coalesce(r.repeat_while_overdue,0) FROM tasks t JOIN reminders r ON r.id=t.reminder_id;
  UPDATE reminders SET source_type='task_reminder',source_id=(SELECT id FROM task_reminders WHERE reminder_id=reminders.id),overdue_after=(SELECT next_due_at FROM reminders source WHERE source.id=reminders.id) WHERE id IN (SELECT reminder_id FROM task_reminders);
  INSERT INTO migrations(version) VALUES(49);
  COMMIT;
`);

const hasV50 = database.prepare("SELECT 1 FROM migrations WHERE version = 50").get();
if (!hasV50) database.exec(`
  BEGIN;
  CREATE TABLE calendar_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,user_id TEXT NOT NULL DEFAULT 'local',title TEXT NOT NULL,notes TEXT NOT NULL DEFAULT '',
    start_at TEXT NOT NULL,end_at TEXT NOT NULL,is_all_day INTEGER NOT NULL DEFAULT 0 CHECK(is_all_day IN (0,1)),timezone TEXT,
    location TEXT NOT NULL DEFAULT '',status TEXT NOT NULL DEFAULT 'confirmed' CHECK(status IN ('confirmed','tentative','cancelled')),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE INDEX idx_calendar_events_window ON calendar_events(user_id,start_at,end_at);
  CREATE TABLE eventkit_links (
    id INTEGER PRIMARY KEY AUTOINCREMENT,user_id TEXT NOT NULL DEFAULT 'local',installation_id TEXT NOT NULL,entity_type TEXT NOT NULL CHECK(entity_type IN ('task','calendar_event')),eo_id INTEGER NOT NULL,
    eventkit_entity_type TEXT NOT NULL CHECK(eventkit_entity_type IN ('reminder','event')),calendar_item_identifier TEXT NOT NULL,external_identifier TEXT,calendar_identifier TEXT NOT NULL,source_identifier TEXT NOT NULL,
    last_synced_hash TEXT NOT NULL,last_synced_snapshot TEXT NOT NULL CHECK(json_valid(last_synced_snapshot)),apple_last_modified_at TEXT,last_synced_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id,installation_id,entity_type,eo_id),UNIQUE(user_id,installation_id,eventkit_entity_type,calendar_item_identifier)
  );
  CREATE INDEX idx_eventkit_links_recovery ON eventkit_links(user_id,installation_id,eventkit_entity_type,external_identifier,calendar_identifier,source_identifier);
  INSERT INTO migrations(version) VALUES(50);
  COMMIT;
`);

const hasV51=database.prepare("SELECT 1 FROM migrations WHERE version=51").get();
if(!hasV51)database.exec(`BEGIN; ALTER TABLE task_reminders ADD COLUMN delivery_channel TEXT NOT NULL DEFAULT 'pwa' CHECK(delivery_channel IN ('pwa','apple_reminders')); INSERT INTO migrations(version) VALUES(51); COMMIT;`);

const hasV52=database.prepare("SELECT 1 FROM migrations WHERE version=52").get();
if(!hasV52)database.exec(`BEGIN; ALTER TABLE tasks ADD COLUMN completed_at TEXT; INSERT INTO migrations(version) VALUES(52); COMMIT;`);

const hasV53=database.prepare("SELECT 1 FROM migrations WHERE version=53").get();
if(!hasV53)database.exec(`
  BEGIN;
  ALTER TABLE ui_preferences RENAME TO ui_preferences_v52;
  CREATE TABLE ui_preferences (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    home_module_order TEXT NOT NULL DEFAULT '${JSON.stringify(HOME_MODULE_IDS)}',
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    appearance_mode TEXT NOT NULL DEFAULT 'system' CHECK(appearance_mode IN ('system','light','dark')),
    color_theme TEXT NOT NULL DEFAULT 'editorial' CHECK(color_theme IN ('editorial','rosewood','powderblue','mistviolet')),
    ui_language TEXT NOT NULL DEFAULT 'zh-CN' CHECK(ui_language IN ('zh-CN','en')),
    chinese_font TEXT NOT NULL DEFAULT 'canger' CHECK(chinese_font IN ('canger','lxgw','alimama','ibm')),
    english_font TEXT NOT NULL DEFAULT 'zen' CHECK(english_font IN ('zen','ibm','polyamine','cormorant'))
  );
  INSERT INTO ui_preferences(id,home_module_order,updated_at,appearance_mode,color_theme,ui_language,chinese_font,english_font)
    SELECT id,home_module_order,updated_at,appearance_mode,color_theme,ui_language,chinese_font,english_font FROM ui_preferences_v52;
  DROP TABLE ui_preferences_v52;
  INSERT INTO migrations(version) VALUES(53);
  COMMIT;
`);

const hasV54=database.prepare("SELECT 1 FROM migrations WHERE version=54").get();
if(!hasV54)database.exec(`
  BEGIN;
  DROP INDEX idx_eventkit_links_recovery;
  ALTER TABLE eventkit_links RENAME TO eventkit_links_v53;
  CREATE TABLE eventkit_links (
    id INTEGER PRIMARY KEY AUTOINCREMENT,user_id TEXT NOT NULL DEFAULT 'local',installation_id TEXT NOT NULL,entity_type TEXT NOT NULL CHECK(entity_type IN ('task','reminder','calendar_event')),eo_id INTEGER NOT NULL,
    eventkit_entity_type TEXT NOT NULL CHECK(eventkit_entity_type IN ('reminder','event')),calendar_item_identifier TEXT NOT NULL,external_identifier TEXT,calendar_identifier TEXT NOT NULL,source_identifier TEXT NOT NULL,
    last_synced_hash TEXT NOT NULL,last_synced_snapshot TEXT NOT NULL CHECK(json_valid(last_synced_snapshot)),apple_last_modified_at TEXT,last_synced_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id,installation_id,entity_type,eo_id),UNIQUE(user_id,installation_id,eventkit_entity_type,calendar_item_identifier)
  );
  INSERT INTO eventkit_links SELECT * FROM eventkit_links_v53;
  DROP TABLE eventkit_links_v53;
  CREATE INDEX idx_eventkit_links_recovery ON eventkit_links(user_id,installation_id,eventkit_entity_type,external_identifier,calendar_identifier,source_identifier);
  INSERT INTO migrations(version) VALUES(54);
  COMMIT;
`);

const hasV55=database.prepare("SELECT 1 FROM migrations WHERE version=55").get();
if(!hasV55){
  database.exec("PRAGMA foreign_keys = OFF");
  try{database.exec(`
    BEGIN;
    CREATE TABLE reminders_v55 (
      id INTEGER PRIMARY KEY AUTOINCREMENT,title TEXT NOT NULL,target_type TEXT NOT NULL CHECK(target_type IN ('cat','cat_household','cat_food','tracker','health','subscription','task')),target_id INTEGER,source_type TEXT,source_id INTEGER,
      schedule_type TEXT NOT NULL CHECK(schedule_type IN ('one_time','interval','course')),starts_at TEXT NOT NULL,next_due_at TEXT,due_has_explicit_time INTEGER NOT NULL DEFAULT 1 CHECK(due_has_explicit_time IN (0,1)),interval_value INTEGER,interval_unit TEXT,times_of_day TEXT NOT NULL DEFAULT '[]',ends_at TEXT,timezone TEXT NOT NULL DEFAULT 'Asia/Shanghai',note TEXT NOT NULL DEFAULT '',lead_time_minutes INTEGER NOT NULL DEFAULT 0 CHECK(lead_time_minutes BETWEEN 0 AND 525600),repeat_while_overdue INTEGER NOT NULL DEFAULT 0 CHECK(repeat_while_overdue IN (0,1)),status TEXT NOT NULL DEFAULT 'scheduled' CHECK(status IN ('scheduled','sent','cancelled','failed','completed')),is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0,1)),last_completed_at TEXT,snoozed_until TEXT,last_notified_at TEXT,sent_at TEXT,cancelled_at TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,overdue_after TEXT
    );
    INSERT INTO reminders_v55(id,title,target_type,target_id,source_type,source_id,schedule_type,starts_at,next_due_at,due_has_explicit_time,interval_value,interval_unit,times_of_day,ends_at,timezone,note,lead_time_minutes,repeat_while_overdue,status,is_active,last_completed_at,snoozed_until,last_notified_at,sent_at,cancelled_at,created_at,updated_at,overdue_after)
      SELECT id,title,target_type,target_id,source_type,source_id,schedule_type,starts_at,next_due_at,due_has_explicit_time,interval_value,interval_unit,times_of_day,ends_at,timezone,note,lead_time_minutes,repeat_while_overdue,status,is_active,last_completed_at,snoozed_until,last_notified_at,sent_at,cancelled_at,created_at,updated_at,overdue_after FROM reminders;
    DROP TABLE reminders;
    ALTER TABLE reminders_v55 RENAME TO reminders;
    CREATE INDEX idx_reminders_due ON reminders(is_active,next_due_at);
    CREATE INDEX idx_reminders_status_due ON reminders(status,is_active,next_due_at);
    CREATE UNIQUE INDEX idx_reminders_period_medication_projection ON reminders(source_type,source_id) WHERE source_type='period_medication';
    CREATE UNIQUE INDEX idx_reminders_subscription_projection ON reminders(source_type,source_id) WHERE source_type='subscription_renewal';
    CREATE UNIQUE INDEX idx_reminders_task_projection ON reminders(source_type,source_id) WHERE source_type='task_due';
    CREATE UNIQUE INDEX idx_task_reminder_projection ON reminders(source_type,source_id) WHERE source_type='task_reminder';
    CREATE TABLE cat_food_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,user_id TEXT NOT NULL DEFAULT 'local',name TEXT NOT NULL,brand TEXT NOT NULL DEFAULT '',category TEXT NOT NULL DEFAULT 'other' CHECK(category IN ('dry','wet','treat','supplement','other')),flavor TEXT NOT NULL DEFAULT '',notes TEXT NOT NULL DEFAULT '',
      low_stock_threshold_packages INTEGER NOT NULL DEFAULT 1 CHECK(low_stock_threshold_packages>=0),restock_interval_days INTEGER CHECK(restock_interval_days IS NULL OR restock_interval_days>0),restock_lead_days INTEGER NOT NULL DEFAULT 7 CHECK(restock_lead_days BETWEEN 0 AND 365),restock_reminder_time TEXT,restock_reminder_id INTEGER UNIQUE REFERENCES reminders(id) ON DELETE SET NULL,archived_at TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(user_id,name,brand,flavor)
    );
    CREATE TABLE cat_food_purchases (
      id INTEGER PRIMARY KEY AUTOINCREMENT,user_id TEXT NOT NULL DEFAULT 'local',item_id INTEGER NOT NULL REFERENCES cat_food_items(id) ON DELETE CASCADE,purchased_on TEXT NOT NULL,merchant TEXT NOT NULL DEFAULT '',package_count INTEGER NOT NULL CHECK(package_count>0),remaining_package_count INTEGER NOT NULL CHECK(remaining_package_count>=0 AND remaining_package_count<=package_count),amount_per_package REAL NOT NULL CHECK(amount_per_package>0),amount_unit TEXT NOT NULL CHECK(amount_unit IN ('g','ml','piece')),paid_amount_minor INTEGER NOT NULL CHECK(paid_amount_minor>=0),currency TEXT NOT NULL DEFAULT 'CNY' CHECK(currency='CNY'),notes TEXT NOT NULL DEFAULT '',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX idx_cat_food_items_active ON cat_food_items(user_id,archived_at,updated_at DESC);
    CREATE INDEX idx_cat_food_purchases_item_date ON cat_food_purchases(user_id,item_id,purchased_on DESC,id DESC);
    INSERT INTO migrations(version) VALUES(55);
    COMMIT;
  `);}catch(error){try{database.exec("ROLLBACK");}catch{}throw error;}finally{database.exec("PRAGMA foreign_keys = ON");}
}

const hasV56=database.prepare("SELECT 1 FROM migrations WHERE version=56").get();
if(!hasV56)database.exec(`BEGIN; ALTER TABLE reminders ADD COLUMN delivery_channel TEXT NOT NULL DEFAULT 'pwa' CHECK(delivery_channel IN ('pwa','apple_reminders')); INSERT INTO migrations(version) VALUES(56); COMMIT;`);

const hasV57=database.prepare("SELECT 1 FROM migrations WHERE version=57").get();
if(!hasV57)database.exec(`BEGIN;
CREATE TABLE daily_journal_entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,user_id TEXT NOT NULL DEFAULT 'local',date TEXT NOT NULL,content TEXT NOT NULL,mood_score INTEGER CHECK(mood_score BETWEEN -2 AND 2),created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_daily_journal_entries_date ON daily_journal_entries(user_id,date DESC,id DESC);
INSERT INTO migrations(version) VALUES(57);
COMMIT;`);

const hasV58 = database.prepare("SELECT 1 FROM migrations WHERE version=58").get();
if (!hasV58) database.exec(`BEGIN;
ALTER TABLE daily_journal_entries ADD COLUMN energy_level INTEGER CHECK(energy_level BETWEEN 1 AND 3);
INSERT INTO migrations(version) VALUES(58);
COMMIT;`);

const hasV59 = database.prepare("SELECT 1 FROM migrations WHERE version=59").get();
if (!hasV59) database.exec(`BEGIN;
ALTER TABLE food_places ADD COLUMN city TEXT NOT NULL DEFAULT '' CHECK(length(city) <= 100);
ALTER TABLE food_places ADD COLUMN location TEXT NOT NULL DEFAULT '' CHECK(length(location) <= 200);
DROP INDEX idx_food_places_identity;
CREATE UNIQUE INDEX idx_food_places_identity ON food_places(user_id,name COLLATE NOCASE,branch COLLATE NOCASE,city COLLATE NOCASE,location COLLATE NOCASE);
INSERT INTO migrations(version) VALUES(59);
COMMIT;`);

const hasV60 = database.prepare("SELECT 1 FROM migrations WHERE version=60").get();
if (!hasV60) database.exec(`BEGIN;
ALTER TABLE food_logs ADD COLUMN food_dish_ids TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(food_dish_ids) AND json_type(food_dish_ids)='array');
UPDATE food_logs SET food_dish_ids=json_array(food_dish_id) WHERE food_dish_id IS NOT NULL;
CREATE TRIGGER food_logs_dishes_insert AFTER INSERT ON food_logs WHEN NEW.food_dish_ids='[]' AND NEW.food_dish_id IS NOT NULL BEGIN
 UPDATE food_logs SET food_dish_ids=json_array(NEW.food_dish_id) WHERE id=NEW.id;
END;
CREATE TRIGGER food_logs_dishes_legacy AFTER UPDATE OF food_dish_id ON food_logs WHEN NEW.food_dish_ids=OLD.food_dish_ids AND NEW.food_dish_id IS NOT OLD.food_dish_id AND NEW.food_dish_id IS NOT json_extract(NEW.food_dish_ids,'$[0]') BEGIN
 UPDATE food_logs SET food_dish_ids=CASE WHEN NEW.food_dish_id IS NULL THEN '[]' ELSE json_array(NEW.food_dish_id) END WHERE id=NEW.id;
END;
CREATE TRIGGER food_logs_dishes_primary AFTER UPDATE OF food_dish_ids ON food_logs WHEN NEW.food_dish_id IS NOT json_extract(NEW.food_dish_ids,'$[0]') BEGIN
 UPDATE food_logs SET food_dish_id=json_extract(NEW.food_dish_ids,'$[0]') WHERE id=NEW.id;
END;
CREATE TRIGGER food_dishes_remove_links BEFORE DELETE ON food_dishes BEGIN
 UPDATE food_logs SET food_dish_ids=(SELECT json_group_array(value) FROM json_each(food_dish_ids) WHERE value<>OLD.id)
 WHERE EXISTS(SELECT 1 FROM json_each(food_dish_ids) WHERE value=OLD.id);
END;
CREATE TRIGGER food_dishes_keep_place BEFORE UPDATE OF food_place_id ON food_dishes
 WHEN EXISTS(SELECT 1 FROM food_logs fl,json_each(fl.food_dish_ids) j WHERE j.value=OLD.id AND fl.food_place_id<>NEW.food_place_id) BEGIN
 SELECT RAISE(ABORT,'A referenced dish cannot move to another place');
END;
INSERT INTO migrations(version) VALUES(60);
COMMIT;`);

const hasV61 = database.prepare("SELECT 1 FROM migrations WHERE version=61").get();
if (!hasV61) database.exec(`BEGIN;
ALTER TABLE ui_preferences ADD COLUMN calendar_interpretation TEXT NOT NULL DEFAULT '${JSON.stringify(defaultCalendarInterpretation())}' CHECK(json_valid(calendar_interpretation) AND json_type(calendar_interpretation)='object');
INSERT INTO migrations(version) VALUES(61);
COMMIT;`);

const hasV62 = database.prepare("SELECT 1 FROM migrations WHERE version=62").get();
if (!hasV62) database.exec(`BEGIN;
ALTER TABLE food_logs ADD COLUMN occurred_has_explicit_time INTEGER NOT NULL DEFAULT 1 CHECK(occurred_has_explicit_time IN (0,1));
INSERT INTO migrations(version) VALUES(62);
COMMIT;`);

const hasV63 = database.prepare("SELECT 1 FROM migrations WHERE version=63").get();
if (!hasV63) database.exec(`BEGIN;
ALTER TABLE drink_logs ADD COLUMN food_place_id INTEGER REFERENCES food_places(id) ON DELETE RESTRICT;
CREATE INDEX idx_drink_logs_place_occurred ON drink_logs(food_place_id,occurred_at DESC);
INSERT INTO migrations(version) VALUES(63);
COMMIT;`);

const hasV66 = database.prepare("SELECT 1 FROM migrations WHERE version=66").get();
if (!hasV66) database.exec(`BEGIN;
ALTER TABLE food_places ADD COLUMN service_type TEXT NOT NULL DEFAULT 'food' CHECK(service_type IN ('food','drink','both'));
ALTER TABLE food_dishes ADD COLUMN kind TEXT NOT NULL DEFAULT 'food' CHECK(kind IN ('food','drink'));
DROP INDEX idx_food_dishes_identity;
CREATE UNIQUE INDEX idx_food_dishes_identity ON food_dishes(user_id,food_place_id,kind,lower(name));
ALTER TABLE drink_logs ADD COLUMN drink_menu_id INTEGER REFERENCES food_dishes(id) ON DELETE RESTRICT;
CREATE INDEX idx_drink_logs_menu ON drink_logs(drink_menu_id);
UPDATE food_places SET service_type=CASE WHEN EXISTS(SELECT 1 FROM food_logs WHERE food_place_id=food_places.id) OR EXISTS(SELECT 1 FROM food_dishes WHERE food_place_id=food_places.id) THEN 'both' ELSE 'drink' END WHERE EXISTS(SELECT 1 FROM drink_logs WHERE food_place_id=food_places.id);
INSERT INTO migrations(version) VALUES(66);COMMIT;`);

const hasV79 = database.prepare("SELECT 1 FROM migrations WHERE version=79").get();
if (!hasV79) database.exec(`BEGIN;
ALTER TABLE ui_preferences ADD COLUMN life_day_start TEXT NOT NULL DEFAULT '06:00' CHECK(life_day_start GLOB '[0-2][0-9]:[0-5][0-9]' AND life_day_start<'24:00');
INSERT INTO migrations(version) VALUES(79);
COMMIT;`);

export function getLifeDayStart() {
  return (database.prepare("SELECT life_day_start FROM ui_preferences WHERE id=1").get() as { life_day_start: string }).life_day_start;
}
export function updateLifeDayStart(time: string) {
  database.prepare("UPDATE ui_preferences SET life_day_start=?,updated_at=CURRENT_TIMESTAMP WHERE id=1").run(time);
}

export function getCalendarInterpretation(): CalendarInterpretation {
  const row = database.prepare("SELECT calendar_interpretation FROM ui_preferences WHERE id=1").get() as { calendar_interpretation: string };
  return parseCalendarInterpretation(JSON.parse(row.calendar_interpretation));
}
export function updateCalendarInterpretation(input: CalendarInterpretation) {
  const next = { ...parseCalendarInterpretation(input), revision: input.revision + 1 };
  const result = database.prepare("UPDATE ui_preferences SET calendar_interpretation=?,updated_at=CURRENT_TIMESTAMP WHERE id=1 AND json_extract(calendar_interpretation,'$.revision')=?").run(JSON.stringify(next), input.revision);
  if (!result.changes) throw new ConflictError("解读规则已在其他页面更新，请刷新后重试");
  return next;
}

const hasV64 = database.prepare("SELECT 1 FROM migrations WHERE version=64").get();
if (!hasV64) database.exec(`
  BEGIN;
  ALTER TABLE daily_journal_entries ADD COLUMN has_full_diary INTEGER NOT NULL DEFAULT 0 CHECK(has_full_diary IN (0,1));
  INSERT INTO migrations(version) VALUES(64);
  COMMIT;
`);

const hasV65 = database.prepare("SELECT 1 FROM migrations WHERE version=65").get();
if (!hasV65) database.exec(`
  BEGIN;
  ALTER TABLE daily_journal_entries ADD COLUMN emotion TEXT CHECK(emotion IN ('happy','excited','relaxed','grateful','neutral','low','sad','irritated','angry','anxious','lonely','surprised'));
  INSERT INTO migrations(version) VALUES(65);
  COMMIT;
`);

const hasV67 = database.prepare("SELECT 1 FROM migrations WHERE version=67").get();
if (!hasV67) database.exec(`BEGIN;
  ALTER TABLE food_places ADD COLUMN kind TEXT NOT NULL DEFAULT 'restaurant' CHECK(kind IN ('restaurant','drink','retail','homemade','other'));
  ALTER TABLE food_places ADD COLUMN scope TEXT NOT NULL DEFAULT 'branch' CHECK(scope IN ('brand','branch','virtual'));
  ALTER TABLE food_places ADD COLUMN address TEXT NOT NULL DEFAULT '';
  UPDATE food_places SET kind=CASE WHEN service_type='drink' THEN 'drink' ELSE 'restaurant' END,
    scope=CASE WHEN service_type='drink' AND branch='' AND city='' AND location='' THEN 'brand' ELSE 'branch' END;
  DROP INDEX idx_food_places_identity;
  CREATE UNIQUE INDEX idx_food_places_identity ON food_places(user_id,kind,scope,name COLLATE NOCASE,branch COLLATE NOCASE,city COLLATE NOCASE,location COLLATE NOCASE,address COLLATE NOCASE);
  ALTER TABLE food_logs ADD COLUMN food_library_id INTEGER REFERENCES food_library(id) ON DELETE RESTRICT;
  CREATE INDEX idx_food_logs_library ON food_logs(food_library_id);
  INSERT INTO migrations(version) VALUES(67); COMMIT;`);

const hasV68 = database.prepare("SELECT 1 FROM migrations WHERE version=68").get();
if (!hasV68) database.exec(`BEGIN;
  ALTER TABLE food_logs ADD COLUMN food_library_items TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(food_library_items) AND json_type(food_library_items)='array');
  ALTER TABLE food_logs ADD COLUMN food_kcal_mode TEXT NOT NULL DEFAULT 'manual' CHECK(food_kcal_mode IN ('auto','manual'));
  INSERT INTO migrations(version) VALUES(68); COMMIT;`);

const hasV69 = database.prepare("SELECT 1 FROM migrations WHERE version=69").get();
if (!hasV69) database.exec(`BEGIN;
  CREATE TABLE tracker_fields_v69 (
    id INTEGER PRIMARY KEY AUTOINCREMENT, tracker_id INTEGER NOT NULL REFERENCES trackers(id) ON DELETE CASCADE, name TEXT NOT NULL,
    type TEXT NOT NULL CHECK(type IN ('number','single_select','multi_select','text','boolean','rating','time_range')),
    required INTEGER NOT NULL DEFAULT 0 CHECK(required IN (0,1)), default_value TEXT, options_json TEXT NOT NULL DEFAULT '[]',
    show_after_quick_capture INTEGER NOT NULL DEFAULT 0 CHECK(show_after_quick_capture IN (0,1)), include_in_stats INTEGER NOT NULL DEFAULT 0 CHECK(include_in_stats IN (0,1)),
    sort_order INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    field_key TEXT, unit TEXT NOT NULL DEFAULT '', precision INTEGER NOT NULL DEFAULT 0, config_json TEXT NOT NULL DEFAULT '{}', archived_at TEXT
  );
  INSERT INTO tracker_fields_v69 SELECT * FROM tracker_fields;
    INSERT INTO sqlite_sequence(name,seq) SELECT 'tracker_fields_v69',seq FROM sqlite_sequence WHERE name='tracker_fields' AND NOT EXISTS(SELECT 1 FROM sqlite_sequence WHERE name='tracker_fields_v69');
    UPDATE sqlite_sequence SET seq=max(seq,coalesce((SELECT seq FROM sqlite_sequence WHERE name='tracker_fields'),0)) WHERE name='tracker_fields_v69';
  DROP TABLE tracker_fields;
  ALTER TABLE tracker_fields_v69 RENAME TO tracker_fields;
  CREATE INDEX idx_tracker_fields_tracker ON tracker_fields(tracker_id,sort_order,id);
  CREATE UNIQUE INDEX idx_tracker_fields_key ON tracker_fields(tracker_id,field_key);
  INSERT INTO migrations(version) VALUES(69); COMMIT;`);

const hasV70 = database.prepare("SELECT 1 FROM migrations WHERE version=70").get();
if (!hasV70) database.exec("BEGIN; ALTER TABLE trackers ADD COLUMN archived_at TEXT; INSERT INTO migrations(version) VALUES(70); COMMIT;");

const hasV71 = database.prepare("SELECT 1 FROM migrations WHERE version=71").get();
if (!hasV71) database.exec("BEGIN; ALTER TABLE food_logs ADD COLUMN calendar_time_enabled INTEGER NOT NULL DEFAULT 1 CHECK(calendar_time_enabled IN (0,1)); INSERT INTO migrations(version) VALUES(71); COMMIT;");

const hasV72 = database.prepare("SELECT 1 FROM migrations WHERE version=72").get();
if (!hasV72) database.exec("BEGIN; ALTER TABLE lucius_state DROP COLUMN current_note; INSERT INTO migrations(version) VALUES(72); COMMIT;");

const hasV73 = database.prepare("SELECT 1 FROM migrations WHERE version=73").get();
if (!hasV73) database.exec(`BEGIN;
  ALTER TABLE food_dishes ADD COLUMN drink_type TEXT CHECK(drink_type IN ('coffee','milk_tea','tea','soda','juice','alcohol','other'));
  ALTER TABLE food_library ADD COLUMN drink_type TEXT CHECK(drink_type IN ('coffee','milk_tea','tea','soda','juice','alcohol','other'));
  UPDATE food_dishes SET drink_type=(SELECT MIN(drink_type) FROM drink_logs WHERE drink_menu_id=food_dishes.id AND drink_type NOT IN ('other','water') HAVING COUNT(DISTINCT drink_type)=1) WHERE kind='drink';
  UPDATE food_library SET drink_type=(SELECT MIN(drink_type) FROM drink_logs WHERE food_library_id=food_library.id AND drink_type NOT IN ('other','water') HAVING COUNT(DISTINCT drink_type)=1) WHERE category='drink';
  INSERT INTO migrations(version) VALUES(73); COMMIT;`);

const hasV74 = database.prepare("SELECT 1 FROM migrations WHERE version=74").get();
if (!hasV74) database.exec(`BEGIN;
  ALTER TABLE food_library ADD COLUMN food_place_id INTEGER REFERENCES food_places(id) ON DELETE RESTRICT;
  ALTER TABLE food_dishes ADD COLUMN food_library_id INTEGER REFERENCES food_library(id) ON DELETE RESTRICT;
  CREATE INDEX idx_food_library_owner_place ON food_library(food_place_id);
  CREATE INDEX idx_food_dishes_library ON food_dishes(food_library_id);
  CREATE TRIGGER food_dishes_catalog_owner_insert BEFORE INSERT ON food_dishes WHEN EXISTS(SELECT 1 FROM food_library WHERE id=NEW.food_library_id AND food_place_id IS NOT NULL AND food_place_id<>NEW.food_place_id) BEGIN SELECT RAISE(ABORT,'物品只能归属一个店铺'); END;
  CREATE TRIGGER food_dishes_catalog_owner_update BEFORE UPDATE OF food_place_id,food_library_id ON food_dishes WHEN EXISTS(SELECT 1 FROM food_library WHERE id=NEW.food_library_id AND food_place_id IS NOT NULL AND food_place_id<>NEW.food_place_id) BEGIN SELECT RAISE(ABORT,'物品只能归属一个店铺'); END;
  CREATE TRIGGER food_library_catalog_owner BEFORE UPDATE OF food_place_id ON food_library WHEN NEW.food_place_id IS NOT NULL AND EXISTS(SELECT 1 FROM food_dishes WHERE food_library_id=NEW.id AND food_place_id<>NEW.food_place_id) BEGIN SELECT RAISE(ABORT,'请先解除其他店铺的菜单营养关联'); END;
  INSERT INTO migrations(version) VALUES(74); COMMIT;`);

const hasV75 = database.prepare("SELECT 1 FROM migrations WHERE version=75").get();
if (!hasV75) database.exec(`BEGIN;
 ALTER TABLE food_logs ADD COLUMN consumed_weight_g REAL CHECK(consumed_weight_g>=0 AND consumed_weight_g<=1000000 AND abs(consumed_weight_g*100-round(consumed_weight_g*100))<0.000001);
 ALTER TABLE drink_logs ADD COLUMN consumed_volume_ml REAL CHECK(consumed_volume_ml>=0 AND consumed_volume_ml<=10000 AND abs(consumed_volume_ml*100-round(consumed_volume_ml*100))<0.000001);
 ALTER TABLE drink_logs ADD COLUMN nutrition_reference TEXT CHECK(nutrition_reference IS NULL OR json_valid(nutrition_reference));
 INSERT INTO migrations(version) VALUES(75); COMMIT;`);

function taskFromRow(row: TaskRow): Task {
  return {
    id: row.id,
    title: row.title,
    notes: row.notes,
    completed: Boolean(row.completed),
    completedAt: row.completed_at,
    completedOn: row.completed_on ?? (row.completed_at ? dateInEvaOrbit(new Date(row.completed_at)) : null),
    dueDate: row.due_date,
    dueTime: row.due_time ? row.due_time.slice(0, 5) : null,
    reminderId: row.reminder_id,
    reminders: [],
    priority: row.priority,
    tags: JSON.parse(row.tags) as string[],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const hasV76 = database.prepare("SELECT 1 FROM migrations WHERE version=76").get();
if (!hasV76) {
  database.exec("BEGIN; ALTER TABLE subscriptions ADD COLUMN icon_path TEXT NOT NULL DEFAULT ''; INSERT INTO migrations(version) VALUES(76); COMMIT;");
}

const hasV77=database.prepare("SELECT 1 FROM migrations WHERE version=77").get();
if(!hasV77)database.exec("BEGIN; CREATE TABLE bark_notification_settings(user_id TEXT PRIMARY KEY DEFAULT 'local',enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN(0,1)),ciphertext TEXT NOT NULL,iv TEXT NOT NULL,auth_tag TEXT NOT NULL); INSERT INTO migrations(version) VALUES(77); COMMIT;");
const hasV78=database.prepare("SELECT 1 FROM migrations WHERE version=78").get();
if(!hasV78)database.exec("BEGIN; ALTER TABLE bark_notification_settings ADD COLUMN open_in_host INTEGER NOT NULL DEFAULT 0 CHECK(open_in_host IN(0,1)); INSERT INTO migrations(version) VALUES(78); COMMIT;");
const hasV80 = database.prepare("SELECT 1 FROM migrations WHERE version=80").get();
if (!hasV80) {
  database.exec("BEGIN");
  try {
    for (const row of database.prepare("SELECT id, description, portion, notes FROM food_logs").all() as Record<string, unknown>[]) {
      database.prepare("UPDATE food_logs SET description=? WHERE id=?").run(migrateFoodDrinkRecord("food_logs", row).description as string, row.id as number);
    }
    for (const row of database.prepare("SELECT id, notes, brand, volume_ml, caffeine_mg FROM drink_logs").all() as Record<string, unknown>[]) {
      database.prepare("UPDATE drink_logs SET notes=? WHERE id=?").run(migrateFoodDrinkRecord("drink_logs", row).notes as string, row.id as number);
    }
    database.exec("ALTER TABLE food_logs DROP COLUMN portion; ALTER TABLE food_logs DROP COLUMN notes; ALTER TABLE food_logs DROP COLUMN calendar_time_enabled; ALTER TABLE drink_logs DROP COLUMN brand; ALTER TABLE drink_logs DROP COLUMN volume_ml; ALTER TABLE drink_logs DROP COLUMN caffeine_mg; INSERT INTO migrations(version) VALUES(80); COMMIT;");
  } catch (error) { database.exec("ROLLBACK"); throw error; }
}

const hasV81 = database.prepare("SELECT 1 FROM migrations WHERE version=81").get();
if (!hasV81) database.exec(`BEGIN;
  CREATE TABLE training_plans (
    user_id TEXT PRIMARY KEY DEFAULT 'local',name TEXT NOT NULL,days TEXT NOT NULL CHECK(json_valid(days) AND json_type(days)='array'),
    current_day_id TEXT,version INTEGER NOT NULL CHECK(version>0),updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK((json_array_length(days)=0 AND current_day_id IS NULL) OR (json_array_length(days)>0 AND current_day_id IS NOT NULL))
  );
  CREATE TRIGGER training_plan_valid_day_insert BEFORE INSERT ON training_plans
    WHEN NEW.current_day_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM json_each(NEW.days) WHERE json_extract(value,'$.id')=NEW.current_day_id)
    BEGIN SELECT RAISE(ABORT,'Invalid training day'); END;
  CREATE TRIGGER training_plan_valid_day_update BEFORE UPDATE ON training_plans
    WHEN NEW.current_day_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM json_each(NEW.days) WHERE json_extract(value,'$.id')=NEW.current_day_id)
    BEGIN SELECT RAISE(ABORT,'Invalid training day'); END;
  ALTER TABLE training_logs ADD COLUMN plan_completion_key TEXT;
  CREATE UNIQUE INDEX idx_training_logs_completion ON training_logs(user_id,plan_completion_key) WHERE plan_completion_key IS NOT NULL;
  INSERT INTO migrations(version) VALUES(81); COMMIT;
`);

const hasV82=database.prepare("SELECT 1 FROM migrations WHERE version=82").get();
if(!hasV82)database.exec(`BEGIN;
  ALTER TABLE food_logs ADD COLUMN food_place_ids TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(food_place_ids) AND json_type(food_place_ids)='array');
  UPDATE food_logs SET food_place_ids=json_array(food_place_id) WHERE food_place_id IS NOT NULL;
  CREATE TRIGGER food_meal_sources_insert AFTER INSERT ON food_logs BEGIN
    UPDATE food_logs SET food_place_ids=(SELECT json_group_array(source_id) FROM (
      SELECT NEW.food_place_id AS source_id WHERE NEW.food_place_id IS NOT NULL
      UNION SELECT food_place_id FROM food_dishes WHERE id IN(SELECT value FROM json_each(NEW.food_dish_ids))
      UNION SELECT json_extract(value,'$.item.foodPlaceId') FROM json_each(NEW.food_library_items) WHERE json_extract(value,'$.item.foodPlaceId') IS NOT NULL
    )) WHERE id=NEW.id;
  END;
  CREATE TRIGGER food_meal_sources_update AFTER UPDATE OF food_place_id,food_dish_ids,food_library_items ON food_logs BEGIN
    UPDATE food_logs SET food_place_ids=(SELECT json_group_array(source_id) FROM (
      SELECT NEW.food_place_id AS source_id WHERE NEW.food_place_id IS NOT NULL
      UNION SELECT food_place_id FROM food_dishes WHERE id IN(SELECT value FROM json_each(NEW.food_dish_ids))
      UNION SELECT json_extract(value,'$.item.foodPlaceId') FROM json_each(NEW.food_library_items) WHERE json_extract(value,'$.item.foodPlaceId') IS NOT NULL
    )) WHERE id=NEW.id;
  END;
  DROP TRIGGER food_dishes_keep_place;
  CREATE TRIGGER food_dishes_keep_place BEFORE UPDATE OF food_place_id ON food_dishes
    WHEN NEW.food_place_id IS NOT OLD.food_place_id AND EXISTS(SELECT 1 FROM food_logs f,json_each(f.food_dish_ids) j WHERE j.value=OLD.id)
    BEGIN SELECT RAISE(ABORT,'A referenced dish cannot move to another place'); END;
  INSERT INTO migrations(version) VALUES(82); COMMIT;
`);

const hasV83=database.prepare("SELECT 1 FROM migrations WHERE version=83").get();
if(!hasV83)database.exec(`BEGIN;
  CREATE TABLE software_library (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 80),
    category TEXT NOT NULL DEFAULT '' CHECK(length(category)<=24),
    platforms TEXT NOT NULL CHECK(json_valid(platforms) AND json_type(platforms)='array' AND json_array_length(platforms) BETWEEN 1 AND 5),
    license TEXT NOT NULL CHECK(license IN('perpetual','version')),
    version TEXT NOT NULL DEFAULT '' CHECK((license='perpetual' AND version='') OR (license='version' AND length(trim(version)) BETWEEN 1 AND 40)),
    acquisition TEXT NOT NULL CHECK(acquisition IN('paid','giveaway','gift')),
    acquired_on TEXT,
    website TEXT NOT NULL DEFAULT '' CHECK(length(website)<=2000),
    notes TEXT NOT NULL DEFAULT '' CHECK(length(notes)<=2000),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE INDEX idx_software_library_name ON software_library(name,id);
  INSERT INTO migrations(version) VALUES(83); COMMIT;
`);
const hasV84=database.prepare("SELECT 1 FROM migrations WHERE version=84").get();
if(!hasV84)database.exec("BEGIN; ALTER TABLE software_library ADD COLUMN icon_path TEXT NOT NULL DEFAULT ''; INSERT INTO migrations(version) VALUES(84); COMMIT;");
export function setSoftwareLibraryIcon(id:number,iconPath:string){database.prepare("UPDATE software_library SET icon_path=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").run(iconPath,id);return getSoftwareLibraryEntry(id);}
export function listSoftwareLibrary(){return database.prepare("SELECT * FROM software_library ORDER BY name COLLATE NOCASE,id").all().map(libraryEntryFromRow);}
export function getSoftwareLibraryEntry(id:number){const row=database.prepare("SELECT * FROM software_library WHERE id=?").get(id);return row?libraryEntryFromRow(row):null;}
export function createSoftwareLibraryEntry(input:LibraryInput){const result=database.prepare("INSERT INTO software_library(name,category,platforms,license,version,acquisition,acquired_on,website,notes,purchase_amount_minor,purchase_currency,alternate_name,ios_regions) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)").run(input.name,input.category,JSON.stringify(input.platforms),input.license,input.version,input.acquisition,input.acquiredOn,input.website,input.notes,input.purchaseAmountMinor??null,input.purchaseCurrency??null,input.alternateName??"",JSON.stringify(input.iosRegions??[]));return getSoftwareLibraryEntry(Number(result.lastInsertRowid))!;}
export function updateSoftwareLibraryEntry(id:number,input:LibraryInput){const result=database.prepare("UPDATE software_library SET name=?,category=?,platforms=?,license=?,version=?,acquisition=?,acquired_on=?,website=?,notes=?,purchase_amount_minor=?,purchase_currency=?,alternate_name=?,ios_regions=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").run(input.name,input.category,JSON.stringify(input.platforms),input.license,input.version,input.acquisition,input.acquiredOn,input.website,input.notes,input.purchaseAmountMinor??null,input.purchaseCurrency??null,input.alternateName??"",JSON.stringify(input.iosRegions??[]),id);return result.changes?getSoftwareLibraryEntry(id):null;}
export function deleteSoftwareLibraryEntry(id:number){return database.prepare("DELETE FROM software_library WHERE id=?").run(id).changes>0;}

const hasV85=database.prepare("SELECT 1 FROM migrations WHERE version=85").get();
if(!hasV85)database.exec(`BEGIN;
  CREATE TABLE insight_reports (
    id TEXT PRIMARY KEY, user_id TEXT NOT NULL DEFAULT 'local',
    period_type TEXT NOT NULL CHECK(period_type IN ('daily','monthly','quarterly','yearly')),
    period_start TEXT NOT NULL, period_end TEXT NOT NULL CHECK(period_end>period_start),
    time_zone TEXT NOT NULL DEFAULT 'Asia/Shanghai' CHECK(time_zone='Asia/Shanghai'),
    current_version INTEGER NOT NULL DEFAULT 0 CHECK(current_version>=0),
    status TEXT NOT NULL CHECK(status IN ('ready','no_findings')),
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL, UNIQUE(user_id,period_type,period_start)
  );
  CREATE TABLE insight_report_versions (
    id TEXT PRIMARY KEY, user_id TEXT NOT NULL DEFAULT 'local', report_id TEXT NOT NULL REFERENCES insight_reports(id),
    version INTEGER NOT NULL CHECK(version>0), request_key TEXT NOT NULL, request_hash TEXT NOT NULL,
    snapshot TEXT NOT NULL CHECK(json_valid(snapshot) AND json_type(snapshot)='object'), created_at TEXT NOT NULL,
    UNIQUE(user_id,request_key), UNIQUE(report_id,version)
  );
  CREATE TRIGGER insight_versions_immutable BEFORE UPDATE ON insight_report_versions BEGIN SELECT RAISE(ABORT,'Insight versions are immutable'); END;
  INSERT INTO migrations(version) VALUES(85); COMMIT;`);

export function listInsightReports(input:{periodType:InsightPeriodType;before?:string}) {
  return database.prepare("SELECT * FROM insight_reports WHERE user_id='local' AND deleted_at IS NULL AND period_type=? AND period_start<? ORDER BY period_start DESC LIMIT 50")
    .all(input.periodType,input.before??"9999-12-31").map(insightReportFromRow);
}
export function getInsightReport(id:string) {const row=database.prepare("SELECT * FROM insight_reports WHERE user_id='local' AND id=?").get(id);return row?insightReportFromRow(row):null;}
export function getInsightReportForDate(date:string) {const row=database.prepare("SELECT * FROM insight_reports WHERE user_id='local' AND period_type='daily' AND period_start=?").get(date);return row?insightReportFromRow(row):null;}
export function getInsightVersion(reportId:string,version:number) {const row=database.prepare("SELECT * FROM insight_report_versions WHERE user_id='local' AND report_id=? AND version=?").get(reportId,version);return row?insightVersionFromRow(row):null;}
export function listInsightVersions(reportId:string,before=2147483647) {
  return database.prepare("SELECT id,report_id,version,created_at,json_extract(snapshot,'$.method') AS method,json_extract(snapshot,'$.agent') AS agent,json_extract(snapshot,'$.revisionNote') AS revision_note FROM insight_report_versions WHERE user_id='local' AND report_id=? AND version<? ORDER BY version DESC LIMIT 50").all(reportId,before)
    .map(row=>({id:String(row.id),reportId:String(row.report_id),version:Number(row.version),createdAt:String(row.created_at),method:row.method as 'rule'|'ai',agent:String(row.agent),revisionNote:String(row.revision_note)}));
}
export function saveInsightReport(input:InsightReportWrite) {
  return insightTransaction(()=>saveInsightReportInTransaction(input));
}
export function deleteInsightReport(id:string,expectedVersion:number,expectedGeneration:number){
 insightTransaction(()=>{
  const report=getInsightReport(id);if(!report)throw new ConflictError("日报不存在或无权删除。");if(report.deletedAt)return;
  if(report.currentVersion!==expectedVersion)throw new ConflictError("日报已更新，请刷新后再删除。");
  const now=new Date().toISOString(),state=report.periodType==='daily'?getInsightRun(report.periodStart):null;
  if((state?.run.generation??0)!==expectedGeneration)throw new ConflictError("复盘状态已更新，请刷新后再删除。");
  if(state){database.prepare("UPDATE insight_run_attempts SET status='failed',finished_at=?,error='Report deleted by user' WHERE run_id=? AND status='running'").run(now,state.run.id);database.prepare("UPDATE insight_runs SET status='failed',lease_until=NULL,next_retry_at=NULL,last_error='Report deleted by user',updated_at=? WHERE id=?").run(now,state.run.id);}
  database.prepare("UPDATE insight_reports SET deleted_at=?,hidden_through_version=current_version,reading_version=NULL,reading_method=NULL,updated_at=? WHERE id=?").run(now,now,id);
 });
}
export function getInsightVersionForRequest(key:string){const row=database.prepare("SELECT * FROM insight_report_versions WHERE user_id='local' AND request_key=?").get(key);return row?insightVersionFromRow(row):null;}
function insightTransaction<T>(operation:()=>T):T {
  database.exec("BEGIN IMMEDIATE");
  try{const result=operation();database.exec("COMMIT");return result;}catch(error){database.exec("ROLLBACK");throw error;}
}
function saveInsightReportInTransaction(input:InsightReportWrite) {
    const replay=database.prepare("SELECT * FROM insight_report_versions WHERE user_id='local' AND request_key=?").get(input.requestKey);
    if(replay){
      const version=insightVersionFromRow(replay),report=getInsightReport(version.reportId)!;
      if(version.requestHash!==input.requestHash||report.periodStart!==input.date)throw new ConflictError("请求标识已用于其他内容，请重新发起分析。");
      return {report,version};
    }
    assertInsightMeals(input.date);
    if(input.snapshot.input.fingerprintVersion!==2)throw new ConflictError("请重新读取最新分析上下文。");
    let report=getInsightReportForDate(input.date);
    if((report?.currentVersion??0)!==input.expectedVersion)throw new ConflictError("报告已有新版本，请刷新后重试。");
    for(const finding of input.snapshot.findings)for(const ref of finding.revises){
      const previous=getInsightVersion(ref.reportId,ref.version);
      if(!previous?.snapshot.findings.some(item=>item.id===ref.findingId))throw new ConflictError("修订引用不存在或不属于当前账户。");
    }
    const now=new Date().toISOString();
    if(!report){
      const id=randomUUID();database.prepare("INSERT INTO insight_reports(id,period_type,period_start,period_end,status,created_at,updated_at) VALUES(?,'daily',?,?,'ready',?,?)").run(id,input.date,input.periodEnd,now,now);report=getInsightReport(id)!;
    }
    const id=randomUUID(),versionNumber=report.currentVersion+1;
    database.prepare("INSERT INTO insight_report_versions(id,report_id,version,request_key,request_hash,snapshot,created_at) VALUES(?,?,?,?,?,?,?)").run(id,report.id,versionNumber,input.requestKey,input.requestHash,JSON.stringify(input.snapshot),now);
    database.prepare("UPDATE insight_reports SET current_version=?,status=?,updated_at=? WHERE id=?").run(versionNumber,getInsightVersion(report.id,getInsightReport(report.id)!.readingVersion??versionNumber)!.snapshot.findings.length?'ready':'no_findings',now,report.id);
    const result={report:getInsightReport(report.id)!,version:getInsightVersion(report.id,versionNumber)!};
    return result;
}

const hasV86=database.prepare("SELECT 1 FROM migrations WHERE version=86").get();
if(!hasV86)database.exec(`BEGIN;
  CREATE TABLE insight_runs (
    id TEXT PRIMARY KEY,user_id TEXT NOT NULL DEFAULT 'local',date TEXT NOT NULL,
    status TEXT NOT NULL CHECK(status IN('running','succeeded','waiting_data','waiting_retry','failed')),
    attempt_count INTEGER NOT NULL CHECK(attempt_count BETWEEN 0 AND 3),current_attempt_id TEXT NOT NULL,
    lease_until TEXT,next_retry_at TEXT,report_id TEXT,report_version INTEGER,last_error TEXT,created_at TEXT NOT NULL,updated_at TEXT NOT NULL,
    UNIQUE(user_id,date),FOREIGN KEY(report_id,report_version) REFERENCES insight_report_versions(report_id,version)
  );
  CREATE TABLE insight_run_attempts (
    id TEXT PRIMARY KEY,user_id TEXT NOT NULL DEFAULT 'local',run_id TEXT NOT NULL REFERENCES insight_runs(id),
    attempt_number INTEGER NOT NULL CHECK(attempt_number BETWEEN 1 AND 3),request_key TEXT NOT NULL,
    status TEXT NOT NULL CHECK(status IN('running','succeeded','failed','expired','waiting_data')),
    base_snapshot TEXT NOT NULL CHECK(json_valid(base_snapshot)),expected_version INTEGER NOT NULL,lease_until TEXT NOT NULL,
    started_at TEXT NOT NULL,finished_at TEXT,error TEXT,output_hash TEXT,UNIQUE(user_id,request_key),UNIQUE(run_id,attempt_number)
  );
  CREATE TRIGGER insight_attempts_guard BEFORE UPDATE ON insight_run_attempts WHEN OLD.status<>'running' OR NEW.id<>OLD.id OR NEW.user_id<>OLD.user_id OR NEW.run_id<>OLD.run_id OR NEW.request_key<>OLD.request_key OR NEW.attempt_number<>OLD.attempt_number OR NEW.base_snapshot<>OLD.base_snapshot OR NEW.expected_version<>OLD.expected_version BEGIN SELECT RAISE(ABORT,'Insight attempt input or completed history is immutable'); END;
  INSERT INTO migrations(version) VALUES(86);COMMIT;`);
const hasV87=database.prepare("SELECT 1 FROM migrations WHERE version=87").get();
if(!hasV87)database.exec(`BEGIN;
  ALTER TABLE subscriptions ADD COLUMN mode TEXT NOT NULL DEFAULT 'recurring' CHECK(mode IN('recurring','manual'));
  ALTER TABLE subscriptions ADD COLUMN expires_on TEXT;
  CREATE TABLE subscription_payments_v87 (
    id INTEGER PRIMARY KEY AUTOINCREMENT,user_id TEXT NOT NULL DEFAULT 'local',subscription_id INTEGER NOT NULL,
    scheduled_for TEXT NOT NULL,paid_on TEXT NOT NULL,amount_minor INTEGER NOT NULL CHECK(amount_minor>=0),
    currency TEXT NOT NULL CHECK(length(currency)=3),note TEXT NOT NULL DEFAULT '' CHECK(length(note)<=5000),created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    purchase_key TEXT,valid_until TEXT,purchased_value INTEGER,purchased_unit TEXT,bonus_value INTEGER,bonus_unit TEXT,
    FOREIGN KEY(subscription_id,user_id) REFERENCES subscriptions(id,user_id) ON DELETE CASCADE,
    CHECK((purchase_key IS NULL AND valid_until IS NULL AND purchased_value IS NULL AND purchased_unit IS NULL AND bonus_value IS NULL AND bonus_unit IS NULL) OR (purchase_key IS NOT NULL AND length(purchase_key) BETWEEN 8 AND 100 AND valid_until IS NOT NULL AND valid_until>=paid_on)),
    CHECK((purchased_value IS NULL AND purchased_unit IS NULL) OR (purchased_value IS NOT NULL AND purchased_unit IS NOT NULL AND purchased_value BETWEEN 1 AND 36500 AND purchased_unit IN('day','week','month','year'))),
    CHECK((bonus_value IS NULL AND bonus_unit IS NULL) OR (bonus_value IS NOT NULL AND bonus_unit IS NOT NULL AND bonus_value BETWEEN 1 AND 36500 AND bonus_unit IN('day','week','month','year')))
  );
  INSERT INTO subscription_payments_v87(id,user_id,subscription_id,scheduled_for,paid_on,amount_minor,currency,note,created_at) SELECT id,user_id,subscription_id,scheduled_for,paid_on,amount_minor,currency,note,created_at FROM subscription_payments;
  DROP TABLE subscription_payments;ALTER TABLE subscription_payments_v87 RENAME TO subscription_payments;
  CREATE UNIQUE INDEX idx_subscription_cycle_unique ON subscription_payments(user_id,subscription_id,scheduled_for) WHERE purchase_key IS NULL;
  CREATE UNIQUE INDEX idx_subscription_purchase_unique ON subscription_payments(user_id,subscription_id,purchase_key) WHERE purchase_key IS NOT NULL;
  CREATE INDEX idx_subscription_payments_subscription ON subscription_payments(subscription_id,paid_on DESC,id DESC);
  CREATE TRIGGER subscription_manual_insert BEFORE INSERT ON subscriptions WHEN NEW.mode='manual' AND (NEW.auto_renew<>0 OR NEW.expires_on IS NULL OR NEW.next_renewal_on<>NEW.expires_on) BEGIN SELECT RAISE(ABORT,'Invalid manual membership'); END;
  CREATE TRIGGER subscription_manual_update BEFORE UPDATE ON subscriptions WHEN NEW.mode='manual' AND (NEW.auto_renew<>0 OR NEW.expires_on IS NULL OR NEW.next_renewal_on<>NEW.expires_on) BEGIN SELECT RAISE(ABORT,'Invalid manual membership'); END;
  INSERT INTO migrations(version) VALUES(87);COMMIT;`);

export function getInsightRun(date:string):InsightRunClaim|null {
  const row=database.prepare("SELECT * FROM insight_runs WHERE user_id='local' AND date=?").get(date);if(!row)return null;
  const run=insightRunFromRow(row),attempt=database.prepare("SELECT * FROM insight_run_attempts WHERE user_id='local' AND id=?").get(run.currentAttemptId);
  return{run,attempt:attempt?insightAttemptFromRow(attempt):null};
}
export function listInsightRuns(){return database.prepare("SELECT * FROM insight_runs WHERE user_id='local' ORDER BY date DESC LIMIT 50").all().map(insightRunFromRow);}
export function listInsightRunAttempts(runId:string){return database.prepare("SELECT id,run_id,generation,attempt_number,request_key,status,expected_version,lease_until,started_at,finished_at,error,output_hash FROM insight_run_attempts WHERE user_id='local' AND run_id=? ORDER BY generation DESC,attempt_number DESC LIMIT 50").all(runId).map(insightAttemptSummaryFromRow);}
function assertInsightMeals(date:string){
 const rows=database.prepare("SELECT DISTINCT meal_type FROM food_logs WHERE julianday(occurred_at)>=julianday(?) AND julianday(occurred_at)<julianday(?)").all(date+'T00:00:00+08:00',shiftDate(date,1)+'T00:00:00+08:00');
 if(!rows.some(row=>row.meal_type==='lunch')||!rows.some(row=>row.meal_type==='dinner'))throw new ConflictError("午餐或晚餐尚未记录，请先补录。");
}
export function getInsightRunAttempt(input:{id:string}|{requestKey:string}){
 const column='id' in input?'id':'request_key',value='id' in input?input.id:input.requestKey;
 const row=database.prepare("SELECT * FROM insight_run_attempts WHERE user_id='local' AND "+column+"=?").get(value);return row?insightAttemptFromRow(row):null;
}
export function queueInsightRun(date:string,fingerprint:string,expectedGeneration:number){
 return insightTransaction(()=>{
  assertInsightMeals(date);let state=getInsightRun(date);const now=new Date().toISOString(),report=getInsightReportForDate(date);
  if(report?.deletedAt){
   if((state?.run.generation??0)!==expectedGeneration)throw new ConflictError("执行状态已变化。");
   database.prepare("UPDATE insight_reports SET deleted_at=NULL,updated_at=? WHERE id=?").run(now,report.id);
   if(state){database.prepare("UPDATE insight_runs SET generation=generation+1,input_fingerprint=?,attempt_count=0,status='waiting_retry',current_attempt_id=NULL,lease_until=NULL,next_retry_at=?,last_error=NULL,updated_at=? WHERE id=?").run(fingerprint,now,now,state.run.id);return getInsightRun(date)!.run;}
  }
  if(!state){if(expectedGeneration!==0)throw new ConflictError("执行状态已变化。");database.prepare("INSERT INTO insight_runs(id,date,status,attempt_count,current_attempt_id,input_fingerprint,next_retry_at,created_at,updated_at) VALUES(?,?,'waiting_retry',0,NULL,?,?,?,?)").run(randomUUID(),date,fingerprint,now,now,now);}
  else if(state.run.inputFingerprint===fingerprint){if(state.run.status==='failed')throw new ConflictError("本轮重试已用尽；数据更新后可重新分析。");return state.run;}
  else{
   if(state.run.generation!==expectedGeneration)throw new ConflictError("执行状态已变化。");
   database.prepare("UPDATE insight_run_attempts SET status='expired',finished_at=?,error='Records updated; a new analysis was requested' WHERE id=? AND status='running'").run(now,state.run.currentAttemptId);
   database.prepare("UPDATE insight_runs SET generation=generation+1,input_fingerprint=?,attempt_count=0,status='waiting_retry',current_attempt_id=NULL,lease_until=NULL,next_retry_at=?,last_error=NULL,updated_at=? WHERE id=?").run(fingerprint,now,now,state.run.id);
  }
  state=getInsightRun(date)!;return state.run;
 });
}
export function claimInsightRun(input:InsightRunClaimInput):InsightRunClaim {
 return insightTransaction(()=>{
  const now=new Date().toISOString(),leaseUntil=new Date(Date.now()+30*60000).toISOString();
  const replay=getInsightRunAttempt({requestKey:input.requestKey});if(replay){const row=database.prepare("SELECT * FROM insight_runs WHERE id=? AND user_id='local'").get(replay.runId)!;if(row.date!==input.date)throw new ConflictError("运行请求 UUID 已用于另一个日期。");return{run:insightRunFromRow(row),attempt:replay};}
  assertInsightMeals(input.date);if(input.base.input.fingerprintVersion!==2)throw new ConflictError("请重新读取最新分析上下文。");
  let current=getInsightRun(input.date);
  if(current){
   const {run}=current;if(run.status==='running'&&run.leaseUntil&&Date.parse(run.leaseUntil)>Date.parse(now))return{run,attempt:null};
   if(run.status==='running')database.prepare("UPDATE insight_run_attempts SET status='expired',finished_at=?,error='Agent lease expired' WHERE id=? AND status='running'").run(now,run.currentAttemptId);
   if(run.inputFingerprint!==input.base.input.fingerprint){database.prepare("UPDATE insight_runs SET generation=generation+1,attempt_count=0,status='waiting_retry',lease_until=NULL,next_retry_at=NULL,input_fingerprint=?,last_error=NULL WHERE id=?").run(input.base.input.fingerprint,run.id);current=getInsightRun(input.date)!;}
   else if(run.status==='succeeded'||run.status==='failed'||run.nextRetryAt&&Date.parse(run.nextRetryAt)>Date.parse(now))return{run,attempt:null};
   if(current.run.attemptCount>=3){database.prepare("UPDATE insight_runs SET status='failed',last_error='Retry limit reached',lease_until=NULL,next_retry_at=NULL,updated_at=? WHERE id=?").run(now,run.id);return{run:getInsightRun(input.date)!.run,attempt:null};}
  }
  const attemptId=randomUUID();if(!current){database.prepare("INSERT INTO insight_runs(id,date,status,attempt_count,current_attempt_id,input_fingerprint,created_at,updated_at) VALUES(?,?,'running',0,?,?,?,?)").run(randomUUID(),input.date,attemptId,input.base.input.fingerprint,now,now);current=getInsightRun(input.date)!;}
  database.prepare("INSERT INTO insight_run_attempts(id,run_id,generation,attempt_number,request_key,status,base_snapshot,expected_version,lease_until,started_at) VALUES(?,?,?,?,?,'running',?,?,?,?)").run(attemptId,current.run.id,current.run.generation,current.run.attemptCount+1,input.requestKey,JSON.stringify(input.base),getInsightReportForDate(input.date)?.currentVersion??0,leaseUntil,now);
  database.prepare("UPDATE insight_runs SET status='running',attempt_count=attempt_count+1,current_attempt_id=?,lease_until=?,next_retry_at=NULL,last_error=NULL,updated_at=? WHERE id=?").run(attemptId,leaseUntil,now,current.run.id);
  return getInsightRun(input.date)!;
 });
}
function insightAttemptState(id:string){const row=database.prepare("SELECT * FROM insight_run_attempts WHERE id=? AND user_id='local'").get(id);if(!row)throw new ConflictError("运行尝试不存在。");const attempt=insightAttemptFromRow(row),header=database.prepare("SELECT * FROM insight_runs WHERE id=? AND user_id='local'").get(attempt.runId)!;return{attempt,run:insightRunFromRow(header)};}
export function finishInsightRun(attemptId:string,snapshot:InsightSnapshot,outputHash:string){
  return insightTransaction(()=>{
    const{run,attempt}=insightAttemptState(attemptId);
    if(attempt.status==='succeeded'){
      if(attempt.outputHash!==outputHash)throw new ConflictError("已完成尝试不能提交不同输出。");
      const row=database.prepare("SELECT * FROM insight_report_versions WHERE user_id='local' AND request_key=?").get(attempt.id);if(!row)throw new ConflictError("报告历史引用不存在。");const version=insightVersionFromRow(row);return{run,report:getInsightReport(version.reportId)!,version,newlyCompleted:false};
    }
    const now=new Date().toISOString();
    if(run.currentAttemptId!==attemptId||run.status!=='running'||attempt.status!=='running'||Date.parse(attempt.leaseUntil)<=Date.parse(now))throw new ConflictError("运行租约已失效，请重新获取执行状态。");
    if(stableInsightJson(snapshot.input)!==stableInsightJson(attempt.base.input)||stableInsightJson(snapshot.evidence)!==stableInsightJson(attempt.base.evidence)||snapshot.agent!==attempt.base.agent||snapshot.method!=='ai'||snapshot.revisionNote!==attempt.base.revisionNote||(attempt.base.input.fingerprintVersion!==2&&attempt.base.findings.some(finding=>!snapshot.findings.some(item=>stableInsightJson(item)===stableInsightJson(finding)))))throw new ConflictError("报告必须使用锁定的输入、证据和规则发现。");
    const saved=saveInsightReportInTransaction({date:run.date,periodEnd:shiftDate(run.date,1),expectedVersion:attempt.expectedVersion,requestKey:attempt.id,requestHash:outputHash,revisionNote:snapshot.revisionNote,snapshot});
    database.prepare("UPDATE insight_run_attempts SET status='succeeded',finished_at=?,output_hash=? WHERE id=?").run(now,outputHash,attemptId);
    database.prepare("UPDATE insight_runs SET status='succeeded',lease_until=NULL,next_retry_at=NULL,last_error=NULL,report_id=?,report_version=?,updated_at=? WHERE id=?").run(saved.report.id,saved.version.version,now,run.id);
    return{...saved,run:getInsightRun(run.date)!.run,newlyCompleted:true};
  });
}
export function failInsightRun(attemptId:string,error:string,retryable:boolean){
  return insightTransaction(()=>{
    const state=insightAttemptState(attemptId);if(state.attempt.status!=='running')return state.run;
    if(state.run.currentAttemptId!==attemptId)throw new ConflictError("运行租约已失效。");
    const now=new Date().toISOString(),retry=retryable&&state.run.attemptCount<3;
    database.prepare("UPDATE insight_run_attempts SET status='failed',finished_at=?,error=? WHERE id=?").run(now,error,attemptId);
    database.prepare("UPDATE insight_runs SET status=?,lease_until=NULL,next_retry_at=?,last_error=?,updated_at=? WHERE id=?").run(retry?'waiting_retry':'failed',retry?new Date(Date.now()+600000).toISOString():null,error,now,state.run.id);
    return getInsightRun(state.run.date)!.run;
  });
}

const hasV88 = database.prepare("SELECT 1 FROM migrations WHERE version=88").get();
if (!hasV88) database.exec(`BEGIN;
  ALTER TABLE training_logs ADD COLUMN session_details TEXT CHECK(session_details IS NULL OR (json_valid(session_details) AND json_type(session_details)='object'));
  INSERT INTO migrations(version) VALUES(88); COMMIT;
`);

const hasV89 = database.prepare("SELECT 1 FROM migrations WHERE version=89").get();
if (!hasV89) database.exec(`BEGIN;
  ALTER TABLE training_logs ADD COLUMN training_content TEXT NOT NULL DEFAULT '';
  ALTER TABLE training_logs ADD COLUMN workout TEXT;
  ALTER TABLE training_logs ADD COLUMN workout_deleted INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE training_logs ADD COLUMN details_completed_at TEXT;
  CREATE UNIQUE INDEX idx_training_workout ON training_logs(user_id,json_extract(workout,'$.sampleId')) WHERE workout IS NOT NULL;
  INSERT INTO migrations(version) VALUES(89); COMMIT;
`);

const hasV90=database.prepare("SELECT 1 FROM migrations WHERE version=90").get();
if(!hasV90)database.exec(`BEGIN;
 ALTER TABLE insight_reports ADD COLUMN reading_version INTEGER;
 ALTER TABLE insight_reports ADD COLUMN reading_method TEXT CHECK(reading_method IN('rule','ai'));
 DROP TRIGGER insight_attempts_guard;
 ALTER TABLE insight_run_attempts RENAME TO insight_run_attempts_v86;
 ALTER TABLE insight_runs RENAME TO insight_runs_v86;
 CREATE TABLE insight_runs (
  id TEXT PRIMARY KEY,user_id TEXT NOT NULL DEFAULT 'local',date TEXT NOT NULL,status TEXT NOT NULL CHECK(status IN('running','succeeded','waiting_data','waiting_retry','failed')),
  attempt_count INTEGER NOT NULL CHECK(attempt_count BETWEEN 0 AND 3),current_attempt_id TEXT,generation INTEGER NOT NULL DEFAULT 1 CHECK(generation>0),input_fingerprint TEXT,
  lease_until TEXT,next_retry_at TEXT,report_id TEXT,report_version INTEGER,last_error TEXT,created_at TEXT NOT NULL,updated_at TEXT NOT NULL,
  UNIQUE(user_id,date),FOREIGN KEY(report_id,report_version) REFERENCES insight_report_versions(report_id,version)
 );
 INSERT INTO insight_runs(id,user_id,date,status,attempt_count,current_attempt_id,lease_until,next_retry_at,report_id,report_version,last_error,created_at,updated_at)
  SELECT id,user_id,date,status,attempt_count,current_attempt_id,lease_until,next_retry_at,report_id,report_version,last_error,created_at,updated_at FROM insight_runs_v86;
 CREATE TABLE insight_run_attempts (
  id TEXT PRIMARY KEY,user_id TEXT NOT NULL DEFAULT 'local',run_id TEXT NOT NULL REFERENCES insight_runs(id),generation INTEGER NOT NULL DEFAULT 1 CHECK(generation>0),
  attempt_number INTEGER NOT NULL CHECK(attempt_number BETWEEN 1 AND 3),request_key TEXT NOT NULL,status TEXT NOT NULL CHECK(status IN('running','succeeded','failed','expired','waiting_data')),
  base_snapshot TEXT NOT NULL CHECK(json_valid(base_snapshot)),expected_version INTEGER NOT NULL,lease_until TEXT NOT NULL,started_at TEXT NOT NULL,finished_at TEXT,error TEXT,output_hash TEXT,
  UNIQUE(user_id,request_key),UNIQUE(run_id,generation,attempt_number)
 );
 INSERT INTO insight_run_attempts(id,user_id,run_id,attempt_number,request_key,status,base_snapshot,expected_version,lease_until,started_at,finished_at,error,output_hash)
  SELECT id,user_id,run_id,attempt_number,request_key,status,base_snapshot,expected_version,lease_until,started_at,finished_at,error,output_hash FROM insight_run_attempts_v86;
 DROP TABLE insight_run_attempts_v86;
 DROP TABLE insight_runs_v86;
 CREATE TRIGGER insight_attempts_guard BEFORE UPDATE ON insight_run_attempts WHEN OLD.status<>'running' OR NEW.id<>OLD.id OR NEW.user_id<>OLD.user_id OR NEW.run_id<>OLD.run_id OR NEW.generation<>OLD.generation OR NEW.request_key<>OLD.request_key OR NEW.attempt_number<>OLD.attempt_number OR NEW.base_snapshot<>OLD.base_snapshot OR NEW.expected_version<>OLD.expected_version BEGIN SELECT RAISE(ABORT,'Insight attempt input or completed history is immutable'); END;
 UPDATE insight_runs SET input_fingerprint=(SELECT json_extract(base_snapshot,'$.input.fingerprint') FROM insight_run_attempts WHERE id=current_attempt_id);
 CREATE TRIGGER insight_reading_version AFTER INSERT ON insight_report_versions BEGIN
  UPDATE insight_reports SET reading_version=(SELECT version FROM insight_report_versions WHERE report_id=NEW.report_id ORDER BY (json_extract(snapshot,'$.method')='ai') DESC,version DESC LIMIT 1),
   reading_method=(SELECT json_extract(snapshot,'$.method') FROM insight_report_versions WHERE report_id=NEW.report_id ORDER BY (json_extract(snapshot,'$.method')='ai') DESC,version DESC LIMIT 1) WHERE id=NEW.report_id;
 END;
 UPDATE insight_reports SET reading_version=(SELECT version FROM insight_report_versions WHERE report_id=insight_reports.id ORDER BY (json_extract(snapshot,'$.method')='ai') DESC,version DESC LIMIT 1),reading_method=(SELECT json_extract(snapshot,'$.method') FROM insight_report_versions WHERE report_id=insight_reports.id ORDER BY (json_extract(snapshot,'$.method')='ai') DESC,version DESC LIMIT 1);
 INSERT INTO migrations(version) VALUES(90); COMMIT;`);

const hasV91=database.prepare("SELECT 1 FROM migrations WHERE version=91").get();
if(!hasV91)database.exec(`BEGIN;
 ALTER TABLE insight_reports ADD COLUMN deleted_at TEXT;
 ALTER TABLE insight_reports ADD COLUMN hidden_through_version INTEGER NOT NULL DEFAULT 0 CHECK(hidden_through_version>=0);
 DROP TRIGGER insight_reading_version;
 CREATE TRIGGER insight_reading_version AFTER INSERT ON insight_report_versions BEGIN
  UPDATE insight_reports SET reading_version=(SELECT version FROM insight_report_versions WHERE report_id=NEW.report_id AND version>insight_reports.hidden_through_version ORDER BY (json_extract(snapshot,'$.method')='ai') DESC,version DESC LIMIT 1),
   reading_method=(SELECT json_extract(snapshot,'$.method') FROM insight_report_versions WHERE report_id=NEW.report_id AND version>insight_reports.hidden_through_version ORDER BY (json_extract(snapshot,'$.method')='ai') DESC,version DESC LIMIT 1) WHERE id=NEW.report_id;
 END;
 CREATE TRIGGER insight_deleted_version_guard BEFORE INSERT ON insight_report_versions WHEN (SELECT deleted_at FROM insight_reports WHERE id=NEW.report_id) IS NOT NULL AND NEW.version>(SELECT hidden_through_version FROM insight_reports WHERE id=NEW.report_id) BEGIN SELECT RAISE(ABORT,'Insight report deleted');END;
 CREATE TRIGGER insight_deleted_attempt_guard BEFORE INSERT ON insight_run_attempts WHEN NEW.status='running' AND EXISTS(SELECT 1 FROM insight_runs r JOIN insight_reports report ON report.period_start=r.date AND report.period_type='daily' AND report.user_id=r.user_id WHERE r.id=NEW.run_id AND report.deleted_at IS NOT NULL) BEGIN SELECT RAISE(ABORT,'Insight report deleted');END;
 INSERT INTO migrations(version) VALUES(91);COMMIT;`);

const hasV92 = database.prepare("SELECT 1 FROM migrations WHERE version=92").get();
if (!hasV92) database.exec(`BEGIN;
 ALTER TABLE ui_preferences ADD COLUMN design_theme TEXT NOT NULL DEFAULT 'classic' CHECK(design_theme IN ('classic','vintage'));
 INSERT INTO migrations(version) VALUES(92); COMMIT;`);

const hasV93 = database.prepare("SELECT 1 FROM migrations WHERE version=93").get();
if (!hasV93) database.exec(`BEGIN;
 ALTER TABLE ui_preferences ADD COLUMN timeline_association TEXT NOT NULL DEFAULT '${JSON.stringify(defaultTimelineAssociation())}' CHECK(json_valid(timeline_association) AND json_type(timeline_association)='object');
 INSERT INTO migrations(version) VALUES(93); COMMIT;`);

const hasV94 = database.prepare("SELECT 1 FROM migrations WHERE version=94").get();
if (!hasV94) database.exec(`BEGIN;
 CREATE TABLE training_suggestion_exclusions(user_id TEXT NOT NULL DEFAULT 'local',kind TEXT NOT NULL CHECK(kind IN ('teacher','course','exercise')),value TEXT NOT NULL CHECK(length(trim(value)) BETWEEN 1 AND 160),PRIMARY KEY(user_id,kind,value));
 INSERT INTO migrations(version) VALUES(94); COMMIT;`);

// Rebuild only the status constraint; copy every stored field and lifecycle unchanged.
const hasV95 = database.prepare("SELECT 1 FROM migrations WHERE version=95").get();
if (!hasV95) database.exec(`BEGIN;
 CREATE TABLE project_items_ideas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,user_id TEXT NOT NULL DEFAULT 'local',project_id INTEGER NOT NULL,title TEXT NOT NULL,description TEXT,
  type TEXT NOT NULL DEFAULT 'other' CHECK(type IN ('feature','bug','ui','migration','research','tech_debt','other')),
  status TEXT NOT NULL DEFAULT 'to_solve' CHECK(status IN ('idea','to_solve','doing','blocked','done','verified','dropped')),
  module TEXT,priority TEXT,next_step TEXT,resolution TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  started_at TEXT,completed_at TEXT,verified_at TEXT,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(project_id,user_id) REFERENCES projects(id,user_id) ON DELETE RESTRICT
 );
 INSERT INTO project_items_ideas SELECT * FROM project_items;
 DROP TABLE project_items;
 ALTER TABLE project_items_ideas RENAME TO project_items;
 CREATE INDEX idx_project_items_project_status ON project_items(user_id,project_id,status,updated_at DESC,id DESC);
 CREATE INDEX idx_project_items_chronicle ON project_items(user_id,project_id,verified_at DESC,completed_at DESC,id DESC);
 INSERT INTO migrations(version) VALUES(95); COMMIT;`);

const hasV96=database.prepare("SELECT 1 FROM migrations WHERE version=96").get();
if(!hasV96)database.exec(`BEGIN;
 ALTER TABLE software_library ADD COLUMN purchase_amount_minor INTEGER CHECK(purchase_amount_minor IS NULL OR (typeof(purchase_amount_minor)='integer' AND purchase_amount_minor>=0 AND purchase_amount_minor<=999999999999));
 ALTER TABLE software_library ADD COLUMN purchase_currency TEXT CHECK((purchase_amount_minor IS NULL AND purchase_currency IS NULL) OR (purchase_amount_minor IS NOT NULL AND purchase_currency IS NOT NULL AND length(purchase_currency)=3 AND purchase_currency NOT GLOB '*[^A-Z]*'));
 INSERT INTO migrations(version) VALUES(96); COMMIT;`);

const hasV97=database.prepare("SELECT 1 FROM migrations WHERE version=97").get();
if(!hasV97)database.exec(`BEGIN;
 ALTER TABLE software_library ADD COLUMN alternate_name TEXT NOT NULL DEFAULT '' CHECK(length(alternate_name)<=80);
 ALTER TABLE software_library ADD COLUMN ios_regions TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(ios_regions) AND json_type(ios_regions)='array' AND json_array_length(ios_regions)<=2 AND (json_array_length(ios_regions)=0 OR json_extract(platforms,'$') LIKE '%"iOS"%') AND (json_array_length(ios_regions)<1 OR coalesce(json_extract(ios_regions,'$[0]') IN ('CN','US'),0)) AND (json_array_length(ios_regions)<2 OR coalesce(json_extract(ios_regions,'$[1]') IN ('CN','US'),0)) AND (json_array_length(ios_regions)<2 OR json_extract(ios_regions,'$[0]')<>json_extract(ios_regions,'$[1]')));
 INSERT INTO migrations(version) VALUES(97); COMMIT;`);

const hasV98=database.prepare("SELECT 1 FROM migrations WHERE version=98").get();
if(!hasV98){
 const hasImportLedger=database.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='migration_import_ledger'").get();
 database.exec(`BEGIN;
  DROP TABLE IF EXISTS lucius_cases;
  ${hasImportLedger ? "DELETE FROM migration_import_ledger WHERE resource='lucius_case';" : ""}
  INSERT INTO migrations(version) VALUES(98); COMMIT;`);
}

const hasV99 = database.prepare("SELECT 1 FROM migrations WHERE version=99").get();
if (!hasV99) database.exec(`BEGIN;
  ALTER TABLE memory_fact_candidates ADD COLUMN review_mode TEXT NOT NULL DEFAULT 'manual' CHECK(review_mode IN ('manual','user_confirmed'));
  ALTER TABLE memory_fact_candidates ADD COLUMN review_client TEXT;
  ALTER TABLE memory_fact_candidates ADD COLUMN written_by TEXT;
  ALTER TABLE memory_fact_candidates ADD COLUMN actor TEXT;
  ALTER TABLE memory_fact_candidates ADD COLUMN client TEXT;
  ALTER TABLE memory_fact_candidates ADD COLUMN request_id TEXT;
  CREATE UNIQUE INDEX idx_memory_candidates_request ON memory_fact_candidates(user_id,request_id) WHERE request_id IS NOT NULL;
  CREATE INDEX idx_memory_candidates_fact ON memory_fact_candidates(user_id,promoted_fact_id);
  INSERT INTO migrations(version) VALUES(99);
  COMMIT;`);

const hasV100 = database.prepare("SELECT 1 FROM migrations WHERE version=100").get();
if (!hasV100) database.exec(`BEGIN;
  ALTER TABLE tasks ADD COLUMN completed_on TEXT;
  ALTER TABLE reminder_occurrences ADD COLUMN completed_on TEXT;
  ALTER TABLE cat_routines ADD COLUMN last_completed_on TEXT;
  ALTER TABLE cat_routines ADD COLUMN completion_undo TEXT;
  UPDATE cat_events SET occurred_has_explicit_time=0 WHERE source_type IN ('cat_routine','reminder') AND created_at=updated_at AND occurred_has_explicit_time=1;
  CREATE INDEX idx_tasks_completed_on ON tasks(completed_on) WHERE completed_on IS NOT NULL;
  CREATE INDEX idx_reminder_occurrences_completed_on ON reminder_occurrences(completed_on) WHERE completed_on IS NOT NULL;
  INSERT INTO migrations(version) VALUES(100);
  COMMIT;`);

const hasV101 = database.prepare("SELECT 1 FROM migrations WHERE version=101").get();
if (!hasV101) database.exec(`BEGIN;
  ALTER TABLE drink_logs ADD COLUMN drink_kcal_mode TEXT CHECK (drink_kcal_mode IN ('auto', 'serving', 'manual'));
  ALTER TABLE drink_logs ADD COLUMN custom_name TEXT CHECK (length(custom_name) <= 200);
  INSERT INTO migrations(version) VALUES(101);
  COMMIT;`);

const hasV102 = database.prepare("SELECT 1 FROM migrations WHERE version=102").get();
if (!hasV102) database.exec(`BEGIN;
  ALTER TABLE relation_events ADD COLUMN gift_direction TEXT CHECK(gift_direction IS NULL OR (event_type='gift' AND gift_direction IN ('out','in')));
  CREATE TABLE relation_event_items_new (
    id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL DEFAULT 'local', event_id INTEGER NOT NULL,
    label TEXT NOT NULL, amount_minor INTEGER CHECK(amount_minor IS NULL OR amount_minor>=0), sort_order INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY(event_id,user_id) REFERENCES relation_events(id,user_id) ON DELETE CASCADE
  );
  INSERT INTO relation_event_items_new(id,user_id,event_id,label,amount_minor,sort_order)
    SELECT id,user_id,event_id,label,amount_minor,sort_order FROM relation_event_items;
  INSERT INTO sqlite_sequence(name,seq)
    SELECT 'relation_event_items_new',0 WHERE NOT EXISTS (SELECT 1 FROM sqlite_sequence WHERE name='relation_event_items_new');
  UPDATE sqlite_sequence SET seq=max(seq,COALESCE((SELECT seq FROM sqlite_sequence WHERE name='relation_event_items'),0))
    WHERE name='relation_event_items_new';
  DROP TABLE relation_event_items;
  ALTER TABLE relation_event_items_new RENAME TO relation_event_items;
  INSERT INTO migrations(version) VALUES(102);
  COMMIT;`);

const hasV109 = database.prepare("SELECT 1 FROM migrations WHERE version=109").get();
if (!hasV109) database.exec(`BEGIN;
  ALTER TABLE ui_preferences ADD COLUMN navigation_order TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(navigation_order) AND json_type(navigation_order)='array');
  INSERT INTO migrations(version) VALUES(109);
  COMMIT;`);

const hasV110 = database.prepare("SELECT 1 FROM migrations WHERE version=110").get();
if (!hasV110) {
  const schema = database.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='ui_preferences'").get() as { sql: string };
  const expanded = schema.sql.replace(/chinese_font IN \('canger','lxgw','alimama','ibm'\)/, "chinese_font IN ('canger','lxgw','alimama','ibm','chiron','zhisong')");
  if (expanded === schema.sql) throw new Error("Unexpected Chinese font constraint");
  const create = expanded.replace(/CREATE TABLE \"?ui_preferences\"?/, "CREATE TABLE ui_preferences_v110");
  const objects = database.prepare("SELECT sql FROM sqlite_master WHERE tbl_name='ui_preferences' AND type IN ('index','trigger') AND sql IS NOT NULL").all() as { sql: string }[];
  try {
    database.exec(`BEGIN; ${create}; INSERT INTO ui_preferences_v110 SELECT * FROM ui_preferences;
      DROP TABLE ui_preferences; ALTER TABLE ui_preferences_v110 RENAME TO ui_preferences;
      ${objects.map(row => row.sql + ";").join("\n")}
      INSERT INTO migrations(version) VALUES(110); COMMIT;`);
  } catch (error) { database.exec("ROLLBACK"); throw error; }
}

import type {DayMemoryInput,DayMemory} from "./day-memory.ts";
if(!database.prepare("SELECT 1 FROM migrations WHERE version=112").get()){
  database.exec(`BEGIN;
    CREATE TABLE IF NOT EXISTS day_memories (
      id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL DEFAULT 'local',
      event_id INTEGER NOT NULL REFERENCES important_dates(id) ON DELETE CASCADE,
      date TEXT NOT NULL, payload TEXT NOT NULL CHECK(json_valid(payload))
    );
    CREATE INDEX IF NOT EXISTS day_memories_recent ON day_memories(user_id,event_id,date DESC,id DESC);
    INSERT INTO migrations(version) VALUES(112); COMMIT;`);
}
export function listDayMemories(eventId:number,offset:number,limit:number,id?:number):DayMemory[]{
  return database.prepare("SELECT id,date,payload FROM day_memories WHERE user_id='local' AND event_id=? AND (? IS NULL OR id=?) ORDER BY date DESC,id DESC LIMIT ? OFFSET ?").all(eventId,id??null,id??null,limit,offset)
    .map(row=>({...JSON.parse(String(row.payload)),id:Number(row.id),date:String(row.date)}));
}
export function saveDayMemories(eventId:number,id:number|null,entries:DayMemoryInput[]){
  if(id!==null){
    const {date,...payload}=entries[0];
    return database.prepare("UPDATE day_memories SET date=?,payload=? WHERE user_id='local' AND event_id=? AND id=?").run(date,JSON.stringify(payload),eventId,id).changes>0;
  }
  database.exec("BEGIN");
  try{
    const insert=database.prepare("INSERT INTO day_memories(event_id,date,payload) VALUES(?,?,?)");
    for(const {date,...payload} of entries)insert.run(eventId,date,JSON.stringify(payload));
    database.exec("COMMIT");
    return true;
  }catch(error){database.exec("ROLLBACK");throw error;}
}
export function deleteDayMemory(eventId:number,id:number){
  return database.prepare("DELETE FROM day_memories WHERE user_id='local' AND event_id=? AND id=?").run(eventId,id).changes>0;
}

const trainingLibraryExists = database.prepare("SELECT 1 FROM migrations WHERE version=111").get();
if (!trainingLibraryExists) database.exec("BEGIN; CREATE TABLE training_library (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL CHECK(kind IN ('exercise','course')), name_key TEXT NOT NULL, payload TEXT NOT NULL CHECK(json_valid(payload) AND json_type(payload)='object' AND json_extract(payload,'$.kind') IS kind), UNIQUE(kind,name_key)); INSERT INTO migrations(version) VALUES(111); COMMIT;");
function trainingLibraryRow(row: Record<string, unknown>): import("./training-library").TrainingLibraryItem {
  return { ...JSON.parse(String(row.payload)), id: Number(row.id) };
}
export function listTrainingLibrary() {
  return database.prepare("SELECT id,payload FROM training_library ORDER BY kind,name_key,id").all().map(trainingLibraryRow);
}
export function saveTrainingLibraryItem(id: number | null, item: import("./training-library").TrainingLibraryInput) {
  const params = [item.kind, trainingLibraryStorageKey(item), JSON.stringify(item)];
  if (id !== null) database.exec("BEGIN IMMEDIATE");
  try {
    const row = id === null
      ? database.prepare("INSERT INTO training_library(kind,name_key,payload) VALUES(?,?,?) RETURNING id,payload").get(...params)
      : database.prepare("UPDATE training_library SET kind=?, name_key=?,payload=? WHERE id=? RETURNING id,payload").get(...params,id);
    const saved = row ? trainingLibraryRow(row) : null;
    if (id !== null) {
      const plan = saved && getTrainingPlan();
      if (plan && saved) {
        const days=plan.days.map(day=>{
          if(saved.kind==="exercise" && day.exercises?.some(exercise=>exercise.libraryId===id)) {
            return {...day,exercises:day.exercises.map(exercise=>{
              if(exercise.libraryId!==id)return exercise;
              const {image:_oldImage,...fields}=exercise;
              return {...fields,name:saved.name,...(saved.exercise.image?{image:saved.exercise.image}:{})};
            })};
          }
          if(saved.kind==="course" && saved.course.videoEntry) {
            const urls=day.videoUrls.filter(url=>day.videoLibraryIds?.[url]===id);
            if(urls.length) return {...day,videoTitles:{...day.videoTitles,...Object.fromEntries(urls.map(url=>[url,saved.course.videos[0].title||saved.name]))}};
          }
          return day;
        });
        if(JSON.stringify(days)!==JSON.stringify(plan.days)) {
          database.prepare("UPDATE training_plans SET days=?,version=version+1,updated_at=CURRENT_TIMESTAMP WHERE user_id='local'").run(JSON.stringify(days));
        }
      }
      database.exec("COMMIT");
    }
    return saved;
  } catch(error) {
    if (id !== null) database.exec("ROLLBACK");
    if (error instanceof Error && error.message.includes("UNIQUE constraint failed")) throw new ConflictError("训练库中已有同名条目");
    throw error;
  }
}
export function deleteTrainingLibraryItem(id: number) { return database.prepare("DELETE FROM training_library WHERE id=?").run(id).changes > 0; }

export function getNavigationOrder(): string[] {
  const row = database.prepare("SELECT navigation_order FROM ui_preferences WHERE id=1").get();
  return normalizeNavigationOrder(JSON.parse(String(row?.navigation_order ?? "[]")));
}
export function updateNavigationOrder(order: string[]): string[] {
  database.prepare("UPDATE ui_preferences SET navigation_order=?, updated_at=CURRENT_TIMESTAMP WHERE id=1").run(JSON.stringify(normalizeNavigationOrder(order)));
  return getNavigationOrder();
}

export function listTrainingSuggestionExclusions(): import("./types").TrainingSuggestionExclusion[] {
  const rows = database.prepare("SELECT kind,value FROM training_suggestion_exclusions WHERE user_id='local' ORDER BY kind,value").all() as import("./types").TrainingSuggestionExclusion[];
  return rows.map(row => ({ kind: row.kind, value: row.value }));
}
export function setTrainingSuggestionExcluded(input: import("./types").TrainingSuggestionExclusion, hidden: boolean) {
  if (hidden) database.prepare("INSERT OR IGNORE INTO training_suggestion_exclusions(user_id,kind,value) VALUES('local',?,?)").run(input.kind,input.value);
  else database.prepare("DELETE FROM training_suggestion_exclusions WHERE user_id='local' AND kind=? AND value=?").run(input.kind,input.value);
}

export function getTimelineAssociation(): TimelineAssociationSettings {
  const row = database.prepare("SELECT timeline_association FROM ui_preferences WHERE id=1").get() as { timeline_association: string };
  return parseTimelineAssociation(JSON.parse(row.timeline_association));
}
export function updateTimelineAssociation(input: TimelineAssociationSettings) {
  const next = { ...parseTimelineAssociation(input), revision: input.revision + 1 };
  const result = database.prepare("UPDATE ui_preferences SET timeline_association=?,updated_at=CURRENT_TIMESTAMP WHERE id=1 AND json_extract(timeline_association,'$.revision')=?").run(JSON.stringify(next), input.revision);
  if (!result.changes) throw new ConflictError("关联规则已在其他页面更新，请刷新后重试");
  return next;
}

export function getTrainingPlan(): TrainingPlan | null {
  const row = database.prepare("SELECT * FROM training_plans WHERE user_id='local'").get();
  return row ? { name: String(row.name), days: JSON.parse(String(row.days)), currentDayId: row.current_day_id === null ? null : String(row.current_day_id), version: Number(row.version), updatedAt: String(row.updated_at) } : null;
}
export function saveTrainingPlan(input: TrainingPlanWrite): TrainingPlan {
  input = parseTrainingPlanWrite(input);
  database.exec("BEGIN IMMEDIATE");
  try {
    if ((getTrainingPlan()?.version ?? 0) !== input.expectedVersion) throw new ConflictError("训练计划或进度已更新，请刷新后重试；已填写的内容会保留。");
    database.prepare("INSERT INTO training_plans(user_id,name,days,current_day_id,version) VALUES('local',?,?,?,1) ON CONFLICT(user_id) DO UPDATE SET name=excluded.name,days=excluded.days,current_day_id=excluded.current_day_id,version=training_plans.version+1,updated_at=CURRENT_TIMESTAMP").run(input.name,JSON.stringify(input.days),input.currentDayId);
    const plan = getTrainingPlan()!;
    database.exec("COMMIT"); return plan;
  } catch (error) { database.exec("ROLLBACK"); throw error; }
}
export function completeTrainingPlan(input: TrainingPlanCompletion): { plan: TrainingPlan; log: TrainingLog } {
  database.exec("BEGIN IMMEDIATE");
  try {
    const plan = getTrainingPlan();
    if (!plan) throw new ConflictError("训练计划不存在，请刷新后重试。");
    const existing = database.prepare("SELECT id FROM training_logs WHERE user_id='local' AND plan_completion_key=?").get(input.requestKey);
    if (existing) {
      const log = getTrainingLog(Number(existing.id))!;
      if (input.workoutLogId !== undefined ? log.id !== input.workoutLogId : Boolean(log.workout)) throw new ConflictError("完成请求标识已用于另一条训练记录。");
      database.exec("COMMIT"); return { plan, log };
    }
    if (plan.version !== input.expectedVersion || !plan.currentDayId || plan.currentDayId !== input.dayId) throw new ConflictError("训练计划或进度已更新，请刷新后重试；已填写的内容会保留。");
    const planned = trainingDayDraft(plan).sessionDetails;
    const sessionDetails = { ...(input.log.sessionDetails ?? { exercises: [], videos: [] }), plan: planned.plan };
    let log: TrainingLog;
    if (input.workoutLogId !== undefined) {
      const workout = getTrainingLog(input.workoutLogId);
      if (!workout?.workout || workout.workoutDeleted) throw new ConflictError("Workout 已删除或不可用，请刷新后重试。");
      assertTrainingWorkoutLinks([workout.id], true);
      const { bodyParts, teacher, course, notes, trainingContent } = input.log;
      log = updateTrainingLog(workout.id, { bodyParts, teacher, course, notes, trainingContent, sessionDetails })!;
    } else {
      assertTrainingWorkoutLinks(input.log.sessionDetails?.workoutLogIds ?? [], true);
      log = insertTrainingLog({ ...input.log, sessionDetails });
    }
    database.prepare("UPDATE training_logs SET plan_completion_key=? WHERE id=?").run(input.requestKey,log.id);
    const index = plan.days.findIndex(day => day.id === plan.currentDayId);
    database.prepare("UPDATE training_plans SET current_day_id=?,version=version+1,updated_at=CURRENT_TIMESTAMP WHERE user_id='local'").run(plan.days[(index+1)%plan.days.length].id);
    const next = getTrainingPlan()!;
    database.exec("COMMIT"); return { plan: next, log: getTrainingLog(log.id)! };
  } catch (error) { database.exec("ROLLBACK"); throw error; }
}

export function getBarkSettings():import("./push/bark").BarkSettings|null{const row=database.prepare("SELECT * FROM bark_notification_settings WHERE user_id='local'").get();return row?{enabled:Boolean(row.enabled),openInHost:Boolean(row.open_in_host),ciphertext:String(row.ciphertext),iv:String(row.iv),authTag:String(row.auth_tag)}:null;}
export function saveBarkSettings(input:import("./push/bark").BarkSettings){database.prepare("INSERT INTO bark_notification_settings(user_id,enabled,open_in_host,ciphertext,iv,auth_tag) VALUES('local',?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET enabled=excluded.enabled,open_in_host=excluded.open_in_host,ciphertext=excluded.ciphertext,iv=excluded.iv,auth_tag=excluded.auth_tag").run(Number(input.enabled),Number(Boolean(input.openInHost)),input.ciphertext,input.iv,input.authTag);}


function taskReminderFromRow(row: Record<string, unknown>): TaskReminder {
  return { id:Number(row.id),taskId:Number(row.task_id),reminderId:row.reminder_id===null?null:Number(row.reminder_id),triggerType:row.trigger_type as TaskReminder["triggerType"],absoluteDate:row.absolute_date?String(row.absolute_date):null,absoluteTime:row.absolute_time?String(row.absolute_time).slice(0,5):null,relativeTo:row.relative_to as TaskReminder["relativeTo"],offsetMinutes:row.offset_minutes===null?null:Number(row.offset_minutes),timezone:String(row.timezone),repeatWhileOverdue:Boolean(row.repeat_while_overdue),deliveryChannel:(row.delivery_channel??"pwa") as TaskReminder["deliveryChannel"],createdAt:String(row.created_at),updatedAt:String(row.updated_at) };
}

function memoryFromRow(row: MemoryRow): Memory {
  return {
    id: row.id,
    title: row.title,
    content: row.content,
    category: row.category,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function chatSessionFromRow(row: ChatSessionRow): ChatSession {
  return {
    id: row.id,
    title: row.title,
    model: row.model,
    providerId: row.provider_id,
    modelConfigId: row.model_config_id,
    providerName: row.provider_name ?? null,
    modelDisplayName: row.model_display_name ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    preview: row.preview ?? "",
    messageCount: row.message_count ?? 0,
  };
}

function chatMessageFromRow(row: ChatMessageRow): ChatMessage {
  return {
    id: row.id,
    sessionId: row.session_id,
    role: row.role,
    content: row.content,
    model: row.model,
    providerId: row.provider_id,
    modelConfigId: row.model_config_id,
    createdAt: row.created_at,
  };
}

function aiModelFromRow(row: AiModelConfigRow): AiModelConfig {
  let capabilities: Record<string, unknown> = {};
  try { capabilities = JSON.parse(row.capabilities) as Record<string, unknown>; } catch { capabilities = {}; }
  return { id: row.id, providerId: row.provider_id, modelId: row.model_id, displayName: row.display_name, enabled: Boolean(row.enabled), isDefault: Boolean(row.is_default), capabilities, createdAt: row.created_at, updatedAt: row.updated_at };
}

function aiProviderFromRow(row: AiProviderRow, models: AiModelConfig[] = []): AiProvider {
  const apiKey = resolveAiApiKey({ ciphertext: row.api_key_ciphertext, iv: row.api_key_iv, authTag: row.api_key_auth_tag });
  return { id: row.id, name: row.name, providerType: row.provider_type, baseUrl: row.base_url, enabled: Boolean(row.enabled), hasApiKey: Boolean(apiKey), maskedApiKey: maskApiKey(apiKey), models, createdAt: row.created_at, updatedAt: row.updated_at };
}

export function listTasks(filter: "all" | "open" | "done" = "all", dueDate?: string, completedRange?: { from: string; to: string }, includeOverdue = false) {
  const dates = ["due_date = ?", includeOverdue && "(completed = 0 AND due_date < ?)", completedRange && "(completed = 1 AND (completed_on = ? OR (completed_on IS NULL AND completed_at >= ? AND completed_at < ?)))"].filter(Boolean);
  const conditions = [filter === "open" ? "completed = 0" : filter === "done" ? "completed = 1" : "", dueDate ? `(${dates.join(" OR ")})` : ""].filter(Boolean);
  const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
  return (database.prepare(`SELECT * FROM tasks ${where} ORDER BY completed, CASE priority WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END, due_date IS NULL, due_date, created_at DESC`).all(...(dueDate ? [dueDate, ...(includeOverdue ? [dueDate] : []), ...(completedRange ? [dueDate, completedRange.from, completedRange.to] : [])] : [])) as TaskRow[]).map(taskFromRow);
}

export function getTask(id: number) {
  const row = database.prepare("SELECT * FROM tasks WHERE id = ?").get(id) as TaskRow | undefined;
  return row ? taskFromRow(row) : null;
}

export function createTask(input: { title: string; notes: string; dueDate: string | null; dueTime: string | null; priority: string; tags: string[] }) {
  const result = database.prepare("INSERT INTO tasks(title, notes, due_date, due_time, priority, tags) VALUES (?, ?, ?, ?, ?, ?)").run(input.title, input.notes, input.dueDate, input.dueTime, input.priority, JSON.stringify(input.tags));
  return getTask(Number(result.lastInsertRowid))!;
}

export function updateTask(id: number, input: Record<string, unknown>) {
  const columns: string[] = [];
  const values: Array<string | number | null> = [];
  const map: Record<string, string> = { title: "title", notes: "notes", completed: "completed", completedAt:"completed_at", completedOn:"completed_on", dueDate: "due_date", dueTime: "due_time", reminderId: "reminder_id", priority: "priority", tags: "tags" };
  for (const [key, column] of Object.entries(map)) {
    if (input[key] !== undefined) {
      columns.push(`${column} = ?`);
      const value = key === "completed" ? Number(input[key]) : key === "tags" ? JSON.stringify(input[key]) : input[key] as string | null;
      values.push(value);
    }
  }
  if (!columns.length) return getTask(id);
  values.push(id);
  const requiresCompleted = input.completedOn !== undefined && input.completed === undefined;
  const result = database.prepare(`UPDATE tasks SET ${columns.join(", ")}, updated_at = CURRENT_TIMESTAMP WHERE id = ?${requiresCompleted ? " AND completed=1" : ""}`).run(...values);
  if (!result.changes) return null;
  return getTask(id);
}

export function deleteTask(id: number) {
  return database.prepare("DELETE FROM tasks WHERE id = ?").run(id).changes > 0;
}

export function listTaskReminders(taskId:number){return(database.prepare("SELECT * FROM task_reminders WHERE task_id=? ORDER BY id").all(taskId) as Record<string,unknown>[]).map(taskReminderFromRow);}
export function getTaskReminder(id:number){const row=database.prepare("SELECT * FROM task_reminders WHERE id=?").get(id) as Record<string,unknown>|undefined;return row?taskReminderFromRow(row):null;}
export function createTaskReminder(input:{taskId:number;reminderId:number|null;triggerType:string;absoluteDate:string|null;absoluteTime:string|null;relativeTo:string|null;offsetMinutes:number|null;timezone:string;repeatWhileOverdue:boolean;deliveryChannel?:string}){const result=database.prepare("INSERT INTO task_reminders(task_id,reminder_id,trigger_type,absolute_date,absolute_time,relative_to,offset_minutes,timezone,repeat_while_overdue,delivery_channel) VALUES(?,?,?,?,?,?,?,?,?,?)").run(input.taskId,input.reminderId,input.triggerType,input.absoluteDate,input.absoluteTime,input.relativeTo,input.offsetMinutes,input.timezone,Number(input.repeatWhileOverdue),input.deliveryChannel??"pwa");return getTaskReminder(Number(result.lastInsertRowid))!;}
export function updateTaskReminder(id:number,input:Record<string,unknown>){const map:Record<string,string>={reminderId:"reminder_id",triggerType:"trigger_type",absoluteDate:"absolute_date",absoluteTime:"absolute_time",relativeTo:"relative_to",offsetMinutes:"offset_minutes",timezone:"timezone",repeatWhileOverdue:"repeat_while_overdue",deliveryChannel:"delivery_channel"};const entries=Object.entries(map).filter(([key])=>input[key]!==undefined);if(entries.length)database.prepare(`UPDATE task_reminders SET ${entries.map(([,column])=>`${column}=?`).join(",")},updated_at=CURRENT_TIMESTAMP WHERE id=?`).run(...entries.map(([key])=>key==="repeatWhileOverdue"?Number(input[key]):input[key] as string|number|null),id);return getTaskReminder(id);}
export function deleteTaskReminder(id:number){return database.prepare("DELETE FROM task_reminders WHERE id=?").run(id).changes>0;}

function calendarEventFromRow(row:Record<string,unknown>):CalendarEvent{return{id:Number(row.id),title:String(row.title),notes:String(row.notes??""),startAt:String(row.start_at),endAt:String(row.end_at),isAllDay:Boolean(row.is_all_day),timezone:row.timezone?String(row.timezone):null,location:String(row.location??""),status:row.status as CalendarEvent["status"],createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}
export function listCalendarEvents(input:CalendarEventListInput={}){const where:string[]=[],values:Array<string|number>=[];if(input.query){where.push("(title LIKE ? OR notes LIKE ? OR location LIKE ?)");values.push(`%${input.query}%`,`%${input.query}%`,`%${input.query}%`);}if(input.from){where.push("end_at>=?");values.push(input.from);}if(input.to){where.push("start_at<=?");values.push(input.to);}if(input.status){where.push("status=?");values.push(input.status);}if(input.afterId!==undefined){where.push("id>?");values.push(input.afterId);}values.push(Math.min(Math.max(input.limit??200,1),500));return(database.prepare(`SELECT * FROM calendar_events ${where.length?`WHERE ${where.join(" AND ")}`:""} ORDER BY ${input.afterId===undefined?"start_at,id":"id"} LIMIT ?`).all(...values) as Record<string,unknown>[]).map(calendarEventFromRow);}
export function getCalendarEvent(id:number){const row=database.prepare("SELECT * FROM calendar_events WHERE id=?").get(id) as Record<string,unknown>|undefined;return row?calendarEventFromRow(row):null;}
export function createCalendarEvent(input:NewCalendarEvent){const result=database.prepare("INSERT INTO calendar_events(title,notes,start_at,end_at,is_all_day,timezone,location,status) VALUES(?,?,?,?,?,?,?,?)").run(input.title,input.notes,input.startAt,input.endAt,Number(input.isAllDay),input.timezone,input.location,input.status);return getCalendarEvent(Number(result.lastInsertRowid))!;}
export function updateCalendarEvent(id:number,input:CalendarEventPatch){const map:Record<string,string>={title:"title",notes:"notes",startAt:"start_at",endAt:"end_at",isAllDay:"is_all_day",timezone:"timezone",location:"location",status:"status"},entries=Object.entries(map).filter(([key])=>input[key as keyof CalendarEventPatch]!==undefined);if(entries.length)database.prepare(`UPDATE calendar_events SET ${entries.map(([,column])=>`${column}=?`).join(",")},updated_at=CURRENT_TIMESTAMP WHERE id=?`).run(...entries.map(([key])=>key==="isAllDay"?Number(input.isAllDay):input[key as keyof CalendarEventPatch] as string|null),id);return getCalendarEvent(id);}
export function deleteCalendarEvent(id:number){return database.prepare("DELETE FROM calendar_events WHERE id=?").run(id).changes>0;}

export function listMemories(query = "", category = "") {
  const conditions: string[] = [];
  const values: string[] = [];
  if (query) {
    conditions.push("(title LIKE ? OR content LIKE ?)");
    values.push(`%${query}%`, `%${query}%`);
  }
  if (category) {
    conditions.push("category = ?");
    values.push(category);
  }
  const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
  return (database.prepare(`SELECT * FROM memories ${where} ORDER BY updated_at DESC, id DESC`).all(...values) as MemoryRow[]).map(memoryFromRow);
}

export function getMemory(id: number) {
  const row = database.prepare("SELECT * FROM memories WHERE id = ?").get(id) as MemoryRow | undefined;
  return row ? memoryFromRow(row) : null;
}

export function createMemory(input: { title: string; content: string; category: string }) {
  const result = database.prepare("INSERT INTO memories(title, content, category) VALUES (?, ?, ?)").run(input.title, input.content, input.category);
  return getMemory(Number(result.lastInsertRowid))!;
}

export function updateMemory(id: number, input: Record<string, unknown>) {
  const columns: string[] = [];
  const values: Array<string | number | null> = [];
  for (const key of ["title", "content", "category"]) {
    if (input[key] !== undefined) {
      columns.push(`${key} = ?`);
      values.push(input[key] as string);
    }
  }
  if (!columns.length) return getMemory(id);
  values.push(id);
  database.prepare(`UPDATE memories SET ${columns.join(", ")}, updated_at = CURRENT_TIMESTAMP WHERE id = ?`).run(...values);
  return getMemory(id);
}

export function deleteMemory(id: number) {
  return database.prepare("DELETE FROM memories WHERE id = ?").run(id).changes > 0;
}

export function getDashboardSummary(): DashboardSummary {
  const today = new Date().toLocaleDateString("en-CA");
  const counts = database.prepare(`SELECT
    (SELECT COUNT(*) FROM tasks WHERE completed = 0) AS open_tasks,
    (SELECT COUNT(*) FROM tasks WHERE completed = 0 AND due_date = ?) AS due_today,
    (SELECT COUNT(*) FROM memories) AS memories`).get(today) as { open_tasks: number; due_today: number; memories: number };
  return {
    openTasks: counts.open_tasks,
    dueToday: counts.due_today,
    memories: counts.memories,
    recentTasks: (database.prepare("SELECT * FROM tasks ORDER BY created_at DESC, id DESC LIMIT 4").all() as TaskRow[]).map(taskFromRow),
    recentMemories: (database.prepare("SELECT * FROM memories ORDER BY updated_at DESC, id DESC LIMIT 3").all() as MemoryRow[]).map(memoryFromRow),
  };
}

export function getUiPreferences() {
  const row = database.prepare("SELECT home_module_order, appearance_mode, ui_language, chinese_font, english_font, updated_at FROM ui_preferences WHERE id=1").get() as { home_module_order: string; appearance_mode: string; ui_language: string; chinese_font: string; english_font: string; updated_at: string };
  let order: unknown = [];
  try { order = JSON.parse(row.home_module_order); } catch { order = []; }
  return { homeModuleOrder: normalizeHomeModuleOrder(order), appearanceMode: normalizeAppearanceMode(row.appearance_mode), uiLanguage: normalizeUiLanguage(row.ui_language), chineseFont: normalizeChineseFont(row.chinese_font), englishFont: normalizeEnglishFont(row.english_font), updatedAt: row.updated_at };
}

export function updateHomeModuleOrder(order: HomeModuleId[]) {
  database.prepare("UPDATE ui_preferences SET home_module_order=?, updated_at=CURRENT_TIMESTAMP WHERE id=1").run(JSON.stringify(normalizeHomeModuleOrder(order)));
  return getUiPreferences();
}

export function updateAppearancePreferences(input: { appearanceMode: AppearanceMode; uiLanguage: UiLanguage; chineseFont: ChineseFont; englishFont: EnglishFont }) {
  database.prepare("UPDATE ui_preferences SET appearance_mode=?, ui_language=?, chinese_font=?, english_font=?, updated_at=CURRENT_TIMESTAMP WHERE id=1").run(input.appearanceMode, input.uiLanguage, input.chineseFont, englishFontStorageKey(input.englishFont));
  return getUiPreferences();
}

export function getAiSettings(): InternalAiSettings {
  return getAiRuntimeSettings(null);
}

export function getAiRuntimeSettings(modelConfigId: number | null = null): InternalAiSettings {
  const row = database.prepare("SELECT * FROM ai_settings WHERE id = 1").get() as AiSettingsRow;
  const model = (modelConfigId
    ? database.prepare("SELECT * FROM ai_model_configs WHERE id=?").get(modelConfigId)
    : database.prepare("SELECT * FROM ai_model_configs WHERE is_default=1").get()) as AiModelConfigRow | undefined;
  const provider = model ? database.prepare("SELECT * FROM ai_providers WHERE id=?").get(model.provider_id) as AiProviderRow | undefined : undefined;
  const apiKey = provider ? resolveAiApiKey({ ciphertext: provider.api_key_ciphertext, iv: provider.api_key_iv, authTag: provider.api_key_auth_tag }) : "";
  return {
    providerPreset: provider?.provider_type ?? row.provider_preset,
    providerName: provider?.name ?? row.provider_name,
    baseUrl: provider?.base_url ?? row.base_url,
    apiKey,
    hasApiKey: Boolean(apiKey),
    maskedApiKey: null,
    model: model?.model_id ?? row.model,
    enabled: Boolean(provider?.enabled && model?.enabled),
    providerId: provider?.id ?? null,
    modelConfigId: model?.id ?? null,
    temperature: row.temperature,
    systemPrompt: row.system_prompt,
    responseLength: row.response_length,
    initiative: row.initiative,
    allowSuggestions: Boolean(row.allow_suggestions),
    allowTeasing: Boolean(row.allow_teasing),
    includeTasks: Boolean(row.include_tasks),
    includeMemories: Boolean(row.include_memories),
    allowWriteActions: Boolean(row.allow_write_actions),
    userDisplayName: row.user_display_name,
    userAvatarType: row.user_avatar_type,
    userAvatarValue: row.user_avatar_value,
    assistantDisplayName: row.assistant_display_name,
    assistantAvatarType: row.assistant_avatar_type,
    assistantAvatarValue: row.assistant_avatar_value,
    showUserName: Boolean(row.show_user_name),
    showAssistantName: Boolean(row.show_assistant_name),
    showAvatars: Boolean(row.show_avatars),
    updatedAt: row.updated_at,
  };
}

export function updateAiSettings(input: AiSettingsInput) {
  database.prepare(`UPDATE ai_settings SET
    temperature = ?, system_prompt = ?, response_length = ?, initiative = ?, allow_suggestions = ?, allow_teasing = ?,
    include_tasks = ?, include_memories = ?, allow_write_actions = ?,
    user_display_name = ?, user_avatar_type = ?, user_avatar_value = ?, assistant_display_name = ?, assistant_avatar_type = ?, assistant_avatar_value = ?,
    show_user_name = ?, show_assistant_name = ?, show_avatars = ?, updated_at = CURRENT_TIMESTAMP
    WHERE id = 1`).run(
      input.temperature,
      input.systemPrompt,
      input.responseLength,
      input.initiative,
      Number(input.allowSuggestions),
      Number(input.allowTeasing),
      Number(input.includeTasks),
      Number(input.includeMemories),
      Number(input.allowWriteActions),
      input.userDisplayName,
      input.userAvatarType,
      input.userAvatarValue,
      input.assistantDisplayName,
      input.assistantAvatarType,
      input.assistantAvatarValue,
      Number(input.showUserName),
      Number(input.showAssistantName),
      Number(input.showAvatars),
    );
  return getAiSettings();
}

export function listAiProviders() {
  const models = (database.prepare("SELECT * FROM ai_model_configs ORDER BY is_default DESC, display_name, id").all() as AiModelConfigRow[]).map(aiModelFromRow);
  return (database.prepare("SELECT * FROM ai_providers ORDER BY enabled DESC, updated_at DESC, id").all() as AiProviderRow[])
    .map((row) => aiProviderFromRow(row, models.filter((model) => model.providerId === row.id)));
}

export function getAiProvider(id: number) {
  const row = database.prepare("SELECT * FROM ai_providers WHERE id=?").get(id) as AiProviderRow | undefined;
  if (!row) return null;
  const apiKey = resolveAiApiKey({ ciphertext: row.api_key_ciphertext, iv: row.api_key_iv, authTag: row.api_key_auth_tag });
  return { id: row.id, name: row.name, providerType: row.provider_type, baseUrl: row.base_url, enabled: Boolean(row.enabled), apiKey, createdAt: row.created_at, updatedAt: row.updated_at };
}

export function createAiProvider(input: AiProviderInput) {
  const encrypted = input.apiKey ? encryptAiApiKey(input.apiKey) : { ciphertext: null, iv: null, authTag: null };
  const result = database.prepare("INSERT INTO ai_providers(name,provider_type,base_url,api_key_ciphertext,api_key_iv,api_key_auth_tag,enabled) VALUES(?,?,?,?,?,?,?)")
    .run(input.name, input.providerType, input.baseUrl, encrypted.ciphertext, encrypted.iv, encrypted.authTag, Number(input.enabled));
  return listAiProviders().find((provider) => provider.id === Number(result.lastInsertRowid))!;
}

export function updateAiProvider(id: number, input: AiProviderInput) {
  const row = database.prepare("SELECT * FROM ai_providers WHERE id=?").get(id) as AiProviderRow | undefined;
  if (!row) return null;
  let encrypted = { ciphertext: row.api_key_ciphertext, iv: row.api_key_iv, authTag: row.api_key_auth_tag };
  if (input.clearApiKey) encrypted = { ciphertext: null, iv: null, authTag: null };
  else if (input.apiKey !== undefined) encrypted = encryptAiApiKey(input.apiKey);
  if (!input.enabled && database.prepare("SELECT 1 FROM ai_model_configs WHERE provider_id=? AND is_default=1").get(id)) throw new ConflictError("这个 Provider 正在承载全局默认模型，请先更换默认模型");
  database.prepare("UPDATE ai_providers SET name=?,provider_type=?,base_url=?,api_key_ciphertext=?,api_key_iv=?,api_key_auth_tag=?,enabled=?,updated_at=CURRENT_TIMESTAMP WHERE id=?")
    .run(input.name, input.providerType, input.baseUrl, encrypted.ciphertext, encrypted.iv, encrypted.authTag, Number(input.enabled), id);
  return listAiProviders().find((provider) => provider.id === id) ?? null;
}

function promoteDefaultModel() {
  if (database.prepare("SELECT 1 FROM ai_model_configs WHERE is_default=1").get()) return;
  const replacement = database.prepare("SELECT m.id FROM ai_model_configs m JOIN ai_providers p ON p.id=m.provider_id WHERE m.enabled=1 AND p.enabled=1 ORDER BY m.id LIMIT 1").get() as { id: number } | undefined;
  if (replacement) database.prepare("UPDATE ai_model_configs SET is_default=1,updated_at=CURRENT_TIMESTAMP WHERE id=?").run(replacement.id);
}

export function deleteAiProvider(id: number) {
  if (!database.prepare("SELECT 1 FROM ai_providers WHERE id=?").get(id)) return false;
  if (database.prepare("SELECT 1 FROM ai_model_configs WHERE provider_id=? AND is_default=1").get(id)) throw new ConflictError("这个 Provider 正在承载全局默认模型，请先把另一个模型设为默认");
  const usage = database.prepare("SELECT (SELECT COUNT(*) FROM chat_sessions WHERE provider_id=?) + (SELECT COUNT(*) FROM chat_messages WHERE provider_id=?) count").get(id, id) as { count: number };
  if (usage.count) throw new ConflictError(`这个 Provider 仍被 ${usage.count} 条会话或消息使用，不能删除；可以先停用`);
  database.prepare("DELETE FROM ai_providers WHERE id=?").run(id);
  promoteDefaultModel();
  return true;
}

export function createAiModelConfig(providerId: number, input: AiModelConfigInput) {
  const provider = database.prepare("SELECT enabled FROM ai_providers WHERE id=?").get(providerId) as { enabled: number } | undefined;
  if (!provider) throw new ConflictError("Provider 不存在");
  const hasDefault = Boolean(database.prepare("SELECT 1 FROM ai_model_configs WHERE is_default=1").get());
  const makeDefault = input.isDefault || (!hasDefault && input.enabled && Boolean(provider.enabled));
  database.exec("BEGIN IMMEDIATE");
  try {
    if (makeDefault) database.prepare("UPDATE ai_model_configs SET is_default=0").run();
    const result = database.prepare("INSERT INTO ai_model_configs(provider_id,model_id,display_name,enabled,is_default,capabilities) VALUES(?,?,?,?,?,?)")
      .run(providerId, input.modelId, input.displayName, Number(input.enabled), Number(makeDefault), JSON.stringify(input.capabilities));
    database.exec("COMMIT");
    return aiModelFromRow(database.prepare("SELECT * FROM ai_model_configs WHERE id=?").get(Number(result.lastInsertRowid)) as AiModelConfigRow);
  } catch (error) { database.exec("ROLLBACK"); throw error; }
}

export function updateAiModelConfig(id: number, input: AiModelConfigInput) {
  const current = database.prepare("SELECT * FROM ai_model_configs WHERE id=?").get(id) as AiModelConfigRow | undefined;
  if (!current) return null;
  if (current.is_default && (!input.isDefault || !input.enabled)) throw new ConflictError("请先把另一个已启用模型设为全局默认，再停用或取消当前默认模型");
  const provider = database.prepare("SELECT enabled FROM ai_providers WHERE id=?").get(current.provider_id) as { enabled: number };
  if (input.isDefault && (!input.enabled || !provider.enabled)) throw new ConflictError("只有已启用 Provider 下的已启用模型可以设为默认");
  database.exec("BEGIN IMMEDIATE");
  try {
    if (input.isDefault) database.prepare("UPDATE ai_model_configs SET is_default=0 WHERE id<>?").run(id);
    database.prepare("UPDATE ai_model_configs SET model_id=?,display_name=?,enabled=?,is_default=?,capabilities=?,updated_at=CURRENT_TIMESTAMP WHERE id=?")
      .run(input.modelId, input.displayName, Number(input.enabled), Number(input.isDefault), JSON.stringify(input.capabilities), id);
    database.exec("COMMIT");
  } catch (error) { database.exec("ROLLBACK"); throw error; }
  return aiModelFromRow(database.prepare("SELECT * FROM ai_model_configs WHERE id=?").get(id) as AiModelConfigRow);
}

export function deleteAiModelConfig(id: number) {
  const model = database.prepare("SELECT is_default FROM ai_model_configs WHERE id=?").get(id) as { is_default: number } | undefined;
  if (!model) return false;
  if (model.is_default) throw new ConflictError("这是全局默认模型，请先把另一个模型设为默认");
  const usage = database.prepare("SELECT (SELECT COUNT(*) FROM chat_sessions WHERE model_config_id=?) + (SELECT COUNT(*) FROM chat_messages WHERE model_config_id=?) count").get(id, id) as { count: number };
  if (usage.count) throw new ConflictError(`这个模型仍被 ${usage.count} 条会话或消息使用，不能删除；可以先停用`);
  database.prepare("DELETE FROM ai_model_configs WHERE id=?").run(id);
  promoteDefaultModel();
  return true;
}

export function updateChatPreferences(input: ChatPreferences) {
  database.prepare(`UPDATE ai_settings SET
    user_display_name=?, user_avatar_type=?, user_avatar_value=?, assistant_display_name=?, assistant_avatar_type=?, assistant_avatar_value=?,
    show_user_name=?, show_assistant_name=?, show_avatars=?, updated_at=STRFTIME('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=1`).run(
      input.userDisplayName, input.userAvatarType, input.userAvatarValue,
      input.assistantDisplayName, input.assistantAvatarType, input.assistantAvatarValue,
      Number(input.showUserName), Number(input.showAssistantName), Number(input.showAvatars),
    );
  return getAiSettings();
}

export function listChatSessions() {
  const rows = database.prepare(`SELECT s.*,
    COALESCE((SELECT content FROM chat_messages WHERE session_id = s.id ORDER BY id DESC LIMIT 1), '') AS preview,
    (SELECT COUNT(*) FROM chat_messages WHERE session_id = s.id) AS message_count,
    p.name AS provider_name, m.display_name AS model_display_name
    FROM chat_sessions s LEFT JOIN ai_providers p ON p.id=s.provider_id LEFT JOIN ai_model_configs m ON m.id=s.model_config_id
    ORDER BY s.updated_at DESC, s.id DESC`).all() as ChatSessionRow[];
  return rows.map(chatSessionFromRow);
}

export function getChatSession(id: number) {
  const row = database.prepare(`SELECT s.*,
    COALESCE((SELECT content FROM chat_messages WHERE session_id = s.id ORDER BY id DESC LIMIT 1), '') AS preview,
    (SELECT COUNT(*) FROM chat_messages WHERE session_id = s.id) AS message_count,
    p.name AS provider_name, m.display_name AS model_display_name
    FROM chat_sessions s LEFT JOIN ai_providers p ON p.id=s.provider_id LEFT JOIN ai_model_configs m ON m.id=s.model_config_id
    WHERE s.id = ?`).get(id) as ChatSessionRow | undefined;
  return row ? chatSessionFromRow(row) : null;
}

export function createChatSession(title = "New conversation", requestedModelConfigId?: number | null) {
  const model = (requestedModelConfigId
    ? database.prepare("SELECT * FROM ai_model_configs WHERE id=?").get(requestedModelConfigId)
    : database.prepare("SELECT * FROM ai_model_configs WHERE is_default=1").get()) as AiModelConfigRow | undefined;
  if (requestedModelConfigId && (!model || !model.enabled)) throw new ConflictError("选择的模型不存在或已停用");
  if (model) {
    const provider = database.prepare("SELECT enabled FROM ai_providers WHERE id=?").get(model.provider_id) as { enabled: number } | undefined;
    if (!provider?.enabled) throw new ConflictError("这个模型所属的 Provider 已停用");
  }
  const result = database.prepare("INSERT INTO chat_sessions(title,provider_id,model_config_id,model) VALUES (?,?,?,?)").run(title, model?.provider_id ?? null, model?.id ?? null, model?.model_id ?? null);
  return getChatSession(Number(result.lastInsertRowid))!;
}

export function updateChatSession(id: number, input: { title?: string; modelConfigId?: number | null }) {
  if (input.title !== undefined) database.prepare("UPDATE chat_sessions SET title=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").run(input.title, id);
  if (input.modelConfigId !== undefined) {
    const model = input.modelConfigId ? database.prepare("SELECT * FROM ai_model_configs WHERE id=?").get(input.modelConfigId) as AiModelConfigRow | undefined : undefined;
    if (!model || !model.enabled) throw new ConflictError("选择的模型不存在或已停用");
    const provider = database.prepare("SELECT enabled FROM ai_providers WHERE id=?").get(model.provider_id) as { enabled: number } | undefined;
    if (!provider?.enabled) throw new ConflictError("这个模型所属的 Provider 已停用");
    database.prepare("UPDATE chat_sessions SET provider_id=?,model_config_id=?,model=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").run(model.provider_id, model.id, model.model_id, id);
  }
  return getChatSession(id);
}

export function deleteChatSession(id: number) {
  return database.prepare("DELETE FROM chat_sessions WHERE id = ?").run(id).changes > 0;
}

export function listChatMessages(sessionId: number) {
  return (database.prepare("SELECT * FROM chat_messages WHERE session_id = ? ORDER BY id").all(sessionId) as ChatMessageRow[]).map(chatMessageFromRow);
}

export function addChatMessage(sessionId: number, role: ChatRole, content: string, model: string | null = null, providerId: number | null = null, modelConfigId: number | null = null) {
  const result = database.prepare("INSERT INTO chat_messages(session_id, role, content, model, provider_id, model_config_id) VALUES (?, ?, ?, ?, ?, ?)").run(sessionId, role, content, model, providerId, modelConfigId);
  database.prepare("UPDATE chat_sessions SET model = COALESCE(?, model), updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(model, sessionId);
  const row = database.prepare("SELECT * FROM chat_messages WHERE id = ?").get(Number(result.lastInsertRowid)) as ChatMessageRow;
  return chatMessageFromRow(row);
}

export function autoTitleChatSession(id: number, content: string) {
  const session = getChatSession(id);
  if (!session || session.messageCount > 1 || !["新对话", "New conversation"].includes(session.title)) return;
  const compact = content.replace(/\s+/g, " ").trim();
  const title = compact.length > 28 ? `${compact.slice(0, 28)}…` : compact;
  database.prepare("UPDATE chat_sessions SET title = ? WHERE id = ?").run(title, id);
}

function inboxFromRow(row: Record<string, unknown>): InboxItem {
  return { id: Number(row.id), content: String(row.content), status: row.status as InboxItem["status"], source: String(row.source), processedAt: row.processed_at ? String(row.processed_at) : null, convertedType: row.converted_type ? String(row.converted_type) : null, convertedId: row.converted_id === null ? null : Number(row.converted_id), createdAt: String(row.created_at), updatedAt: String(row.updated_at) };
}

export function listInbox(status: InboxItem["status"] | "all" = "inbox") {
  const statement = status === "all"
    ? database.prepare("SELECT * FROM inbox_items ORDER BY created_at DESC, id DESC")
    : database.prepare("SELECT * FROM inbox_items WHERE status = ? ORDER BY created_at DESC, id DESC");
  const rows = status === "all" ? statement.all() : statement.all(status);
  return (rows as Record<string, unknown>[]).map(inboxFromRow);
}
export function getInboxItem(id: number) { const row = database.prepare("SELECT * FROM inbox_items WHERE id = ?").get(id) as Record<string, unknown> | undefined; return row ? inboxFromRow(row) : null; }
export function createInboxItem(input: { content: string; source: string }) { const result = database.prepare("INSERT INTO inbox_items(content, source) VALUES (?, ?)").run(input.content, input.source); return getInboxItem(Number(result.lastInsertRowid))!; }
export function updateInboxItem(id: number, input: Record<string, unknown>) {
  const map: Record<string, string> = { content: "content", status: "status", processedAt: "processed_at", convertedType: "converted_type", convertedId: "converted_id" };
  const entries = Object.entries(map).filter(([key]) => input[key] !== undefined); if (!entries.length) return getInboxItem(id);
  database.prepare(`UPDATE inbox_items SET ${entries.map(([, column]) => `${column} = ?`).join(", ")}, updated_at = CURRENT_TIMESTAMP WHERE id = ?`).run(...entries.map(([key]) => input[key] as string | number | null), id);
  return getInboxItem(id);
}
export function deleteInboxItem(id: number) { return database.prepare("DELETE FROM inbox_items WHERE id = ?").run(id).changes > 0; }

function foodFromRow(row: Record<string, unknown>): FoodLog { return { mealDrink:row.meal_drink_json?JSON.parse(String(row.meal_drink_json)):null, foodPlaceIds:JSON.parse(String(row.food_place_ids??"[]")),foodPlaces:JSON.parse(String(row.food_places_json??"[]")),consumedWeightG:row.consumed_weight_g==null?null:Number(row.consumed_weight_g),  foodLibraryItems:JSON.parse(String(row.food_library_items ?? "[]")),foodKcalMode:(row.food_kcal_mode ?? "manual") as FoodLog["foodKcalMode"],foodLibraryId:row.food_library_id==null?null:Number(row.food_library_id), id: Number(row.id), occurredAt: String(row.occurred_at), occurredHasExplicitTime: row.occurred_has_explicit_time === undefined ? true : Boolean(row.occurred_has_explicit_time), mealType: row.meal_type as FoodLog["mealType"], title: String(row.title), description: String(row.description), scene: row.scene as FoodLog["scene"], rating: row.rating ? row.rating as FoodLog["rating"] : null, estimatedKcal: row.estimated_kcal === null ? null : Number(row.estimated_kcal), kcalMin: row.kcal_min === null ? null : Number(row.kcal_min), kcalMax: row.kcal_max === null ? null : Number(row.kcal_max), confidence: row.confidence as FoodLog["confidence"], imageUrl: row.image_url ? String(row.image_url) : null, attachmentId: row.attachment_id ? String(row.attachment_id) : null, foodPlaceId: row.food_place_id === null || row.food_place_id === undefined ? null : Number(row.food_place_id), foodDishId: row.food_dish_id === null || row.food_dish_id === undefined ? null : Number(row.food_dish_id), foodPlaceName: row.food_place_name ? String(row.food_place_name) : null, foodPlaceBranch: row.food_place_branch ? String(row.food_place_branch) : null, foodPlaceCity: row.food_place_city ? String(row.food_place_city) : null, foodPlaceLocation: mergePlaceAddress(String(row.food_place_address??""),String(row.food_place_location??"")) || null, foodDishName: row.food_dish_name ? String(row.food_dish_name) : null, foodDishIds: JSON.parse(String(row.food_dish_ids ?? "[]")), foodDishes: JSON.parse(String(row.food_dishes_json ?? "[]")), createdAt: String(row.created_at), updatedAt: String(row.updated_at) }; }
export function listFoodLogs(input: { query?: string; mealType?: string; from?: string; to?: string; foodPlaceId?:number; foodDishId?:number; limit?:number } = {}) {
  const conditions: string[] = [], values:Array<string|number> = [];
  if (input.query) { conditions.push("(fl.title LIKE ? OR fl.description LIKE ? OR fp.name LIKE ? OR EXISTS(SELECT 1 FROM json_each(fl.food_dish_ids) j JOIN food_dishes d ON d.id=j.value WHERE d.name LIKE ?))"); values.push(...Array(4).fill(`%${input.query}%`)); }
  if (input.mealType) { conditions.push("fl.meal_type = ?"); values.push(input.mealType); }
  if (input.from) { conditions.push("fl.occurred_at >= ?"); values.push(input.from); } if (input.to) { conditions.push("fl.occurred_at < ?"); values.push(input.to); }
  if(input.foodPlaceId){conditions.push("EXISTS(SELECT 1 FROM json_each(fl.food_place_ids) WHERE value=?)");values.push(input.foodPlaceId);}if(input.foodDishId){conditions.push("EXISTS(SELECT 1 FROM json_each(fl.food_dish_ids) WHERE value=?)");values.push(input.foodDishId);}
  const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
  const limit=Math.min(Math.max(input.limit??500,1),500);
  return (database.prepare(`SELECT fl.*,(SELECT json_object('id',dl.id,'name',COALESCE(NULLIF(dl.custom_name,''),dl.name),'consumedVolumeMl',dl.consumed_volume_ml,'estimatedKcal',dl.estimated_kcal) FROM drink_logs dl WHERE dl.id=fl.meal_drink_id) AS meal_drink_json,fp.name AS food_place_name,fp.branch AS food_place_branch,fp.city AS food_place_city,fp.location AS food_place_location,fp.address AS food_place_address,fd.name AS food_dish_name,(SELECT json_group_array(json_object('id',d.id,'name',d.name,'foodPlaceId',d.food_place_id,'foodLibraryId',d.food_library_id)) FROM json_each(fl.food_dish_ids) j JOIN food_dishes d ON d.id=j.value) AS food_dishes_json,(SELECT json_group_array(json_object('id',p.id,'name',p.name,'branch',p.branch,'city',p.city)) FROM food_places p WHERE p.id IN(SELECT value FROM json_each(fl.food_place_ids))) AS food_places_json FROM food_logs fl LEFT JOIN food_places fp ON fp.id=fl.food_place_id LEFT JOIN food_dishes fd ON fd.id=fl.food_dish_id ${where} ORDER BY fl.occurred_at DESC,fl.id DESC LIMIT ?`).all(...values,limit) as Record<string, unknown>[]).map(foodFromRow);
}
export function getFoodLog(id: number) { const row = database.prepare("SELECT fl.*,(SELECT json_object('id',dl.id,'name',COALESCE(NULLIF(dl.custom_name,''),dl.name),'consumedVolumeMl',dl.consumed_volume_ml,'estimatedKcal',dl.estimated_kcal) FROM drink_logs dl WHERE dl.id=fl.meal_drink_id) AS meal_drink_json,fp.name AS food_place_name,fp.branch AS food_place_branch,fp.city AS food_place_city,fp.location AS food_place_location,fp.address AS food_place_address,fd.name AS food_dish_name,(SELECT json_group_array(json_object('id',d.id,'name',d.name,'foodPlaceId',d.food_place_id,'foodLibraryId',d.food_library_id)) FROM json_each(fl.food_dish_ids) j JOIN food_dishes d ON d.id=j.value) AS food_dishes_json,(SELECT json_group_array(json_object('id',p.id,'name',p.name,'branch',p.branch,'city',p.city)) FROM food_places p WHERE p.id IN(SELECT value FROM json_each(fl.food_place_ids))) AS food_places_json FROM food_logs fl LEFT JOIN food_places fp ON fp.id=fl.food_place_id LEFT JOIN food_dishes fd ON fd.id=fl.food_dish_id WHERE fl.id=?").get(id) as Record<string, unknown> | undefined; return row ? foodFromRow(row) : null; }
export function createFoodWithDrink(input: NewFoodLog, drink: Parameters<typeof createDrinkLog>[0]) {
  database.exec("SAVEPOINT food_with_drink");
  try {
    const savedDrink=createDrinkLog({...drink,occurredAt:input.occurredAt,occurredHasExplicitTime:input.occurredHasExplicitTime??true});
    const food=createFoodLog(input);
    database.prepare("UPDATE food_logs SET meal_drink_id=? WHERE id=?").run(savedDrink.id,food.id);
    const linked=getFoodLog(food.id)!;
    database.exec("RELEASE food_with_drink");
    return linked;
  } catch(error) {
    database.exec("ROLLBACK TO food_with_drink; RELEASE food_with_drink");
    throw error;
  }
}
export function createFoodLog(input: NewFoodLog) {
  const result = database.prepare("INSERT INTO food_logs(occurred_has_explicit_time,occurred_at,meal_type,title,description,scene,rating,estimated_kcal,kcal_min,kcal_max,confidence,image_url,attachment_id,food_place_id,food_dish_id,food_dish_ids,food_library_id,food_library_items,food_kcal_mode,consumed_weight_g) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)").run(Number(input.occurredHasExplicitTime??true),input.occurredAt,input.mealType,input.title,input.description,input.scene,input.rating,input.estimatedKcal,input.kcalMin,input.kcalMax,input.confidence,input.imageUrl,input.attachmentId,input.foodPlaceId??null,(input.foodDishIds??(input.foodDishId?[input.foodDishId]:[]))[0]??null,JSON.stringify(input.foodDishIds??(input.foodDishId?[input.foodDishId]:[])),input.foodLibraryId??null,JSON.stringify(input.foodLibraryItems??[]),input.foodKcalMode??"manual",input.consumedWeightG??null); return getFoodLog(Number(result.lastInsertRowid))!;
}
export function updateFoodLog(id: number, input: Record<string, unknown>) { if(input.foodLibraryItems!==undefined)input={...input,foodLibraryItems:JSON.stringify(input.foodLibraryItems)}; if(input.foodDishIds!==undefined){input={...input,foodDishId:(input.foodDishIds as number[])[0]??null,foodDishIds:JSON.stringify(input.foodDishIds)};} else if(input.foodDishId!==undefined){input={...input,foodDishIds:JSON.stringify(input.foodDishId?[input.foodDishId]:[])};} const map: Record<string,string>={occurredHasExplicitTime:"occurred_has_explicit_time",occurredAt:"occurred_at",mealType:"meal_type",title:"title",description:"description",scene:"scene",rating:"rating",estimatedKcal:"estimated_kcal",kcalMin:"kcal_min",kcalMax:"kcal_max",confidence:"confidence",imageUrl:"image_url",attachmentId:"attachment_id",foodPlaceId:"food_place_id",foodDishId:"food_dish_id",foodDishIds:"food_dish_ids",foodLibraryId:"food_library_id",foodLibraryItems:"food_library_items",foodKcalMode:"food_kcal_mode",consumedWeightG:"consumed_weight_g"}; const entries=Object.entries(map).filter(([key])=>input[key]!==undefined); if(!entries.length)return getFoodLog(id); database.prepare(`UPDATE food_logs SET ${entries.map(([,column])=>`${column} = ?`).join(", ")}, updated_at=CURRENT_TIMESTAMP WHERE id=?`).run(...entries.map(([key])=>(key==="occurredHasExplicitTime")?Number(input[key]):input[key] as string|number|null),id); return getFoodLog(id); }
export function deleteFoodLog(id:number){return database.prepare("DELETE FROM food_logs WHERE id=?").run(id).changes>0;}

if(!database.prepare("SELECT 1 FROM migrations WHERE version=135").get()) database.exec(`BEGIN;
  ALTER TABLE food_library ADD COLUMN default_quantity_unit TEXT CHECK(default_quantity_unit IN ('g','ml','serving'));
  INSERT INTO migrations(version) VALUES(135); COMMIT;`);

function libraryFromRow(row:Record<string,unknown>):FoodLibraryItem{return{...(row.drink_variants?{drinkVariants:JSON.parse(String(row.drink_variants))}:{}),id:Number(row.id),name:String(row.name),brand:String(row.brand),foodPlaceId:row.food_place_id==null?null:Number(row.food_place_id),category:row.category as FoodLibraryItem["category"],drinkType:(row.drink_type??null) as FoodLibraryItem["drinkType"],defaultPortion:String(row.default_portion),defaultQuantityUnit:(row.default_quantity_unit??null) as FoodLibraryItem["defaultQuantityUnit"],referenceType:row.reference_type as FoodLibraryItem["referenceType"],referenceEnergyKj:row.reference_energy_kj===null?null:Number(row.reference_energy_kj),referenceKcal:row.reference_kcal===null?null:Number(row.reference_kcal),servingWeight:row.serving_weight===null?null:Number(row.serving_weight),servingKcal:row.serving_kcal===null?null:Number(row.serving_kcal),dataSource:row.data_source as FoodLibraryItem["dataSource"],notes:String(row.notes),archivedAt:row.archived_at?String(row.archived_at):null,updatedAt:String(row.updated_at)};}
export function searchFoodLibrary(query="",brand="",options:FoodLibrarySearchOptions={}){const conditions:string[]=["archived_at IS NULL"],values:string[]=[];const keyword=query.trim();if(keyword){conditions.push("(name LIKE ? OR brand LIKE ?)");values.push(`%${keyword}%`,`%${keyword}%`);}if(options.name){conditions.push("name LIKE ?");values.push(`%${options.name}%`);}if(brand){conditions.push("brand = ?");values.push(brand);}if(options.category){conditions.push("category = ?");values.push(options.category);}if(options.foodPlaceId!==undefined){conditions.push("food_place_id = ?");values.push(String(options.foodPlaceId));}const limit=Math.min(Math.max(options.limit??100,1),100);return(database.prepare(`SELECT * FROM food_library WHERE ${conditions.join(" AND ")} ORDER BY CASE WHEN brand='' THEN 1 ELSE 0 END, updated_at DESC LIMIT ?`).all(...values,limit) as Record<string,unknown>[]).map(libraryFromRow);}
export function getFoodLibraryItem(id:number){const row=database.prepare("SELECT * FROM food_library WHERE id=?").get(id) as Record<string,unknown>|undefined;return row?libraryFromRow(row):null;}
export function upsertFoodLibraryItem(input:Omit<FoodLibraryItem,"id"|"archivedAt"|"updatedAt">){database.prepare(`INSERT INTO food_library(name,brand,category,default_portion,reference_type,reference_energy_kj,reference_kcal,serving_weight,serving_kcal,data_source,notes,drink_type,food_place_id,default_quantity_unit,drink_variants) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(name,brand) DO UPDATE SET drink_variants=COALESCE(excluded.drink_variants,food_library.drink_variants),category=excluded.category,default_portion=excluded.default_portion,reference_type=excluded.reference_type,reference_energy_kj=excluded.reference_energy_kj,reference_kcal=excluded.reference_kcal,serving_weight=excluded.serving_weight,serving_kcal=excluded.serving_kcal,data_source=excluded.data_source,notes=excluded.notes,drink_type=excluded.drink_type,food_place_id=excluded.food_place_id,default_quantity_unit=CASE WHEN ? THEN excluded.default_quantity_unit ELSE food_library.default_quantity_unit END,archived_at=NULL,updated_at=CURRENT_TIMESTAMP`).run(input.name,input.brand,input.category,input.defaultPortion,input.referenceType,input.referenceEnergyKj,input.referenceKcal,input.servingWeight,input.servingKcal,input.dataSource,input.notes,input.drinkType??null,input.foodPlaceId??null,input.defaultQuantityUnit??null,JSON.stringify(input.drinkVariants)??null,Number(input.defaultQuantityUnit!==undefined));return libraryFromRow(database.prepare("SELECT * FROM food_library WHERE name=? AND brand=?").get(input.name,input.brand) as Record<string,unknown>);}
export function updateFoodLibraryItem(id:number,input:Omit<FoodLibraryItem,"id"|"archivedAt"|"updatedAt">){const result=database.prepare(`UPDATE food_library SET name=?,brand=?,category=?,default_portion=?,reference_type=?,reference_energy_kj=?,reference_kcal=?,serving_weight=?,serving_kcal=?,data_source=?,notes=?,drink_type=?,food_place_id=?,default_quantity_unit=?,drink_variants=COALESCE(?,drink_variants),updated_at=CURRENT_TIMESTAMP WHERE id=? AND archived_at IS NULL`).run(input.name,input.brand,input.category,input.defaultPortion,input.referenceType,input.referenceEnergyKj,input.referenceKcal,input.servingWeight,input.servingKcal,input.dataSource,input.notes,input.drinkType??null,input.foodPlaceId??null,input.defaultQuantityUnit??null,JSON.stringify(input.drinkVariants)??null,id);return result.changes?getFoodLibraryItem(id):null;}
export function removeFoodLibraryItem(id:number){if(!getFoodLibraryItem(id))return null;const references=Number((database.prepare("SELECT (SELECT COUNT(*) FROM drink_logs WHERE food_library_id=?)+(SELECT COUNT(*) FROM food_logs f WHERE food_library_id=? OR EXISTS(SELECT 1 FROM json_each(f.food_library_items) s WHERE json_extract(s.value,'$.foodLibraryId')=?))+(SELECT COUNT(*) FROM food_dishes WHERE food_library_id=?) AS count").get(id,id,id,id) as {count:number}).count);if(references>0){database.prepare("UPDATE food_library SET archived_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=?").run(id);return{id,action:"archived" as const};}database.prepare("DELETE FROM food_library WHERE id=?").run(id);return{id,action:"deleted" as const};}

function foodPlaceFromRow(row:Record<string,unknown>):FoodPlace{return{kind:(row.kind??"restaurant") as FoodPlace["kind"],scope:(row.scope??"branch") as FoodPlace["scope"],address:String(row.address??""),frequency:Number(row.visit_count??0),serviceType:(row.service_type??"food") as FoodPlace["serviceType"],drinkMenuCount:Number(row.drink_menu_count??0),id:Number(row.id),name:String(row.name),branch:String(row.branch??""),city:String(row.city??""),location:String(row.location??""),category:String(row.category??""),rating:row.rating as FoodPlace["rating"],status:row.status as FoodPlace["status"],notes:String(row.notes??""),archivedAt:row.archived_at?String(row.archived_at):null,dishCount:Number(row.dish_count??0),foodVisitCount:Number(row.food_visit_count??0),drinkVisitCount:Number(row.drink_visit_count??0),visitCount:Number(row.visit_count??0),lastVisitedAt:row.last_visited_at?String(row.last_visited_at):null,createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}
const foodPlaceSelect=`SELECT fp.*,COUNT(DISTINCT CASE WHEN fd.archived_at IS NULL AND fd.kind='food' THEN fd.id END) AS dish_count,COUNT(DISTINCT CASE WHEN fd.archived_at IS NULL AND fd.kind='drink' THEN fd.id END) AS drink_menu_count,COUNT(DISTINCT fl.id) AS food_visit_count,(SELECT COUNT(*) FROM drink_logs dl WHERE dl.food_place_id=fp.id) AS drink_visit_count,COUNT(DISTINCT fl.id)+(SELECT COUNT(*) FROM drink_logs dl WHERE dl.food_place_id=fp.id) AS visit_count,NULLIF(MAX(COALESCE(MAX(fl.occurred_at),''),COALESCE((SELECT MAX(dl.occurred_at) FROM drink_logs dl WHERE dl.food_place_id=fp.id),'')),'') AS last_visited_at FROM food_places fp LEFT JOIN food_dishes fd ON fd.food_place_id=fp.id LEFT JOIN food_logs fl ON EXISTS(SELECT 1 FROM json_each(fl.food_place_ids) WHERE value=fp.id)`;
export function listFoodPlaces(query="",options:FoodPlaceSearchOptions={}){const conditions=["fp.user_id='local'"];const values:Array<string|number>=[];if(!options.includeArchived)conditions.push("fp.archived_at IS NULL");if(query.trim()){conditions.push("(fp.name LIKE ? OR fp.branch LIKE ? OR fp.city LIKE ? OR fp.location LIKE ? OR fp.address LIKE ? OR fp.category LIKE ? OR fp.notes LIKE ?)");values.push(...Array(7).fill(`%${query.trim()}%`));}if(options.purpose){conditions.push("fp.service_type IN (?,'both')");values.push(options.purpose);}if(options.kind){conditions.push("fp.kind=?");values.push(options.kind);}if(options.scope){conditions.push("fp.scope=?");values.push(options.scope);}if(options.serviceType){conditions.push("fp.service_type=?");values.push(options.serviceType);}if(options.city){conditions.push("fp.city=?");values.push(options.city);}if(options.rating==="unrated")conditions.push("fp.rating IS NULL");else if(options.rating){conditions.push("fp.rating=?");values.push(options.rating);}if(options.status){conditions.push("fp.status=?");values.push(options.status);}if(options.category){conditions.push("fp.category=?");values.push(options.category);}const limit=Math.min(Math.max(options.limit??100,1),200);return(database.prepare(`${foodPlaceSelect} WHERE ${conditions.join(" AND ")} GROUP BY fp.id ORDER BY CASE fp.status WHEN 'frequent' THEN 0 WHEN 'occasional' THEN 1 WHEN 'paused' THEN 2 WHEN 'avoid' THEN 3 ELSE 4 END,COALESCE(last_visited_at,fp.updated_at) DESC,fp.id DESC LIMIT ?`).all(...values,limit) as Record<string,unknown>[]).map(foodPlaceFromRow);}
export function getFoodPlace(id:number){const row=database.prepare(`${foodPlaceSelect} WHERE fp.id=? AND fp.user_id='local' GROUP BY fp.id`).get(id) as Record<string,unknown>|undefined;return row?foodPlaceFromRow(row):null;}
export function createFoodPlace(input:NewFoodPlace){const result=database.prepare("INSERT INTO food_places(user_id,name,branch,city,location,category,rating,status,notes,service_type,kind,scope,address) VALUES('local',?,?,?,?,?,?,?,?,?,?,?,?)").run(input.name,input.branch,input.city,input.location,input.category,input.rating,input.status,input.notes,input.serviceType??"food",input.kind??(input.serviceType==="drink"?"drink":"restaurant"),input.scope??(input.kind==="homemade"?"virtual":input.kind==="drink"||input.kind==="retail"||input.serviceType==="drink"?"brand":"branch"),input.address??"");return getFoodPlace(Number(result.lastInsertRowid))!;}
export function updateFoodPlace(id:number,input:Partial<NewFoodPlace>){const map:Record<string,string>={kind:"kind",scope:"scope",address:"address",serviceType:"service_type",name:"name",branch:"branch",city:"city",location:"location",category:"category",rating:"rating",status:"status",notes:"notes"};const entries=Object.entries(map).filter(([key])=>input[key as keyof NewFoodPlace]!==undefined);if(!entries.length)return getFoodPlace(id);const result=database.prepare(`UPDATE food_places SET ${entries.map(([,column])=>`${column}=?`).join(",")},updated_at=CURRENT_TIMESTAMP WHERE id=? AND user_id='local'`).run(...entries.map(([key])=>input[key as keyof NewFoodPlace] as string|null),id);return result.changes?getFoodPlace(id):null;}
export function getPlaceLibraryItems(id:number){
  const rows=database.prepare(`SELECT lib.*,COUNT(*) AS record_count,MAX(records.occurred_at) AS last_recorded_at FROM (
    SELECT json_extract(s.value,'$.foodLibraryId') AS food_library_id,f.occurred_at FROM food_logs f,json_each(f.food_library_items) s WHERE COALESCE(json_extract(s.value,'$.item.foodPlaceId'),f.food_place_id)=?
    UNION ALL SELECT food_library_id,occurred_at FROM food_logs WHERE food_place_id=? AND food_library_id IS NOT NULL AND json_array_length(food_library_items)=0
    UNION ALL SELECT food_library_id,occurred_at FROM drink_logs WHERE food_place_id=? AND food_library_id IS NOT NULL
  ) records JOIN food_library lib ON lib.id=records.food_library_id GROUP BY lib.id ORDER BY last_recorded_at DESC,lib.id DESC`).all(id,id,id) as Record<string,unknown>[];
  return rows.map(row=>({item:libraryFromRow(row),recordCount:Number(row.record_count),lastRecordedAt:row.last_recorded_at?String(row.last_recorded_at):null}));
}
export function removeFoodPlace(id:number){if(!getFoodPlace(id))return null;const references=Number((database.prepare("SELECT (SELECT COUNT(*) FROM food_logs WHERE EXISTS(SELECT 1 FROM json_each(food_place_ids) WHERE value=?))+(SELECT COUNT(*) FROM drink_logs WHERE food_place_id=?)+(SELECT COUNT(*) FROM food_library WHERE food_place_id=?) AS count").get(id,id,id) as {count:number}).count);if(references){database.prepare("UPDATE food_places SET status='closed',archived_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=?").run(id);return{id,action:"archived" as const};}database.prepare("DELETE FROM food_places WHERE id=?").run(id);return{id,action:"deleted" as const};}

function foodDishFromRow(row:Record<string,unknown>):FoodDish{return{foodLibraryId:row.food_library_id==null?null:Number(row.food_library_id),kind:(row.kind??"food") as FoodDish["kind"],drinkType:(row.drink_type??null) as FoodDish["drinkType"],id:Number(row.id),foodPlaceId:Number(row.food_place_id),name:String(row.name),category:String(row.category??""),rating:row.rating as FoodDish["rating"],recommended:Boolean(row.recommended),notes:String(row.notes??""),archivedAt:row.archived_at?String(row.archived_at):null,eatCount:Number(row.eat_count??0),lastEatenAt:row.last_eaten_at?String(row.last_eaten_at):null,createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}
const foodDishSelect=`SELECT fd.*,COUNT(fl.id)+(SELECT COUNT(*) FROM drink_logs dl WHERE dl.drink_menu_id=fd.id) AS eat_count,NULLIF(MAX(COALESCE(MAX(fl.occurred_at),''),COALESCE((SELECT MAX(dl.occurred_at) FROM drink_logs dl WHERE dl.drink_menu_id=fd.id),'')),'') AS last_eaten_at FROM food_dishes fd LEFT JOIN food_logs fl ON EXISTS(SELECT 1 FROM json_each(fl.food_dish_ids) WHERE value=fd.id)`;
export function listFoodDishes(query="",options:FoodDishSearchOptions={}){
  const conditions=["fd.user_id='local'"];const values:Array<string|number>=[];
  if(!options.includeArchived)conditions.push("fd.archived_at IS NULL");
  if(query.trim()){conditions.push("(fd.name LIKE ? OR fd.category LIKE ? OR fd.notes LIKE ?)");values.push(...Array(3).fill(`%${query.trim()}%`));}
  if(options.kind){conditions.push("fd.kind=?");values.push(options.kind);}if(options.foodPlaceId){conditions.push("fd.food_place_id=?");values.push(options.foodPlaceId);}
  if(options.recommended!==undefined){conditions.push("fd.recommended=?");values.push(Number(options.recommended));}
  if(options.rating!==undefined){if(options.rating===null)conditions.push("fd.rating IS NULL");else{conditions.push("fd.rating=?");values.push(options.rating);}}
  const limit=Math.min(Math.max(options.limit??100,1),200);
  return(database.prepare(`${foodDishSelect} WHERE ${conditions.join(" AND ")} GROUP BY fd.id ORDER BY fd.recommended DESC,CASE fd.rating WHEN 'love' THEN 0 WHEN 'good' THEN 1 WHEN 'neutral' THEN 2 WHEN 'dislike' THEN 3 ELSE 4 END,fd.updated_at DESC,fd.id DESC LIMIT ?`).all(...values,limit) as Record<string,unknown>[]).map(foodDishFromRow);
}
export function getFoodDish(id:number){const row=database.prepare(`${foodDishSelect} WHERE fd.id=? AND fd.user_id='local' GROUP BY fd.id`).get(id) as Record<string,unknown>|undefined;return row?foodDishFromRow(row):null;}
export function createFoodDish(input:NewFoodDish){const result=database.prepare("INSERT INTO food_dishes(user_id,food_place_id,name,category,rating,recommended,notes,kind,drink_type,food_library_id) VALUES('local',?,?,?,?,?,?,?,?,?)").run(input.foodPlaceId,input.name,input.category,input.rating,Number(input.recommended),input.notes,input.kind??"food",input.drinkType??null,input.foodLibraryId??null);return getFoodDish(Number(result.lastInsertRowid))!;}
export function updateFoodDish(id:number,input:Partial<NewFoodDish>){const map:Record<string,string>={kind:"kind",foodLibraryId:"food_library_id",drinkType:"drink_type",foodPlaceId:"food_place_id",name:"name",category:"category",rating:"rating",recommended:"recommended",notes:"notes"};const entries=Object.entries(map).filter(([key])=>input[key as keyof NewFoodDish]!==undefined);if(!entries.length)return getFoodDish(id);const value=(key:string)=>key==="recommended"?Number(input.recommended):input[key as keyof NewFoodDish] as string|number|null;const result=database.prepare(`UPDATE food_dishes SET ${entries.map(([,column])=>`${column}=?`).join(",")},updated_at=CURRENT_TIMESTAMP WHERE id=? AND user_id='local'`).run(...entries.map(([key])=>value(key)),id);return result.changes?getFoodDish(id):null;}
export function removeFoodDish(id:number){if(!getFoodDish(id))return null;const references=Number((database.prepare("SELECT (SELECT COUNT(*) FROM food_logs WHERE EXISTS(SELECT 1 FROM json_each(food_dish_ids) WHERE value=?))+(SELECT COUNT(*) FROM drink_logs WHERE drink_menu_id=?) AS count").get(id,id) as {count:number}).count);if(references){database.prepare("UPDATE food_dishes SET archived_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=?").run(id);return{id,action:"archived" as const};}database.prepare("DELETE FROM food_dishes WHERE id=?").run(id);return{id,action:"deleted" as const};}
function healthDetailsFromRow(value: unknown): HealthRecord["details"] { let parsed: unknown; try { parsed = typeof value === "string" ? JSON.parse(value) : value; } catch { return {}; } if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {}; return Object.fromEntries(Object.entries(parsed).filter(([, item]) => item === null || typeof item === "string" || typeof item === "number" || typeof item === "boolean")); }
function healthRecordFromRow(row:Record<string,unknown>):HealthRecord{return { ...readEpisode(row.details), id:Number(row.id),occurredAt:String(row.occurred_at),occurredHasExplicitTime:row.occurred_has_explicit_time===undefined?true:Boolean(row.occurred_has_explicit_time),type:row.type as HealthRecord["type"],title:String(row.title),summary:String(row.summary??""),status:row.status as HealthRecord["status"],startedAt:row.started_at?String(row.started_at):null,startedHasExplicitTime:row.started_has_explicit_time===undefined?true:Boolean(row.started_has_explicit_time),endedAt:row.ended_at?String(row.ended_at):null,endedHasExplicitTime:row.ended_has_explicit_time===undefined?true:Boolean(row.ended_has_explicit_time),details:healthDetailsFromRow(row.details),createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}
export function listHealthRecords(input:HealthRecordListInput={}){const conditions:string[]=["user_id = 'local'"],values:(string|number)[]=[];if(input.status){conditions.push("status = ?");values.push(input.status);}if(input.type){conditions.push("type = ?");values.push(input.type);}if(input.from){conditions.push("occurred_at >= ?");values.push(input.from);}if(input.to){conditions.push("occurred_at < ?");values.push(input.to);}if(input.followUpsFrom){conditions.push("json_extract(details,'$.__eoEpisode.lastAt') >= ?");values.push(input.followUpsFrom);}const limit=Math.min(Math.max(input.limit??100,1),100);return(database.prepare(`SELECT * FROM health_records WHERE ${conditions.join(" AND ")} ORDER BY occurred_at DESC,id DESC LIMIT ? OFFSET ?`).all(...values,limit,input.offset??0) as Record<string,unknown>[]).map(healthRecordFromRow);}
export function getHealthRecord(id:number){const row=database.prepare("SELECT * FROM health_records WHERE id=? AND user_id='local'").get(id) as Record<string,unknown>|undefined;return row?healthRecordFromRow(row):null;}
export function createHealthRecord(input:NewHealthRecord){const result=database.prepare("INSERT INTO health_records(user_id,occurred_at,occurred_has_explicit_time,type,title,summary,status,started_at,started_has_explicit_time,ended_at,ended_has_explicit_time,details) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)").run("local",input.occurredAt,Number(input.occurredHasExplicitTime),input.type,input.title,input.summary,input.status,input.startedAt,Number(input.startedHasExplicitTime),input.endedAt,Number(input.endedHasExplicitTime),JSON.stringify(input.details));return getHealthRecord(Number(result.lastInsertRowid))!;}
export function updateHealthRecord(id:number,input:Record<string,unknown>){const map:Record<string,string>={occurredAt:"occurred_at",occurredHasExplicitTime:"occurred_has_explicit_time",type:"type",title:"title",summary:"summary",status:"status",startedAt:"started_at",startedHasExplicitTime:"started_has_explicit_time",endedAt:"ended_at",endedHasExplicitTime:"ended_has_explicit_time",details:"details"};const entries=Object.entries(map).filter(([key])=>input[key]!==undefined);if(!entries.length)return getHealthRecord(id);const value=(key:string)=>key==="details"?JSON.stringify(input[key]):key.endsWith("HasExplicitTime")?Number(input[key]):input[key] as string|null;const version = input.expectedVersion;
  const result = database.prepare(`UPDATE health_records SET ${entries.map(([,column])=>`${column}=?`).join(",")},
    updated_at=strftime('%Y-%m-%dT%H:%M:%fZ',max(julianday('now'),julianday(updated_at)+0.001/86400))
    WHERE id=? AND user_id='local' ${version ? "AND updated_at=?" : ""}`)
    .run(...entries.map(([key])=>value(key)),id,...(version?[String(version)]:[]));
  if (!result.changes && version) throw new ConflictError("记录已变更，请刷新后重试");
  return result.changes ? getHealthRecord(id) : null;
}
export function deleteHealthRecord(id:number){return database.prepare("DELETE FROM health_records WHERE id=? AND user_id='local'").run(id).changes>0;}

function trainingLogFromRow(row:Record<string,unknown>):TrainingLog{let bodyParts:unknown=[];try{bodyParts=JSON.parse(String(row.body_parts??"[]"));}catch{}return{id:Number(row.id),occurredAt:String(row.occurred_at),occurredHasExplicitTime:Boolean(row.occurred_has_explicit_time),trainingType:row.training_type as TrainingLog["trainingType"],bodyParts:Array.isArray(bodyParts)?bodyParts.map(String) as TrainingLog["bodyParts"]:[],teacher:String(row.teacher??""),course:String(row.course??""),durationMinutes:row.duration_minutes===null?null:Number(row.duration_minutes),notes:String(row.notes??""),planCompleted:Boolean(row.plan_completion_key),...(row.session_details?{sessionDetails:JSON.parse(String(row.session_details))}:{}),trainingContent:String(row.training_content??""),workout:row.workout?JSON.parse(String(row.workout)):null,workoutDeleted:Boolean(row.workout_deleted),detailsCompletedAt:row.details_completed_at?String(row.details_completed_at):null,createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}
export function listTrainingLogs(input:TrainingLogListInput={}){const conditions:string[]=["user_id='local'","workout_deleted=0"],values:Array<string|number>=[];if(input.pendingDetails)conditions.push("workout IS NOT NULL AND details_completed_at IS NULL");if(input.workoutSourceIds){conditions.push("EXISTS (SELECT 1 FROM json_each(training_logs.session_details,'$.workoutLogIds') WHERE value IN (SELECT value FROM json_each(?)))");values.push(JSON.stringify(input.workoutSourceIds));}if(input.afterId!==undefined){conditions.push("id>?");values.push(input.afterId);}if(input.from){conditions.push("occurred_at>=?");values.push(input.from);}if(input.to){conditions.push("occurred_at<?");values.push(input.to);}const limit=Math.min(Math.max(input.limit??100,1),100);return(database.prepare(`SELECT * FROM training_logs WHERE ${conditions.join(" AND ")} ORDER BY ${input.afterId === undefined ? "occurred_at DESC,id DESC" : "id ASC"} LIMIT ?`).all(...values,limit) as Record<string,unknown>[]).map(trainingLogFromRow);}
export function getTrainingLog(id:number){const row=database.prepare("SELECT * FROM training_logs WHERE id=? AND user_id='local'").get(id) as Record<string,unknown>|undefined;return row?trainingLogFromRow(row):null;}
function insertTrainingLog(input:NewTrainingLog){const result=database.prepare("INSERT INTO training_logs(user_id,occurred_at,occurred_has_explicit_time,training_type,body_parts,teacher,course,duration_minutes,notes,session_details,training_content) VALUES('local',?,?,?,?,?,?,?,?,?,?)").run(input.occurredAt,Number(input.occurredHasExplicitTime),input.trainingType,JSON.stringify(input.bodyParts),input.teacher,input.course,input.durationMinutes,input.notes,input.sessionDetails?JSON.stringify(input.sessionDetails):null,input.trainingContent??"");return getTrainingLog(Number(result.lastInsertRowid))!;}
function assertTrainingWorkoutLinks(ids: number[], completingPlan: boolean) {
  for (const id of ids) {
    const source = getTrainingLog(id);
    if (!source?.workout || source.workoutDeleted) throw new ConflictError("Workout 已删除或不可用，请刷新后重试。");
    if (completingPlan && (source.planCompleted || database.prepare(`SELECT 1 FROM training_logs AS log, json_each(log.session_details,'$.workoutLogIds') AS link WHERE log.user_id='local' AND log.plan_completion_key IS NOT NULL AND link.value=? LIMIT 1`).get(id))) {
      throw new ConflictError("所选运动已用于完成训练计划，请选择其他运动。");
    }
  }
}
export function createTrainingLog(input: NewTrainingLog) {
  const ids = input.sessionDetails?.workoutLogIds;
  if (!ids?.length) return insertTrainingLog(input);
  database.exec("BEGIN IMMEDIATE");
  try {
    assertTrainingWorkoutLinks(ids, false);
    const log = insertTrainingLog(input);
    database.exec("COMMIT");
    return log;
  } catch (error) {
    database.exec("ROLLBACK");
    throw error;
  }
}
export function updateTrainingLog(id:number,input:TrainingLogPatch){const existing=getTrainingLog(id);if(existing?.workout){if(existing.workoutDeleted)throw new Error("Workout was deleted in Apple Health");if(["occurredAt","occurredHasExplicitTime","trainingType","durationMinutes"].some(key=>input[key as keyof TrainingLogPatch]!==undefined))throw new Error("Workout source is read only");}const map:Record<keyof NewTrainingLog,string>={occurredAt:"occurred_at",occurredHasExplicitTime:"occurred_has_explicit_time",trainingType:"training_type",bodyParts:"body_parts",teacher:"teacher",course:"course",durationMinutes:"duration_minutes",notes:"notes",trainingContent:"training_content",sessionDetails:"session_details"};const entries=Object.entries(map).filter(([key])=>input[key as keyof TrainingLogPatch]!==undefined);if(!entries.length)return getTrainingLog(id);const value=(key:string):string|number|null=>key==="sessionDetails"?(input.sessionDetails?JSON.stringify(input.sessionDetails):null):key==="bodyParts"?JSON.stringify(input.bodyParts):key==="occurredHasExplicitTime"?Number(input.occurredHasExplicitTime):input[key as keyof TrainingLogPatch] as string|number|null;const result=database.prepare(`UPDATE training_logs SET ${entries.map(([,column])=>`${column}=?`).join(",")},details_completed_at=CASE WHEN workout IS NOT NULL THEN CURRENT_TIMESTAMP ELSE details_completed_at END,updated_at=CURRENT_TIMESTAMP WHERE id=? AND user_id='local'`).run(...entries.map(([key])=>value(key)),id);return result.changes?getTrainingLog(id):null;}
export function deleteTrainingLog(id:number){if(getTrainingLog(id)?.workout)throw new Error("Delete this workout in Apple Health");return database.prepare("DELETE FROM training_logs WHERE id=? AND user_id='local'").run(id).changes>0;}
function weightRecordFromRow(row:Record<string,unknown>):WeightRecord{return{id:Number(row.id),occurredAt:String(row.occurred_at),occurredHasExplicitTime:Boolean(row.occurred_has_explicit_time),weightKg:Number(row.weight_kg),source:row.source as WeightRecord["source"],healthKitSampleId:row.healthkit_sample_id?String(row.healthkit_sample_id):null,healthKitSourceBundle:row.healthkit_source_bundle?String(row.healthkit_source_bundle):null,healthKitSourceName:row.healthkit_source_name?String(row.healthkit_source_name):null,healthKitSyncIdentifier:row.healthkit_sync_identifier?String(row.healthkit_sync_identifier):null,healthKitSyncVersion:Number(row.healthkit_sync_version??1),createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}
export function listWeightRecords(input:import("./repositories/types").WeightRecordListInput={}){const conditions=["user_id='local'"];const values:Array<string|number>=[];if(input.from){conditions.push("occurred_at>=?");values.push(input.from);}if(input.to){conditions.push("occurred_at<?");values.push(input.to);}const limit=Math.min(Math.max(input.limit??100,1),2000);return(database.prepare(`SELECT * FROM weight_records WHERE ${conditions.join(" AND ")} ORDER BY occurred_at DESC,id DESC LIMIT ?`).all(...values,limit) as Record<string,unknown>[]).map(weightRecordFromRow);}
export function getWeightRecord(id:number){const row=database.prepare("SELECT * FROM weight_records WHERE id=? AND user_id='local'").get(id) as Record<string,unknown>|undefined;return row?weightRecordFromRow(row):null;}
export function createWeightRecord(input:import("./repositories/types").NewWeightRecord){const syncIdentifier=`evaorbit.weight.${crypto.randomUUID()}`;const result=database.prepare("INSERT INTO weight_records(user_id,occurred_at,occurred_has_explicit_time,weight_kg,source,healthkit_sync_identifier) VALUES('local',?,?,?,'manual',?)").run(input.occurredAt,Number(input.occurredHasExplicitTime),input.weightKg,syncIdentifier);return getWeightRecord(Number(result.lastInsertRowid))!;}
export function updateWeightRecord(id:number,input:import("./repositories/types").WeightRecordPatch){const current=getWeightRecord(id);if(!current)return null;const occurredAt=input.occurredAt??current.occurredAt,hasTime=input.occurredHasExplicitTime??current.occurredHasExplicitTime,weight=input.weightKg??current.weightKg;database.prepare("UPDATE weight_records SET occurred_at=?,occurred_has_explicit_time=?,weight_kg=?,healthkit_sync_version=healthkit_sync_version+1,updated_at=CURRENT_TIMESTAMP WHERE id=? AND user_id='local'").run(occurredAt,Number(hasTime),weight,id);return getWeightRecord(id);}
export function deleteWeightRecord(id:number){return database.prepare("DELETE FROM weight_records WHERE id=? AND user_id='local'").run(id).changes>0;}
function weightSettingsFromRow(row:Record<string,unknown>|undefined):WeightSettings{return{targetWeightKg:row?.target_weight_kg===null||row?.target_weight_kg===undefined?null:Number(row.target_weight_kg),reminderEnabled:Boolean(row?.reminder_enabled),reminderTime:String(row?.reminder_time??"08:00").slice(0,5),updatedAt:String(row?.updated_at??"")};}
export function getWeightSettings(){return weightSettingsFromRow(database.prepare("SELECT * FROM weight_settings WHERE user_id='local'").get() as Record<string,unknown>|undefined);}
export function updateWeightSettings(input:Pick<WeightSettings,"targetWeightKg"|"reminderEnabled"|"reminderTime">){database.prepare("INSERT INTO weight_settings(user_id,target_weight_kg,reminder_enabled,reminder_time) VALUES('local',?,?,?) ON CONFLICT(user_id) DO UPDATE SET target_weight_kg=excluded.target_weight_kg,reminder_enabled=excluded.reminder_enabled,reminder_time=excluded.reminder_time,updated_at=CURRENT_TIMESTAMP").run(input.targetWeightKg,Number(input.reminderEnabled),input.reminderTime);return getWeightSettings();}

function menstrualPeriodFromRow(row:Record<string,unknown>):MenstrualPeriod{return{id:Number(row.id),startedOn:String(row.started_on),endedOn:row.ended_on?String(row.ended_on):null,notes:String(row.notes??""),createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}
export function listMenstrualPeriods(input:import("./repositories/types").MenstrualPeriodListInput={}){const conditions=["user_id='local'"],values:Array<string|number>=[];if(input.activeOnly)conditions.push("ended_on IS NULL");if(input.from){conditions.push("started_on>=?");values.push(input.from);}if(input.to){conditions.push("started_on<?");values.push(input.to);}const limit=Math.min(Math.max(input.limit??100,1),500);return(database.prepare(`SELECT * FROM menstrual_periods WHERE ${conditions.join(" AND ")} ORDER BY started_on DESC,id DESC LIMIT ?`).all(...values,limit) as Record<string,unknown>[]).map(menstrualPeriodFromRow);}
export function getMenstrualPeriod(id:number){const row=database.prepare("SELECT * FROM menstrual_periods WHERE id=? AND user_id='local'").get(id) as Record<string,unknown>|undefined;return row?menstrualPeriodFromRow(row):null;}
export function createMenstrualPeriod(input:import("./repositories/types").NewMenstrualPeriod){if(input.endedOn===null&&(listMenstrualPeriods({limit:500}).some(item=>item.endedOn===null)))throw new ConflictError("请先结束当前经期，再开始新的经期");const result=database.prepare("INSERT INTO menstrual_periods(user_id,started_on,ended_on,notes) VALUES('local',?,?,?)").run(input.startedOn,input.endedOn,input.notes);return getMenstrualPeriod(Number(result.lastInsertRowid))!;}
export function updateMenstrualPeriod(id:number,input:import("./repositories/types").MenstrualPeriodPatch){const current=getMenstrualPeriod(id);if(!current)return null;const startedOn=input.startedOn??current.startedOn,endedOn=input.endedOn===undefined?current.endedOn:input.endedOn;if(endedOn&&endedOn<startedOn)throw new ConflictError("经期结束日期不能早于开始日期");const map={startedOn:"started_on",endedOn:"ended_on",notes:"notes"} as const;const entries=Object.entries(map).filter(([key])=>input[key as keyof typeof input]!==undefined);if(!entries.length)return current;const result=database.prepare(`UPDATE menstrual_periods SET ${entries.map(([,column])=>`${column}=?`).join(",")},updated_at=CURRENT_TIMESTAMP WHERE id=? AND user_id='local'`).run(...entries.map(([key])=>input[key as keyof typeof input] as string|null),id);return result.changes?getMenstrualPeriod(id):null;}
export function deleteMenstrualPeriod(id:number){const refs=database.prepare("SELECT (SELECT COUNT(*) FROM menstrual_flow_records WHERE period_id=? AND user_id='local')+(SELECT COUNT(*) FROM medication_dose_events WHERE period_id=? AND user_id='local') AS count").get(id,id) as {count:number};if(refs.count)throw new ConflictError("经期仍有关联记录，不能删除");return database.prepare("DELETE FROM menstrual_periods WHERE id=? AND user_id='local'").run(id).changes>0;}

function menstrualFlowFromRow(row:Record<string,unknown>):MenstrualFlowRecord{return{id:Number(row.id),periodId:row.period_id===null?null:Number(row.period_id),occurredAt:String(row.occurred_at),endedAt:String(row.ended_at??row.occurred_at),occurredHasExplicitTime:Boolean(row.occurred_has_explicit_time),flow:row.flow as MenstrualFlowRecord["flow"],isCycleStart:Boolean(row.is_cycle_start),notes:String(row.notes??""),source:(row.source??"manual") as MenstrualFlowRecord["source"],healthKitSampleId:row.healthkit_sample_id?String(row.healthkit_sample_id):null,healthKitSourceBundle:row.healthkit_source_bundle?String(row.healthkit_source_bundle):null,healthKitSourceName:row.healthkit_source_name?String(row.healthkit_source_name):null,healthKitSyncIdentifier:row.healthkit_sync_identifier?String(row.healthkit_sync_identifier):null,healthKitSyncVersion:Number(row.healthkit_sync_version??1),healthKitSyncStatus:(row.healthkit_sync_status??"pending") as MenstrualFlowRecord["healthKitSyncStatus"],deletedAt:row.deleted_at?String(row.deleted_at):null,createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}
export function listMenstrualFlowRecords(input:import("./repositories/types").MenstrualFlowRecordListInput={}){const conditions=["user_id='local'"],values:Array<string|number>=[];if(!input.includeDeleted)conditions.push("deleted_at IS NULL");if(input.periodId){conditions.push("period_id=?");values.push(input.periodId);}if(input.from){conditions.push("occurred_at>=?");values.push(input.from);}if(input.to){conditions.push("occurred_at<?");values.push(input.to);}const limit=Math.min(Math.max(input.limit??100,1),500);return(database.prepare(`SELECT * FROM menstrual_flow_records WHERE ${conditions.join(" AND ")} ORDER BY occurred_at DESC,id DESC LIMIT ?`).all(...values,limit) as Record<string,unknown>[]).map(menstrualFlowFromRow);}
export function getMenstrualFlowRecord(id:number){const row=database.prepare("SELECT * FROM menstrual_flow_records WHERE id=? AND user_id='local'").get(id) as Record<string,unknown>|undefined;return row?menstrualFlowFromRow(row):null;}
export function createMenstrualFlowRecord(input:import("./repositories/types").NewMenstrualFlowRecord){const syncIdentifier=`evaorbit.menstrual_flow.${crypto.randomUUID()}`;const result=database.prepare("INSERT INTO menstrual_flow_records(user_id,period_id,occurred_at,ended_at,occurred_has_explicit_time,flow,is_cycle_start,notes,source,healthkit_sync_identifier,healthkit_sync_status) VALUES('local',?,?,?,?,?,?,?,'manual',?,'pending')").run(input.periodId,input.occurredAt,input.occurredAt,Number(input.occurredHasExplicitTime),input.flow,Number(input.isCycleStart),input.notes,syncIdentifier);return getMenstrualFlowRecord(Number(result.lastInsertRowid))!;}
export function updateMenstrualFlowRecord(id:number,input:import("./repositories/types").MenstrualFlowRecordPatch){const current=getMenstrualFlowRecord(id);if(!current||current.deletedAt)return null;if(current.source==="apple_health")throw new ConflictError("请在 Apple Health 中修改这条导入记录");const periodId=input.periodId===undefined?current.periodId:input.periodId,isCycleStart=input.isCycleStart??current.isCycleStart;if(isCycleStart&&periodId===null)throw new ConflictError("周期开始记录必须关联经期");const map={periodId:"period_id",occurredAt:"occurred_at",occurredHasExplicitTime:"occurred_has_explicit_time",flow:"flow",isCycleStart:"is_cycle_start",notes:"notes"} as const;const entries=Object.entries(map).filter(([key])=>input[key as keyof typeof input]!==undefined);if(!entries.length)return current;const value=(key:string)=>key==="occurredHasExplicitTime"||key==="isCycleStart"?Number(input[key as keyof typeof input]):input[key as keyof typeof input] as string|number|null;const occurredAt=input.occurredAt??current.occurredAt;const result=database.prepare(`UPDATE menstrual_flow_records SET ${entries.map(([,column])=>`${column}=?`).join(",")},ended_at=?,healthkit_sync_version=healthkit_sync_version+1,healthkit_sync_status='pending',healthkit_sample_id=NULL,updated_at=CURRENT_TIMESTAMP WHERE id=? AND user_id='local'`).run(...entries.map(([key])=>value(key)),occurredAt,id);return result.changes?getMenstrualFlowRecord(id):null;}
export function deleteMenstrualFlowRecord(id:number){const current=getMenstrualFlowRecord(id);if(!current)return false;if(current.source==="apple_health")throw new ConflictError("请在 Apple Health 中删除这条导入记录");if(!current.healthKitSampleId&&!current.healthKitSyncIdentifier)return finalizeMenstrualFlowRecordDeletion(id);return database.prepare("UPDATE menstrual_flow_records SET deleted_at=CURRENT_TIMESTAMP,healthkit_sync_status='pending_delete',updated_at=CURRENT_TIMESTAMP WHERE id=? AND user_id='local'").run(id).changes>0;}
export function finalizeMenstrualFlowRecordDeletion(id:number){return database.prepare("DELETE FROM menstrual_flow_records WHERE id=? AND user_id='local'").run(id).changes>0;}

function medicationPresetFromRow(row:Record<string,unknown>):MedicationPreset{return{id:Number(row.id),name:String(row.name),defaultDoseText:String(row.default_dose_text??""),minReminderIntervalMinutes:Number(row.min_reminder_interval_minutes),reminderEnabled:Boolean(row.reminder_enabled),periodLinkEnabled:Boolean(row.period_link_enabled),notes:String(row.notes??""),archivedAt:row.archived_at?String(row.archived_at):null,createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}
export function listMedicationPresets(input:import("./repositories/types").MedicationPresetListInput={}){const conditions=["user_id='local'"];if(!input.includeArchived)conditions.push("archived_at IS NULL");const limit=Math.min(Math.max(input.limit??100,1),500);return(database.prepare(`SELECT * FROM medication_presets WHERE ${conditions.join(" AND ")} ORDER BY name COLLATE NOCASE,id LIMIT ?`).all(limit) as Record<string,unknown>[]).map(medicationPresetFromRow);}
export function getMedicationPreset(id:number){const row=database.prepare("SELECT * FROM medication_presets WHERE id=? AND user_id='local'").get(id) as Record<string,unknown>|undefined;return row?medicationPresetFromRow(row):null;}
export function createMedicationPreset(input:import("./repositories/types").NewMedicationPreset){const result=database.prepare("INSERT INTO medication_presets(user_id,name,default_dose_text,min_reminder_interval_minutes,reminder_enabled,period_link_enabled,notes) VALUES('local',?,?,?,?,?,?)").run(input.name,input.defaultDoseText,input.minReminderIntervalMinutes,Number(input.reminderEnabled),Number(input.periodLinkEnabled),input.notes);return getMedicationPreset(Number(result.lastInsertRowid))!;}
export function updateMedicationPreset(id:number,input:import("./repositories/types").MedicationPresetPatch){const map={name:"name",defaultDoseText:"default_dose_text",minReminderIntervalMinutes:"min_reminder_interval_minutes",reminderEnabled:"reminder_enabled",periodLinkEnabled:"period_link_enabled",notes:"notes",archivedAt:"archived_at"} as const;const entries=Object.entries(map).filter(([key])=>input[key as keyof typeof input]!==undefined);if(!entries.length)return getMedicationPreset(id);const value=(key:string)=>key==="reminderEnabled"||key==="periodLinkEnabled"?Number(input[key as keyof typeof input]):input[key as keyof typeof input] as string|number|null;const result=database.prepare(`UPDATE medication_presets SET ${entries.map(([,column])=>`${column}=?`).join(",")},updated_at=CURRENT_TIMESTAMP WHERE id=? AND user_id='local'`).run(...entries.map(([key])=>value(key)),id);return result.changes?getMedicationPreset(id):null;}
export function deleteMedicationPreset(id:number){const result=database.prepare("UPDATE medication_presets SET archived_at=CURRENT_TIMESTAMP,reminder_enabled=0,period_link_enabled=0,updated_at=CURRENT_TIMESTAMP WHERE id=? AND user_id='local'").run(id);return result.changes>0;}

function medicationDoseFromRow(row:Record<string,unknown>):MedicationDoseEvent{return{id:Number(row.id),medicationPresetId:Number(row.medication_preset_id),periodId:row.period_id===null?null:Number(row.period_id),takenAt:String(row.taken_at),medicationNameSnapshot:String(row.medication_name_snapshot),doseText:String(row.dose_text??""),notes:String(row.notes??""),createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}
export function listMedicationDoseEvents(input:import("./repositories/types").MedicationDoseEventListInput={}){const conditions=["user_id='local'"],values:Array<string|number>=[];if(input.medicationPresetId){conditions.push("medication_preset_id=?");values.push(input.medicationPresetId);}if(input.periodId){conditions.push("period_id=?");values.push(input.periodId);}if(input.from){conditions.push("taken_at>=?");values.push(input.from);}if(input.to){conditions.push("taken_at<?");values.push(input.to);}const limit=Math.min(Math.max(input.limit??100,1),500);return(database.prepare(`SELECT * FROM medication_dose_events WHERE ${conditions.join(" AND ")} ORDER BY taken_at DESC,id DESC LIMIT ?`).all(...values,limit) as Record<string,unknown>[]).map(medicationDoseFromRow);}
export function getMedicationDoseEvent(id:number){const row=database.prepare("SELECT * FROM medication_dose_events WHERE id=? AND user_id='local'").get(id) as Record<string,unknown>|undefined;return row?medicationDoseFromRow(row):null;}
export function createMedicationDoseEvent(input:import("./repositories/types").NewMedicationDoseEvent){const preset=getMedicationPreset(input.medicationPresetId);if(!preset||preset.archivedAt)throw new ConflictError("药物配置不存在或已归档");const result=database.prepare("INSERT INTO medication_dose_events(user_id,medication_preset_id,period_id,taken_at,medication_name_snapshot,dose_text,notes) VALUES('local',?,?,?,?,?,?)").run(input.medicationPresetId,input.periodId,input.takenAt,preset.name,input.doseText,input.notes);return getMedicationDoseEvent(Number(result.lastInsertRowid))!;}
export function updateMedicationDoseEvent(id:number,input:import("./repositories/types").MedicationDoseEventPatch){const map={medicationPresetId:"medication_preset_id",periodId:"period_id",takenAt:"taken_at",doseText:"dose_text",notes:"notes"} as const;const entries=Object.entries(map).filter(([key])=>input[key as keyof typeof input]!==undefined);if(!entries.length)return getMedicationDoseEvent(id);let snapshot:MedicationPreset|undefined;if(input.medicationPresetId!==undefined){snapshot=getMedicationPreset(input.medicationPresetId)??undefined;if(!snapshot||snapshot.archivedAt)throw new ConflictError("药物配置不存在或已归档");entries.push(["medicationNameSnapshot","medication_name_snapshot"] as never);}const value=(key:string)=>key==="medicationNameSnapshot"?snapshot!.name:input[key as keyof typeof input] as string|number|null;const result=database.prepare(`UPDATE medication_dose_events SET ${entries.map(([,column])=>`${column}=?`).join(",")},updated_at=CURRENT_TIMESTAMP WHERE id=? AND user_id='local'`).run(...entries.map(([key])=>value(key)),id);return result.changes?getMedicationDoseEvent(id):null;}
export function deleteMedicationDoseEvent(id:number){return database.prepare("DELETE FROM medication_dose_events WHERE id=? AND user_id='local'").run(id).changes>0;}

function mediaItemFromRow(row:Record<string,unknown>):MediaItem{return{id:Number(row.id),title:String(row.title),originalTitle:row.original_title===null?null:String(row.original_title),translatedTitle:row.translated_title===null?null:String(row.translated_title),mediaType:row.media_type as MediaItem["mediaType"],status:row.status as MediaItem["status"],rating:row.rating as MediaItem["rating"],isFavorite:Boolean(row.is_favorite),note:row.note===null?null:String(row.note),coverUrl:row.cover_url===null?null:String(row.cover_url),seriesId:row.series_id===null?null:Number(row.series_id),seriesName:row.series_name===null||row.series_name===undefined?null:String(row.series_name),seasonNumber:row.season_number===null?null:Number(row.season_number),seasonTitle:row.season_title===null?null:String(row.season_title),createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}
function mediaSeriesFromRow(row:Record<string,unknown>):MediaSeries{return{id:Number(row.id),name:String(row.name),itemCount:Number(row.item_count??0),createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}
function mediaViewingFromRow(row:Record<string,unknown>):MediaViewing{return{id:Number(row.id),mediaId:Number(row.media_id),watchedDate:String(row.watched_date),viewingNumber:Number(row.viewing_number),createdAt:String(row.created_at)};}
export function listMediaItems(input:MediaListInput={}){const conditions:string[]=["mi.user_id='local'"],values:Array<string|number>=[];if(input.query){conditions.push("(mi.title LIKE ? OR mi.original_title LIKE ? OR mi.translated_title LIKE ? OR mi.season_title LIKE ? OR ms.name LIKE ?)");values.push(...Array(5).fill(`%${input.query}%`));}if(input.mediaType){conditions.push("mi.media_type=?");values.push(input.mediaType);}if(input.status){conditions.push("mi.status=?");values.push(input.status);}if(input.rating){conditions.push("mi.rating=?");values.push(input.rating);}if(input.seriesId){conditions.push("mi.series_id=?");values.push(input.seriesId);}if(input.favorite!==undefined){conditions.push("mi.is_favorite=?");values.push(Number(input.favorite));}const limit=Math.min(Math.max(input.limit??100,1),200);return(database.prepare(`SELECT mi.*,ms.name AS series_name FROM media_items mi LEFT JOIN media_series ms ON ms.id=mi.series_id AND ms.user_id=mi.user_id WHERE ${conditions.join(" AND ")} ORDER BY mi.updated_at DESC,mi.id DESC LIMIT ? OFFSET ?`).all(...values,limit,input.offset??0) as Record<string,unknown>[]).map(mediaItemFromRow);}
export function getMediaItem(id:number){const row=database.prepare("SELECT mi.*,ms.name AS series_name FROM media_items mi LEFT JOIN media_series ms ON ms.id=mi.series_id AND ms.user_id=mi.user_id WHERE mi.id=? AND mi.user_id='local'").get(id) as Record<string,unknown>|undefined;return row?mediaItemFromRow(row):null;}
export function listMediaSeries(){return(database.prepare("SELECT ms.*,COUNT(mi.id) AS item_count FROM media_series ms LEFT JOIN media_items mi ON mi.series_id=ms.id AND mi.user_id=ms.user_id WHERE ms.user_id='local' GROUP BY ms.id ORDER BY ms.name COLLATE NOCASE").all() as Record<string,unknown>[]).map(mediaSeriesFromRow);}
export function getMediaSeries(id:number){const row=database.prepare("SELECT ms.*,COUNT(mi.id) AS item_count FROM media_series ms LEFT JOIN media_items mi ON mi.series_id=ms.id AND mi.user_id=ms.user_id WHERE ms.id=? AND ms.user_id='local' GROUP BY ms.id").get(id) as Record<string,unknown>|undefined;return row?mediaSeriesFromRow(row):null;}
export function createMediaSeries(name:string){const existing=database.prepare("SELECT id FROM media_series WHERE user_id='local' AND name=? COLLATE NOCASE").get(name) as {id:number}|undefined;if(existing)return getMediaSeries(existing.id)!;const result=database.prepare("INSERT INTO media_series(user_id,name) VALUES('local',?)").run(name);return getMediaSeries(Number(result.lastInsertRowid))!;}
export function updateMediaSeries(id:number,name:string){const duplicate=database.prepare("SELECT id FROM media_series WHERE user_id='local' AND name=? COLLATE NOCASE AND id<>?").get(name,id);if(duplicate)throw new ConflictError("A series with this name already exists.");const result=database.prepare("UPDATE media_series SET name=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND user_id='local'").run(name,id);return result.changes?getMediaSeries(id):null;}
export function completeMediaItem(id:number,input:MediaItemPatch,watchedDate:string){database.exec("BEGIN IMMEDIATE");try{const history=listMediaViewings(id);if(history.length&&history[0].watchedDate!==watchedDate)throw new ConflictError("Completion already has a different date; edit its viewing date.");const item=updateMediaItem(id,{...input,status:"completed"});if(item&&!history.length)database.prepare("INSERT INTO media_viewings(user_id,media_id,watched_date,viewing_number) VALUES('local',?,?,1)").run(id,watchedDate);database.exec("COMMIT");return item;}catch(error){database.exec("ROLLBACK");throw error;}}
export function createMediaItem(input:NewMediaItem){const result=database.prepare("INSERT INTO media_items(user_id,title,original_title,translated_title,media_type,status,rating,is_favorite,note,cover_url,series_id,season_number,season_title) VALUES('local',?,?,?,?,?,?,?,?,?,?,?,?)").run(input.title,input.originalTitle,input.translatedTitle,input.mediaType,input.status,input.rating,Number(input.isFavorite),input.note,input.coverUrl,input.seriesId,input.seasonNumber,input.seasonTitle);return getMediaItem(Number(result.lastInsertRowid))!;}
export function updateMediaItem(id:number,input:MediaItemPatch){const map:Record<string,string>={title:"title",originalTitle:"original_title",translatedTitle:"translated_title",mediaType:"media_type",status:"status",rating:"rating",isFavorite:"is_favorite",note:"note",coverUrl:"cover_url",seriesId:"series_id",seasonNumber:"season_number",seasonTitle:"season_title"};const entries=Object.entries(map).filter(([key])=>input[key as keyof MediaItemPatch]!==undefined);if(!entries.length)return getMediaItem(id);const value=(key:string)=>key==="isFavorite"?Number(input.isFavorite):input[key as keyof MediaItemPatch] as string|number|null;const result=database.prepare(`UPDATE media_items SET ${entries.map(([,column])=>`${column}=?`).join(",")},updated_at=CURRENT_TIMESTAMP WHERE id=? AND user_id='local'`).run(...entries.map(([key])=>value(key)),id);return result.changes?getMediaItem(id):null;}
export function deleteMediaItem(id:number){return database.prepare("DELETE FROM media_items WHERE id=? AND user_id='local'").run(id).changes>0;}
export function listMediaViewings(mediaId?:number){const rows=mediaId===undefined?database.prepare("SELECT * FROM media_viewings WHERE user_id='local' ORDER BY media_id,viewing_number,id").all():database.prepare("SELECT * FROM media_viewings WHERE media_id=? AND user_id='local' ORDER BY viewing_number,id").all(mediaId);return(rows as Record<string,unknown>[]).map(mediaViewingFromRow);}
export function getMediaViewing(id:number){const row=database.prepare("SELECT * FROM media_viewings WHERE id=? AND user_id='local'").get(id) as Record<string,unknown>|undefined;return row?mediaViewingFromRow(row):null;}
export function createMediaViewing(input:{mediaId:number;watchedDate:string}){database.exec("BEGIN IMMEDIATE");try{if(!getMediaItem(input.mediaId))throw new ConflictError("Media not found.");const row=database.prepare("SELECT COALESCE(MAX(viewing_number),0)+1 AS next_number FROM media_viewings WHERE media_id=? AND user_id='local'").get(input.mediaId) as {next_number:number};const result=database.prepare("INSERT INTO media_viewings(user_id,media_id,watched_date,viewing_number) VALUES('local',?,?,?)").run(input.mediaId,input.watchedDate,row.next_number);database.exec("COMMIT");return getMediaViewing(Number(result.lastInsertRowid))!;}catch(error){database.exec("ROLLBACK");throw error;}}
export function updateMediaViewing(id:number,watchedDate:string){const result=database.prepare("UPDATE media_viewings SET watched_date=? WHERE id=? AND user_id='local'").run(watchedDate,id);return result.changes?getMediaViewing(id):null;}
export function deleteMediaViewing(id:number){const viewing=getMediaViewing(id);if(!viewing||viewing.viewingNumber===1)return false;database.exec("BEGIN IMMEDIATE");try{const result=database.prepare("DELETE FROM media_viewings WHERE id=? AND user_id='local' AND viewing_number>1").run(id);if(result.changes){const later=database.prepare("SELECT id,viewing_number FROM media_viewings WHERE media_id=? AND user_id='local' AND viewing_number>? ORDER BY viewing_number,id").all(viewing.mediaId,viewing.viewingNumber) as Array<{id:number;viewing_number:number}>;const renumber=database.prepare("UPDATE media_viewings SET viewing_number=? WHERE id=?");for(const row of later)renumber.run(row.viewing_number-1,row.id);}database.exec("COMMIT");return result.changes>0;}catch(error){database.exec("ROLLBACK");throw error;}}

function chronicleEntryFromRow(row:Record<string,unknown>):ChronicleEntry{return{id:Number(row.id),date:String(row.date),title:String(row.title),contentMd:String(row.content_md),source:row.source as ChronicleEntry["source"],createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}
export function listChronicleEntries(input: ChronicleListInput = {}) {
  const conditions = ["user_id='local'"];
  const values: string[] = [];
  const query = input.query?.trim();
  const dates = chronicleSearchDates(query);
  if (dates) {
    conditions.push("date BETWEEN ? AND ?");
    values.push(dates.from, dates.to);
  } else if (query) {
    const pattern = `%${query.replace(/[\\%_]/g, "\\$&")}%`;
    conditions.push("(title LIKE ? ESCAPE '\\' OR content_md LIKE ? ESCAPE '\\')");
    values.push(pattern, pattern);
  }
  const limit = Math.min(Math.max(input.limit ?? 100, 1), 200);
  if (input.before) {
    conditions.push("(date, id) < (?, ?)");
    values.push(input.before.date, String(input.before.id));
  }
  const rows = database.prepare(`SELECT * FROM chronicle_entries WHERE ${conditions.join(" AND ")} ORDER BY date DESC,id DESC LIMIT ?`).all(...values, limit);
  return rows.map(chronicleEntryFromRow);
}
export function getChronicleEntry(id:number){const row=database.prepare("SELECT * FROM chronicle_entries WHERE id=? AND user_id='local'").get(id) as Record<string,unknown>|undefined;return row?chronicleEntryFromRow(row):null;}
export function createChronicleEntry(input:NewChronicleEntry){const result=database.prepare("INSERT INTO chronicle_entries(user_id,date,title,content_md,source) VALUES('local',?,?,?,?)").run(input.date,input.title,input.contentMd,input.source);return getChronicleEntry(Number(result.lastInsertRowid))!;}
export function updateChronicleEntry(id:number,input:ChronicleEntryPatch){const map:Record<keyof ChronicleEntryPatch,string>={date:"date",title:"title",contentMd:"content_md",source:"source"};const entries=Object.entries(map).filter(([key])=>input[key as keyof ChronicleEntryPatch]!==undefined);if(!entries.length)return getChronicleEntry(id);const result=database.prepare(`UPDATE chronicle_entries SET ${entries.map(([,column])=>`${column}=?`).join(",")},updated_at=CURRENT_TIMESTAMP WHERE id=? AND user_id='local'`).run(...entries.map(([key])=>input[key as keyof ChronicleEntryPatch] as string),id);return result.changes?getChronicleEntry(id):null;}
export function deleteChronicleEntry(id:number){return database.prepare("DELETE FROM chronicle_entries WHERE id=? AND user_id='local'").run(id).changes>0;}
function dailyJournalEntryFromRow(row:Record<string,unknown>):DailyJournalEntry{return{id:Number(row.id),date:String(row.date),content:String(row.content),moodScore:row.mood_score===null?null:Number(row.mood_score) as DailyJournalEntry["moodScore"],energyLevel:row.energy_level==null?null:Number(row.energy_level) as DailyJournalEntry["energyLevel"],hasFullDiary:Number(row.has_full_diary)===1,emotion:(row.emotion??null) as DailyJournalEntry["emotion"],createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}
export function listDailyJournalEntries(input:DailyJournalListInput={}){const conditions=["user_id='local'","journal_payload IS NULL"],values:Array<string|number>=[];if(input.date){conditions.push("date=?");values.push(input.date);}const limit=Math.min(Math.max(input.limit??100,1),200);return(database.prepare(`SELECT * FROM daily_journal_entries WHERE ${conditions.join(" AND ")} ORDER BY date DESC,id DESC LIMIT ?`).all(...values,limit) as Record<string,unknown>[]).map(dailyJournalEntryFromRow);}
export function getDailyJournalEntry(id:number){const row=database.prepare("SELECT * FROM daily_journal_entries WHERE id=? AND user_id='local' AND journal_payload IS NULL").get(id) as Record<string,unknown>|undefined;return row?dailyJournalEntryFromRow(row):null;}
export function createDailyJournalEntry(input:NewDailyJournalEntry){const result=database.prepare("INSERT INTO daily_journal_entries(user_id,date,content,mood_score,energy_level,has_full_diary,emotion) VALUES('local',?,?,?,?,?,?)").run(input.date,input.content,input.moodScore,input.energyLevel,input.hasFullDiary?1:0,input.emotion);return getDailyJournalEntry(Number(result.lastInsertRowid))!;}
export function updateDailyJournalEntry(id:number,input:DailyJournalEntryPatch){const map:Record<keyof DailyJournalEntryPatch,string>={date:"date",content:"content",moodScore:"mood_score",energyLevel:"energy_level",hasFullDiary:"has_full_diary",emotion:"emotion"};const entries=Object.entries(map).filter(([key])=>input[key as keyof DailyJournalEntryPatch]!==undefined);if(!entries.length)return getDailyJournalEntry(id);const result=database.prepare(`UPDATE daily_journal_entries SET ${entries.map(([,column])=>`${column}=?`).join(",")},updated_at=CURRENT_TIMESTAMP WHERE id=? AND user_id='local' AND journal_payload IS NULL`).run(...entries.map(([key])=>key==="hasFullDiary" ? (input.hasFullDiary?1:0) : input[key as keyof DailyJournalEntryPatch] as string|number|null),id);return result.changes?getDailyJournalEntry(id):null;}
export function deleteDailyJournalEntry(id:number){return database.prepare("DELETE FROM daily_journal_entries WHERE id=? AND user_id='local' AND journal_payload IS NULL").run(id).changes>0;}

function projectFromRow(row:Record<string,unknown>):Project{return{id:Number(row.id),name:String(row.name),description:row.description===null?null:String(row.description),status:row.status as Project["status"],doingCount:Number(row.doing_count??0),toSolveCount:Number(row.to_solve_count??0),ideaCount:Number(row.idea_count??0),createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}
function projectItemFromRow(row:Record<string,unknown>):ProjectItem{return{id:Number(row.id),projectId:Number(row.project_id),projectName:row.project_name===undefined?undefined:String(row.project_name),title:String(row.title),description:row.description===null?null:String(row.description),type:row.type as ProjectItem["type"],status:row.status as ProjectItem["status"],module:row.module===null?null:String(row.module),priority:row.priority===null?null:String(row.priority),nextStep:row.next_step===null?null:String(row.next_step),resolution:row.resolution===null?null:String(row.resolution),createdAt:String(row.created_at),startedAt:row.started_at===null?null:String(row.started_at),completedAt:row.completed_at===null?null:String(row.completed_at),verifiedAt:row.verified_at===null?null:String(row.verified_at),updatedAt:String(row.updated_at)};}
export function listProjects(input:ProjectListInput={}){const conditions=["p.user_id='local'"],values:Array<string|number>=[];if(input.query){conditions.push("(p.name LIKE ? ESCAPE '\\' OR COALESCE(p.description,'') LIKE ? ESCAPE '\\')");const value=`%${escapedLike(input.query.trim())}%`;values.push(value,value);}if(input.status){conditions.push("p.status=?");values.push(input.status);}const limit=Math.min(Math.max(input.limit??100,1),200);return(database.prepare(`SELECT p.*,SUM(CASE WHEN i.status='doing' THEN 1 ELSE 0 END) doing_count,SUM(CASE WHEN i.status='to_solve' THEN 1 ELSE 0 END) to_solve_count,SUM(CASE WHEN i.status='idea' THEN 1 ELSE 0 END) idea_count FROM projects p LEFT JOIN project_items i ON i.project_id=p.id AND i.user_id=p.user_id WHERE ${conditions.join(" AND ")} GROUP BY p.id ORDER BY p.updated_at DESC,p.id DESC LIMIT ?`).all(...values,limit) as Record<string,unknown>[]).map(projectFromRow);}
export function getProject(id:number){const row=database.prepare("SELECT p.*,SUM(CASE WHEN i.status='doing' THEN 1 ELSE 0 END) doing_count,SUM(CASE WHEN i.status='to_solve' THEN 1 ELSE 0 END) to_solve_count,SUM(CASE WHEN i.status='idea' THEN 1 ELSE 0 END) idea_count FROM projects p LEFT JOIN project_items i ON i.project_id=p.id AND i.user_id=p.user_id WHERE p.id=? AND p.user_id='local' GROUP BY p.id").get(id) as Record<string,unknown>|undefined;return row?projectFromRow(row):null;}
export function createProject(input:NewProject){const result=database.prepare("INSERT INTO projects(user_id,name,description,status) VALUES('local',?,?,?)").run(input.name,input.description,input.status);return getProject(Number(result.lastInsertRowid))!;}
export function updateProject(id:number,input:ProjectPatch){const map={name:"name",description:"description",status:"status"};const entries=Object.entries(map).filter(([key])=>input[key as keyof ProjectPatch]!==undefined);if(!entries.length)return getProject(id);const result=database.prepare(`UPDATE projects SET ${entries.map(([,column])=>`${column}=?`).join(",")},updated_at=CURRENT_TIMESTAMP WHERE id=? AND user_id='local'`).run(...entries.map(([key])=>input[key as keyof ProjectPatch] as string|null),id);return result.changes?getProject(id):null;}
export function listProjectItems(input:ProjectItemListInput={}){const conditions=["i.user_id='local'"],values:Array<string|number>=[];if(input.projectId){conditions.push("i.project_id=?");values.push(input.projectId);}if(input.project){conditions.push("p.name=?");values.push(input.project);}if(input.status){conditions.push("i.status=?");values.push(input.status);}if(input.type){conditions.push("i.type=?");values.push(input.type);}if(input.module){conditions.push("i.module=?");values.push(input.module);}if(input.query){const value=`%${escapedLike(input.query.trim())}%`;conditions.push("(i.title LIKE ? ESCAPE '\\' OR COALESCE(i.description,'') LIKE ? ESCAPE '\\' OR COALESCE(i.resolution,'') LIKE ? ESCAPE '\\')");values.push(value,value,value);}const limit=Math.min(Math.max(input.limit??100,1),200);return(database.prepare(`SELECT i.*,p.name project_name FROM project_items i JOIN projects p ON p.id=i.project_id AND p.user_id=i.user_id WHERE ${conditions.join(" AND ")} ORDER BY COALESCE(i.verified_at,i.completed_at,i.updated_at) DESC,i.id DESC LIMIT ?`).all(...values,limit) as Record<string,unknown>[]).map(projectItemFromRow);}
export function getProjectItem(id:number){const row=database.prepare("SELECT i.*,p.name project_name FROM project_items i JOIN projects p ON p.id=i.project_id AND p.user_id=i.user_id WHERE i.id=? AND i.user_id='local'").get(id) as Record<string,unknown>|undefined;return row?projectItemFromRow(row):null;}
function lifecycleForStatus(status:ProjectItem["status"]){const now=new Date().toISOString();return status==="doing"?{startedAt:now}:status==="done"?{completedAt:now}:status==="verified"?{completedAt:now,verifiedAt:now}:{};}
export function createProjectItem(input:NewProjectItem){if(!getProject(input.projectId))throw new ConflictError("Project not found.");const life=lifecycleForStatus(input.status);const result=database.prepare("INSERT INTO project_items(user_id,project_id,title,description,type,status,module,priority,next_step,resolution,started_at,completed_at,verified_at) VALUES('local',?,?,?,?,?,?,?,?,?,?,?,?)").run(input.projectId,input.title,input.description,input.type,input.status,input.module,input.priority,input.nextStep,input.resolution,life.startedAt??null,life.completedAt??null,life.verifiedAt??null);database.prepare("UPDATE projects SET updated_at=CURRENT_TIMESTAMP WHERE id=? AND user_id='local'").run(input.projectId);return getProjectItem(Number(result.lastInsertRowid))!;}
export function updateProjectItem(id:number,input:ProjectItemPatch){const existing=getProjectItem(id);if(!existing)return null;if(input.projectId&&!getProject(input.projectId))throw new ConflictError("Project not found.");const life=input.status?lifecycleForStatus(input.status):{};const patch={...input,startedAt:existing.startedAt??life.startedAt,completedAt:existing.completedAt??life.completedAt,verifiedAt:existing.verifiedAt??life.verifiedAt};const map={projectId:"project_id",title:"title",description:"description",type:"type",status:"status",module:"module",priority:"priority",nextStep:"next_step",resolution:"resolution",startedAt:"started_at",completedAt:"completed_at",verifiedAt:"verified_at"};const entries=Object.entries(map).filter(([key])=>patch[key as keyof typeof patch]!==undefined);database.prepare(`UPDATE project_items SET ${entries.map(([,column])=>`${column}=?`).join(",")},updated_at=CURRENT_TIMESTAMP WHERE id=? AND user_id='local'`).run(...entries.map(([key])=>patch[key as keyof typeof patch] as string|number|null),id);database.prepare("UPDATE projects SET updated_at=CURRENT_TIMESTAMP WHERE id IN (?,?) AND user_id='local'").run(existing.projectId,input.projectId??existing.projectId);return getProjectItem(id);}

function migrationTraceFromRow(row:Record<string,unknown>){return{sourceSystem:row.source_system===null?null:String(row.source_system),sourceId:row.source_id===null?null:String(row.source_id),sourceUrl:row.source_url===null?null:String(row.source_url),importedAt:row.imported_at===null?null:String(row.imported_at)};}
function stringArrayFromRow(value:unknown){const parsed=jsonValue<unknown>(value,[]);return Array.isArray(parsed)?parsed.map(String):[];}
function escapedLike(value:string){return value.replace(/[\\%_]/g,"\\$&");}
function patchRow(table:string,id:number,input:Record<string,unknown>,map:Record<string,string>,jsonKeys:string[]=[],booleanKeys:string[]=[]){const entries=Object.entries(map).filter(([key])=>input[key]!==undefined);if(!entries.length)return false;const value=(key:string)=>jsonKeys.includes(key)?JSON.stringify(input[key]):booleanKeys.includes(key)?Number(input[key]):input[key] as string|number|null;return database.prepare(`UPDATE ${table} SET ${entries.map(([,column])=>`${column}=?`).join(",")},updated_at=CURRENT_TIMESTAMP WHERE id=? AND user_id='local'`).run(...entries.map(([key])=>value(key)),id).changes>0;}

function memoFromRow(row:Record<string,unknown>):Memo{return{id:Number(row.id),title:String(row.title),content:String(row.content),type:row.type as Memo["type"],status:row.status as Memo["status"],tags:stringArrayFromRow(row.tags),eventDate:row.event_date===null?null:String(row.event_date),confirmedAt:row.confirmed_at===null?null:String(row.confirmed_at),mergedIntoId:row.merged_into_id===null?null:Number(row.merged_into_id),...migrationTraceFromRow(row),createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}
export function listMemos(input:MemoListInput={}){const conditions=["user_id='local'"],values:Array<string|number>=[];if(input.query){const value=`%${escapedLike(input.query.trim())}%`;conditions.push("(title LIKE ? ESCAPE '\\' OR content LIKE ? ESCAPE '\\')");values.push(value,value);}if(input.tag){conditions.push("EXISTS (SELECT 1 FROM json_each(memos.tags) WHERE json_each.value=?)");values.push(input.tag);}if(input.type){conditions.push("type=?");values.push(input.type);}if(input.status){conditions.push("status=?");values.push(input.status);}const limit=Math.min(Math.max(input.limit??100,1),200);return(database.prepare(`SELECT * FROM memos WHERE ${conditions.join(" AND ")} ORDER BY updated_at DESC,id DESC LIMIT ?`).all(...values,limit) as Record<string,unknown>[]).map(memoFromRow);}
export function getMemo(id:number){const row=database.prepare("SELECT * FROM memos WHERE id=? AND user_id='local'").get(id) as Record<string,unknown>|undefined;return row?memoFromRow(row):null;}
export function createMemo(input:NewMemo){const result=database.prepare("INSERT INTO memos(user_id,title,content,type,status,tags,event_date,confirmed_at,merged_into_id,source_system,source_id,source_url,imported_at) VALUES('local',?,?,?,?,?,?,?,?,?,?,?,?)").run(input.title,input.content,input.type,input.status,JSON.stringify(input.tags),input.eventDate,input.confirmedAt,input.mergedIntoId,input.sourceSystem,input.sourceId,input.sourceUrl,input.importedAt);return getMemo(Number(result.lastInsertRowid))!;}
export function updateMemo(id:number,input:MemoPatch){const changed=patchRow("memos",id,input,{title:"title",content:"content",type:"type",status:"status",tags:"tags",eventDate:"event_date",confirmedAt:"confirmed_at",mergedIntoId:"merged_into_id",sourceSystem:"source_system",sourceId:"source_id",sourceUrl:"source_url",importedAt:"imported_at"},["tags"]);return changed?getMemo(id):getMemo(id);}
export function deleteMemo(id:number){return database.prepare("DELETE FROM memos WHERE id=? AND user_id='local'").run(id).changes>0;}

function drinkFromRow(row:Record<string,unknown>):DrinkLog{return{drinkKcalMode:(row.drink_kcal_mode??null) as DrinkLog["drinkKcalMode"],customName:row.custom_name==null?null:String(row.custom_name),consumedVolumeMl:row.consumed_volume_ml==null?null:Number(row.consumed_volume_ml),nutritionReference:row.nutrition_reference?JSON.parse(String(row.nutrition_reference)):null,drinkMenuId:row.drink_menu_id==null?null:Number(row.drink_menu_id),drinkMenuName:row.menu_name?String(row.menu_name):null,foodPlaceId:row.food_place_id==null?null:Number(row.food_place_id),foodPlaceName:row.place_name?String(row.place_name):null,foodPlaceBranch:row.place_branch?String(row.place_branch):null,foodPlaceCity:row.place_city?String(row.place_city):null,foodPlaceLocation:mergePlaceAddress(String(row.place_address??""),String(row.place_location??""))||null,id:Number(row.id),occurredAt:String(row.occurred_at),occurredHasExplicitTime:row.occurred_has_explicit_time===undefined?true:Boolean(row.occurred_has_explicit_time),name:String(row.name),drinkType:row.drink_type as DrinkLog["drinkType"],sugarLevel:String(row.sugar_level),temperature:row.temperature?row.temperature as DrinkLog["temperature"]:null,rating:row.rating?row.rating as DrinkLog["rating"]:null,estimatedKcal:row.estimated_kcal===null?null:Number(row.estimated_kcal),kcalMin:row.kcal_min===null?null:Number(row.kcal_min),kcalMax:row.kcal_max===null?null:Number(row.kcal_max),confidence:row.confidence as DrinkLog["confidence"],foodLibraryId:row.food_library_id===null?null:Number(row.food_library_id),notes:String(row.notes),createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}
const drinkSelect="SELECT dl.*,dm.name AS menu_name,fp.name AS place_name,fp.branch AS place_branch,fp.city AS place_city,fp.address AS place_address,fp.location AS place_location FROM drink_logs dl LEFT JOIN food_places fp ON fp.id=dl.food_place_id LEFT JOIN food_dishes dm ON dm.id=dl.drink_menu_id";
export function listDrinkLogs(input:{from?:string;to?:string;drinkType?:string;foodPlaceId?:number;drinkMenuId?:number;limit?:number}={}){const conditions:string[]=[],values:Array<string|number>=[];if(input.from){conditions.push("dl.occurred_at >= ?");values.push(input.from);}if(input.to){conditions.push("dl.occurred_at < ?");values.push(input.to);}if(input.drinkType){conditions.push("dl.drink_type = ?");values.push(input.drinkType);}if(input.foodPlaceId){conditions.push("dl.food_place_id=?");values.push(input.foodPlaceId);}if(input.drinkMenuId){conditions.push("dl.drink_menu_id=?");values.push(input.drinkMenuId);}const where=conditions.length?`WHERE ${conditions.join(" AND ")}`:"";return(database.prepare(`${drinkSelect} ${where} ORDER BY dl.occurred_at DESC,dl.id DESC LIMIT ?`).all(...values,Math.min(Math.max(input.limit??10000,1),10000)) as Record<string,unknown>[]).map(drinkFromRow);}
export function getDrinkLog(id:number){const row=database.prepare(`${drinkSelect} WHERE dl.id=?`).get(id) as Record<string,unknown>|undefined;return row?drinkFromRow(row):null;}
export function createDrinkLog(input:Omit<DrinkLog,"id"|"createdAt"|"updatedAt">){const result=database.prepare("INSERT INTO drink_logs(occurred_at,occurred_has_explicit_time,name,drink_type,sugar_level,temperature,rating,estimated_kcal,kcal_min,kcal_max,confidence,food_library_id,notes,food_place_id,drink_menu_id,consumed_volume_ml,nutrition_reference,drink_kcal_mode,custom_name) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)").run(input.occurredAt,Number(input.occurredHasExplicitTime),input.name,input.drinkType,input.sugarLevel,input.temperature,input.rating,input.estimatedKcal,input.kcalMin,input.kcalMax,input.confidence,input.foodLibraryId,input.notes,input.foodPlaceId??null,input.drinkMenuId??null,input.consumedVolumeMl??null,input.nutritionReference?JSON.stringify(input.nutritionReference):null,input.drinkKcalMode??null,input.customName??null);return getDrinkLog(Number(result.lastInsertRowid))!;}
export function updateDrinkLog(id:number,input:Record<string,unknown>){if(input.nutritionReference!==undefined)input={...input,nutritionReference:input.nutritionReference?JSON.stringify(input.nutritionReference):null};const map:Record<string,string>={occurredAt:"occurred_at",occurredHasExplicitTime:"occurred_has_explicit_time",name:"name",drinkType:"drink_type",consumedVolumeMl:"consumed_volume_ml",nutritionReference:"nutrition_reference",drinkKcalMode:"drink_kcal_mode",customName:"custom_name",sugarLevel:"sugar_level",temperature:"temperature",rating:"rating",estimatedKcal:"estimated_kcal",kcalMin:"kcal_min",kcalMax:"kcal_max",confidence:"confidence",drinkMenuId:"drink_menu_id",foodPlaceId:"food_place_id",foodLibraryId:"food_library_id",notes:"notes"};const entries=Object.entries(map).filter(([key])=>input[key]!==undefined);if(!entries.length)return getDrinkLog(id);database.prepare(`UPDATE drink_logs SET ${entries.map(([,column])=>`${column}=?`).join(",")},updated_at=CURRENT_TIMESTAMP WHERE id=?`).run(...entries.map(([key])=>key==="occurredHasExplicitTime"?Number(input[key]):input[key] as string|number|null),id);return getDrinkLog(id);}
export function deleteDrinkLog(id:number){return database.prepare("DELETE FROM drink_logs WHERE id=?").run(id).changes>0;}

function limitFromRow(row:Record<string,unknown>):DrinkLimit{return{id:Number(row.id),name:String(row.name),targetType:String(row.target_type),period:row.period as DrinkLimit["period"],limitValue:Number(row.limit_value),enabled:Boolean(row.enabled),createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}
export function listDrinkLimits(){return(database.prepare("SELECT * FROM drink_limits ORDER BY enabled DESC,id").all() as Record<string,unknown>[]).map(limitFromRow);}
export function createDrinkLimit(input:Omit<DrinkLimit,"id"|"createdAt"|"updatedAt">){const result=database.prepare("INSERT INTO drink_limits(name,target_type,period,limit_value,enabled) VALUES(?,?,?,?,?)").run(input.name,input.targetType,input.period,input.limitValue,Number(input.enabled));return limitFromRow(database.prepare("SELECT * FROM drink_limits WHERE id=?").get(Number(result.lastInsertRowid)) as Record<string,unknown>);}
export function updateDrinkLimit(id:number,input:Record<string,unknown>){const map:Record<string,string>={name:"name",targetType:"target_type",period:"period",limitValue:"limit_value",enabled:"enabled"};const entries=Object.entries(map).filter(([key])=>input[key]!==undefined);if(!entries.length)return null;database.prepare(`UPDATE drink_limits SET ${entries.map(([,column])=>`${column}=?`).join(",")},updated_at=CURRENT_TIMESTAMP WHERE id=?`).run(...entries.map(([key])=>key==="enabled"?Number(input[key]):input[key] as string|number),id);const row=database.prepare("SELECT * FROM drink_limits WHERE id=?").get(id) as Record<string,unknown>|undefined;return row?limitFromRow(row):null;}
export function deleteDrinkLimit(id:number){return database.prepare("DELETE FROM drink_limits WHERE id=?").run(id).changes>0;}

function jsonValue<T>(value: unknown, fallback: T): T { try { return typeof value === "string" ? JSON.parse(value) as T : fallback; } catch { return fallback; } }
function trackerFromRow(row:Record<string,unknown>):Tracker{return{archivedAt:row.archived_at?String(row.archived_at):null,id:Number(row.id),name:String(row.name),icon:String(row.icon),iconType:(row.icon_type??"default") as Tracker["iconType"],iconValue:String(row.icon_value??""),groupName:String(row.group_name),timeType:row.time_type as Tracker["timeType"],quickCaptureEnabled:Boolean(row.quick_capture_enabled),statsConfig:jsonValue(row.stats_config,{}),createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}
export function listTrackers(){return(database.prepare("SELECT * FROM trackers ORDER BY group_name,name,id").all() as Record<string,unknown>[]).map(trackerFromRow);}
export function getTracker(id:number){const row=database.prepare("SELECT * FROM trackers WHERE id=?").get(id) as Record<string,unknown>|undefined;return row?trackerFromRow(row):null;}
export function createTracker(input:Omit<Tracker,"id"|"createdAt"|"updatedAt">){const result=database.prepare("INSERT INTO trackers(name,icon,icon_type,icon_value,group_name,time_type,quick_capture_enabled,stats_config) VALUES(?,?,?,?,?,?,?,?)").run(input.name,input.icon,input.iconType,input.iconValue,input.groupName,"point",Number(input.quickCaptureEnabled),JSON.stringify(input.statsConfig));return getTracker(Number(result.lastInsertRowid))!;}
export function updateTracker(id:number,input:Record<string,unknown>){const map:Record<string,string>={name:"name",icon:"icon",iconType:"icon_type",iconValue:"icon_value",groupName:"group_name",quickCaptureEnabled:"quick_capture_enabled",statsConfig:"stats_config",archivedAt:"archived_at"};const entries=Object.entries(map).filter(([key])=>input[key]!==undefined);if(!entries.length)return getTracker(id);const value=(key:string)=>key==="quickCaptureEnabled"?Number(input[key]):key==="statsConfig"?JSON.stringify(input[key]):input[key] as string|number;database.prepare(`UPDATE trackers SET ${entries.map(([,column])=>`${column}=?`).join(",")},updated_at=CURRENT_TIMESTAMP WHERE id=?`).run(...entries.map(([key])=>value(key)),id);return getTracker(id);}
export function deleteTracker(id:number){return database.prepare("DELETE FROM trackers WHERE id=?").run(id).changes>0;}

function trackerFieldFromRow(row:Record<string,unknown>):TrackerField{return{id:Number(row.id),trackerId:Number(row.tracker_id),key:String(row.field_key??`field_${row.id}`),name:String(row.name),type:row.type as TrackerField["type"],required:Boolean(row.required),defaultValue:row.default_value===null?null:jsonValue(row.default_value,null),options:jsonValue(row.options_json,[]),showAfterQuickCapture:Boolean(row.show_after_quick_capture),includeInStats:Boolean(row.include_in_stats),sortOrder:Number(row.sort_order),unit:String(row.unit??""),precision:Number(row.precision??0),config:jsonValue(row.config_json,{}),archivedAt:row.archived_at?String(row.archived_at):null,createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}
export function listTrackerFields(trackerId:number){return(database.prepare("SELECT * FROM tracker_fields WHERE tracker_id=? ORDER BY sort_order,id").all(trackerId) as Record<string,unknown>[]).map(trackerFieldFromRow);}
export function createTrackerField(input:Omit<TrackerField,"id"|"createdAt"|"updatedAt">){const result=database.prepare("INSERT INTO tracker_fields(tracker_id,field_key,name,type,required,default_value,options_json,show_after_quick_capture,include_in_stats,sort_order,unit,precision,config_json,archived_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)").run(input.trackerId,input.key,input.name,input.type,Number(input.required),input.defaultValue===null?null:JSON.stringify(input.defaultValue),JSON.stringify(input.options),Number(input.showAfterQuickCapture),Number(input.includeInStats),input.sortOrder,input.unit,input.precision,JSON.stringify(input.config),input.archivedAt);return trackerFieldFromRow(database.prepare("SELECT * FROM tracker_fields WHERE id=?").get(Number(result.lastInsertRowid)) as Record<string,unknown>);}
export function updateTrackerField(id:number,input:Record<string,unknown>) {
  const map:Record<string,string>={name:'name',required:'required',includeInStats:'include_in_stats',archivedAt:'archived_at'};
  const entries=Object.entries(map).filter(([key])=>input[key]!==undefined);
  if(entries.length) database.prepare('UPDATE tracker_fields SET '+entries.map(([,column])=>column+'=?').join(',')+',updated_at=CURRENT_TIMESTAMP WHERE id=?').run(...entries.map(([key])=>['required','includeInStats'].includes(key)?Number(input[key]):input[key] as string|null),id);
  const row=database.prepare('SELECT * FROM tracker_fields WHERE id=?').get(id) as Record<string,unknown>|undefined;
  return row?trackerFieldFromRow(row):null;
}
export function purgeTrackerField(id:number) {
  database.exec('BEGIN IMMEDIATE');
  try {
    const row=database.prepare('SELECT * FROM tracker_fields WHERE id=?').get(id) as Record<string,unknown>|undefined;
    if(!row){database.exec('COMMIT');return false;}
    const field=trackerFieldFromRow(row);
    const entries=listTrackerEntries(field.trackerId);
    for(const entry of entries) {
      const values={...entry.values};let changed=false;
      for(const key of new Set([field.key,String(id),'field_'+id])) if(Object.hasOwn(values,key)){delete values[key];changed=true;}
      if(changed) updateTrackerEntry(entry.id,{values});
    }
    database.prepare('DELETE FROM tracker_fields WHERE id=?').run(id);
    database.exec('COMMIT');return true;
  }catch(error){database.exec('ROLLBACK');throw error;}
}
export function deleteTrackerField(id:number){return database.prepare("UPDATE tracker_fields SET archived_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=? AND archived_at IS NULL").run(id).changes>0;}

function trackerEntryFromRow(row:Record<string,unknown>):TrackerEntry{return{id:Number(row.id),trackerId:Number(row.tracker_id),occurredAt:String(row.occurred_at),endAt:row.end_at?String(row.end_at):null,values:jsonValue(row.values_json,{}),note:String(row.note),createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}
export function listTrackerEntries(trackerId?:number,input:{from?:string;to?:string;query?:string;afterId?:number;limit?:number}={}) {
  const conditions:string[]=[],values:Array<string|number>=[];
  if(trackerId!==undefined){conditions.push("tracker_id=?");values.push(trackerId);}
  if(input.from){conditions.push("occurred_at>=?");values.push(input.from);}
  if(input.to){conditions.push("occurred_at<?");values.push(input.to);}
  if(input.query){conditions.push("(note LIKE ? OR values_json LIKE ?)");values.push(`%${input.query}%`,`%${input.query}%`);}
  if(input.afterId!==undefined){conditions.push("id>?");values.push(input.afterId);}
  const where=conditions.length?`WHERE ${conditions.join(" AND ")}`:"",order=input.afterId===undefined?"occurred_at DESC,id DESC":"id";
  if(input.limit!==undefined)values.push(Math.min(Math.max(input.limit,1),200));
  return(database.prepare(`SELECT * FROM tracker_entries ${where} ORDER BY ${order}${input.limit===undefined?"":" LIMIT ?"}`).all(...values) as Record<string,unknown>[]).map(trackerEntryFromRow);
}
export function getTrackerEntry(id:number){const row=database.prepare("SELECT * FROM tracker_entries WHERE id=?").get(id) as Record<string,unknown>|undefined;return row?trackerEntryFromRow(row):null;}
export function createTrackerEntry(input:Omit<TrackerEntry,"id"|"createdAt"|"updatedAt">){const result=database.prepare("INSERT INTO tracker_entries(tracker_id,occurred_at,end_at,values_json,note) VALUES(?,?,?,?,?)").run(input.trackerId,input.occurredAt,input.endAt,JSON.stringify(input.values),input.note);return getTrackerEntry(Number(result.lastInsertRowid))!;}
export function updateTrackerEntry(id:number,input:Record<string,unknown>){const map:Record<string,string>={occurredAt:"occurred_at",endAt:"end_at",values:"values_json",note:"note"};const entries=Object.entries(map).filter(([key])=>input[key]!==undefined);if(!entries.length)return getTrackerEntry(id);database.prepare(`UPDATE tracker_entries SET ${entries.map(([,column])=>`${column}=?`).join(",")},updated_at=CURRENT_TIMESTAMP WHERE id=?`).run(...entries.map(([key])=>key==="values"?JSON.stringify(input[key]):input[key] as string|null),id);return getTrackerEntry(id);}
export function deleteTrackerEntry(id:number){return database.prepare("DELETE FROM tracker_entries WHERE id=?").run(id).changes>0;}

function trackerGoalFromRow(row:Record<string,unknown>):TrackerGoal{return{id:Number(row.id),trackerId:Number(row.tracker_id),operator:row.operator as TrackerGoal["operator"],targetValue:Number(row.target_value),periodType:row.period_type as TrackerGoal["periodType"],customPeriod:String(row.custom_period),enabled:Boolean(row.enabled),createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}
export function listTrackerGoals(trackerId:number){return(database.prepare("SELECT * FROM tracker_goals WHERE tracker_id=? ORDER BY enabled DESC,id").all(trackerId) as Record<string,unknown>[]).map(trackerGoalFromRow);}
export function createTrackerGoal(input:Omit<TrackerGoal,"id"|"createdAt"|"updatedAt">){const result=database.prepare("INSERT INTO tracker_goals(tracker_id,operator,target_value,period_type,custom_period,enabled) VALUES(?,?,?,?,?,?)").run(input.trackerId,input.operator,input.targetValue,input.periodType,input.customPeriod,Number(input.enabled));return trackerGoalFromRow(database.prepare("SELECT * FROM tracker_goals WHERE id=?").get(Number(result.lastInsertRowid)) as Record<string,unknown>);}
export function deleteTrackerGoal(id:number){return database.prepare("DELETE FROM tracker_goals WHERE id=?").run(id).changes>0;}

function trackerReminderFromRow(row:Record<string,unknown>):TrackerReminder{return{id:Number(row.id),trackerId:Number(row.tracker_id),reminderMode:(row.notification_mode??(row.reminder_type==="scheduled"?"standard":"missing")) as TrackerReminder["reminderMode"],configuredTime:String(row.configured_time??row.schedule_rule??"20:00").slice(0,5),periodDays:Number(row.period_days??row.interval_days??1),anchorDate:String(row.anchor_date??"1970-01-01"),nextDueAt:String(row.next_due_at),timezone:String(row.timezone??"Asia/Shanghai"),reminderId:row.reminder_id===null||row.reminder_id===undefined?null:Number(row.reminder_id),enabled:Boolean(row.enabled),createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}
export function listTrackerReminders(trackerId:number){return(database.prepare("SELECT * FROM tracker_reminders WHERE tracker_id=? ORDER BY enabled DESC,id").all(trackerId) as Record<string,unknown>[]).map(trackerReminderFromRow);}
export function getTrackerReminder(id:number){const row=database.prepare("SELECT * FROM tracker_reminders WHERE id=?").get(id) as Record<string,unknown>|undefined;return row?trackerReminderFromRow(row):null;}
export function createTrackerReminder(input:Omit<TrackerReminder,"id"|"createdAt"|"updatedAt">){const legacyType=input.reminderMode==="standard"?"scheduled":"interval";const result=database.prepare("INSERT INTO tracker_reminders(tracker_id,reminder_type,schedule_rule,interval_days,notification_mode,configured_time,period_days,anchor_date,next_due_at,timezone,reminder_id,enabled) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)").run(input.trackerId,legacyType,input.configuredTime,input.periodDays,input.reminderMode,input.configuredTime,input.periodDays,input.anchorDate,input.nextDueAt,input.timezone,input.reminderId,Number(input.enabled));return getTrackerReminder(Number(result.lastInsertRowid))!;}
export function updateTrackerReminder(id:number,input:Record<string,unknown>){updateCatsRow("tracker_reminders",id,input,{reminderMode:"notification_mode",configuredTime:"configured_time",periodDays:"period_days",anchorDate:"anchor_date",nextDueAt:"next_due_at",timezone:"timezone",reminderId:"reminder_id",enabled:"enabled"},[],["enabled"]);return getTrackerReminder(id);}
export function deleteTrackerReminder(id:number){return database.prepare("DELETE FROM tracker_reminders WHERE id=?").run(id).changes>0;}

function petFromRow(row:Record<string,unknown>):Pet{return{id:Number(row.id),name:String(row.name),avatarUrl:String(row.avatar_url??""),sex:row.sex as Pet["sex"],birthday:row.birthday?String(row.birthday):null,adoptionDate:row.adoption_date?String(row.adoption_date):null,notes:String(row.notes??""),isActive:Boolean(row.is_active),createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}
function catEventFromRow(row:Record<string,unknown>):CatEvent{return{id:Number(row.id),petId:row.pet_id===null?null:Number(row.pet_id),eventType:row.event_type as CatEvent["eventType"],occurredAt:String(row.occurred_at),occurredHasExplicitTime:row.occurred_has_explicit_time===undefined?true:Boolean(row.occurred_has_explicit_time),title:String(row.title),note:String(row.note??""),sourceType:row.source_type?String(row.source_type):null,sourceId:row.source_id===null?null:Number(row.source_id),createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}
function catSymptomFromRow(row:Record<string,unknown>):CatSymptom{return{id:Number(row.id),petId:Number(row.pet_id),occurredAt:String(row.occurred_at),occurredHasExplicitTime:row.occurred_has_explicit_time===undefined?true:Boolean(row.occurred_has_explicit_time),title:String(row.title),severity:String(row.severity??""),description:String(row.description??""),bodyArea:String(row.body_area??""),note:String(row.note??""),createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}
function catVetVisitFromRow(row:Record<string,unknown>):CatVetVisit{return{id:Number(row.id),petId:Number(row.pet_id),occurredAt:String(row.occurred_at),occurredHasExplicitTime:row.occurred_has_explicit_time===undefined?true:Boolean(row.occurred_has_explicit_time),clinic:String(row.clinic??""),doctor:String(row.doctor??""),reason:String(row.reason),symptoms:String(row.symptoms??""),diagnosis:String(row.diagnosis??""),examinations:String(row.examinations??""),treatment:String(row.treatment??""),prescriptions:String(row.prescriptions??""),cost:row.cost===null?null:Number(row.cost),followUpAt:row.follow_up_at?String(row.follow_up_at):null,notes:String(row.notes??""),createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}
function catMedicationFromRow(row:Record<string,unknown>):CatMedication{return{id:Number(row.id),petId:Number(row.pet_id),name:String(row.name),dose:String(row.dose??""),unit:String(row.unit??""),frequencyText:String(row.frequency_text??""),startedAt:String(row.started_at),startedHasExplicitTime:row.started_has_explicit_time===undefined?true:Boolean(row.started_has_explicit_time),endedAt:row.ended_at?String(row.ended_at):null,endedHasExplicitTime:row.ended_has_explicit_time===undefined?true:Boolean(row.ended_has_explicit_time),reason:String(row.reason??""),active:Boolean(row.active),notes:String(row.notes??""),createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}
function catMeasurementFromRow(row:Record<string,unknown>):CatMeasurement{return{id:Number(row.id),petId:Number(row.pet_id),occurredAt:String(row.occurred_at),occurredHasExplicitTime:row.occurred_has_explicit_time===undefined?true:Boolean(row.occurred_has_explicit_time),measurementType:String(row.measurement_type),value:Number(row.value),unit:String(row.unit),note:String(row.note??""),createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}
function catRoutineFromRow(row:Record<string,unknown>):CatRoutine{return{id:Number(row.id),scope:row.scope as CatRoutine["scope"],petId:row.pet_id===null?null:Number(row.pet_id),title:String(row.title),intervalValue:Number(row.interval_value),intervalUnit:row.interval_unit as CatRoutine["intervalUnit"],recurrenceMode:(row.recurrence_mode??"completion") as CatRoutine["recurrenceMode"],anchorDate:String(row.anchor_date),firstDueDate:String(row.first_due_date),nextDueDate:String(row.next_due_date),configuredReminderTime:String(row.configured_reminder_time).slice(0,5),timezone:String(row.timezone??"Asia/Shanghai"),firstDueAt:String(row.first_due_at),lastCompletedAt:row.last_completed_at?String(row.last_completed_at):null,lastCompletedOn:row.last_completed_on?String(row.last_completed_on):null,undoableEventId:catUndoEventId(row),nextDueAt:String(row.next_due_at),reminderLeadMinutes:Number(row.reminder_lead_minutes??0),repeatWhileOverdue:Boolean(row.repeat_while_overdue),notes:String(row.notes??""),enabled:Boolean(row.enabled),reminderId:row.reminder_id===null?null:Number(row.reminder_id),createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}
function reminderFromRow(row:Record<string,unknown>):Reminder{return{id:Number(row.id),title:String(row.title),targetType:row.target_type as Reminder["targetType"],targetId:row.target_id===null?null:Number(row.target_id),sourceType:row.source_type?String(row.source_type):null,sourceId:row.source_id===null?null:Number(row.source_id),scheduleType:row.schedule_type as Reminder["scheduleType"],startsAt:String(row.starts_at),nextDueAt:row.next_due_at?String(row.next_due_at):null,overdueAfter:row.overdue_after?String(row.overdue_after):null,dueHasExplicitTime:row.due_has_explicit_time===undefined?true:Boolean(row.due_has_explicit_time),intervalValue:row.interval_value===null?null:Number(row.interval_value),intervalUnit:row.interval_unit as Reminder["intervalUnit"],timesOfDay:jsonValue(row.times_of_day,[]),endsAt:row.ends_at?String(row.ends_at):null,timezone:String(row.timezone),note:String(row.note??""),leadTimeMinutes:Number(row.lead_time_minutes??0),repeatWhileOverdue:Boolean(row.repeat_while_overdue),deliveryChannel:(row.delivery_channel??"pwa") as Reminder["deliveryChannel"],status:(row.status??"scheduled") as Reminder["status"],sentAt:row.sent_at?String(row.sent_at):null,cancelledAt:row.cancelled_at?String(row.cancelled_at):null,isActive:Boolean(row.is_active),lastCompletedAt:row.last_completed_at?String(row.last_completed_at):null,snoozedUntil:row.snoozed_until?String(row.snoozed_until):null,lastNotifiedAt:row.last_notified_at?String(row.last_notified_at):null,createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}
function reminderOccurrenceFromRow(row:Record<string,unknown>):ReminderOccurrence{return{id:Number(row.id),reminderId:Number(row.reminder_id),action:row.action as ReminderOccurrence["action"],scheduledFor:String(row.scheduled_for),actedAt:String(row.acted_at),completedOn:row.completed_on?String(row.completed_on):null,createdEventId:row.created_event_id===null?null:Number(row.created_event_id),createdAt:String(row.created_at)};}
function notificationDeliveryFromRow(row:Record<string,unknown>):NotificationDelivery{return{id:Number(row.id),reminderId:row.reminder_id===null?null:Number(row.reminder_id),title:String(row.title),sourceType:row.source_type?String(row.source_type):null,sourceId:row.source_id===null?null:Number(row.source_id),targetType:row.target_type as NotificationDelivery["targetType"],targetId:row.target_id===null?null:Number(row.target_id),scheduledAt:String(row.scheduled_at),scheduledHasExplicitTime:row.scheduled_has_explicit_time===undefined?true:Boolean(row.scheduled_has_explicit_time),sentAt:row.sent_at?String(row.sent_at):null,status:row.status as NotificationDelivery["status"],createdAt:String(row.created_at)};}
function mealReminderRuleFromRow(row:Record<string,unknown>):MealReminderRule{return{mealType:row.meal_type as MealReminderRule["mealType"],remindAt:String(row.remind_at),enabled:Boolean(row.enabled),updatedAt:String(row.updated_at)};}
function pushSubscriptionFromRow(row:Record<string,unknown>):PushSubscriptionRecord{return{id:Number(row.id),endpoint:String(row.endpoint),p256dh:String(row.p256dh),auth:String(row.auth),createdAt:String(row.created_at),lastUsedAt:String(row.last_used_at)};}
function updateCatsRow(table:string,id:number,input:Record<string,unknown>,map:Record<string,string>,jsonKeys:string[]=[],booleanKeys:string[]=[]){const entries=Object.entries(map).filter(([key])=>input[key]!==undefined);if(!entries.length)return false;database.prepare(`UPDATE ${table} SET ${entries.map(([,column])=>`${column}=?`).join(",")},updated_at=CURRENT_TIMESTAMP WHERE id=?`).run(...entries.map(([key])=>jsonKeys.includes(key)?JSON.stringify(input[key]):booleanKeys.includes(key)?Number(input[key]):input[key] as string|number|null),id);return true;}
function listByPet<T>(table:string,mapper:(row:Record<string,unknown>)=>T,petId?:number|null,timeColumn="occurred_at"){const where=petId===null?"WHERE pet_id IS NULL":typeof petId==="number"?"WHERE pet_id=?":"";const values=typeof petId==="number"?[petId]:[];return(database.prepare(`SELECT * FROM ${table} ${where} ORDER BY ${timeColumn} DESC,id DESC`).all(...values) as Record<string,unknown>[]).map(mapper);}

export function listPets(includeInactive=false){return(database.prepare(`SELECT * FROM pets ${includeInactive?"":"WHERE is_active=1"} ORDER BY is_active DESC,name`).all() as Record<string,unknown>[]).map(petFromRow);}
export function getPet(id:number){const row=database.prepare("SELECT * FROM pets WHERE id=?").get(id) as Record<string,unknown>|undefined;return row?petFromRow(row):null;}
export function createPet(input:Omit<Pet,"id"|"createdAt"|"updatedAt">){const result=database.prepare("INSERT INTO pets(name,avatar_url,sex,birthday,adoption_date,notes,is_active) VALUES(?,?,?,?,?,?,?)").run(input.name,input.avatarUrl,input.sex,input.birthday,input.adoptionDate,input.notes,Number(input.isActive));return getPet(Number(result.lastInsertRowid))!;}
export function updatePet(id:number,input:Record<string,unknown>){updateCatsRow("pets",id,input,{name:"name",avatarUrl:"avatar_url",sex:"sex",birthday:"birthday",adoptionDate:"adoption_date",notes:"notes",isActive:"is_active"},[],["isActive"]);return getPet(id);}
export function archivePet(id:number){return database.prepare("UPDATE pets SET is_active=0,updated_at=CURRENT_TIMESTAMP WHERE id=?").run(id).changes>0;}
function catFoodItemFromRow(row:Record<string,unknown>):CatFoodItem{return{id:Number(row.id),name:String(row.name),brand:String(row.brand??""),category:row.category as CatFoodItem["category"],flavor:String(row.flavor??""),notes:String(row.notes??""),lowStockThresholdPackages:Number(row.low_stock_threshold_packages??1),restockIntervalDays:row.restock_interval_days===null?null:Number(row.restock_interval_days),restockLeadDays:Number(row.restock_lead_days??7),restockReminderTime:row.restock_reminder_time?String(row.restock_reminder_time).slice(0,5):null,restockReminderId:row.restock_reminder_id===null?null:Number(row.restock_reminder_id),archivedAt:row.archived_at?String(row.archived_at):null,createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}
function catFoodPurchaseFromRow(row:Record<string,unknown>):CatFoodPurchase{return{id:Number(row.id),itemId:Number(row.item_id),purchasedOn:String(row.purchased_on),merchant:String(row.merchant??""),packageCount:Number(row.package_count),remainingPackageCount:Number(row.remaining_package_count),amountPerPackage:Number(row.amount_per_package),amountUnit:row.amount_unit as CatFoodPurchase["amountUnit"],paidAmountMinor:Number(row.paid_amount_minor),currency:"CNY",notes:String(row.notes??""),createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}
export function listCatFoodItems(query="",includeArchived=false){const conditions=["user_id='local'"];const values:string[]=[];if(!includeArchived)conditions.push("archived_at IS NULL");if(query.trim()){conditions.push("(name LIKE ? OR brand LIKE ? OR flavor LIKE ?)");values.push(...Array(3).fill(`%${query.trim()}%`));}return(database.prepare(`SELECT * FROM cat_food_items WHERE ${conditions.join(" AND ")} ORDER BY archived_at IS NOT NULL,updated_at DESC,id DESC`).all(...values) as Record<string,unknown>[]).map(catFoodItemFromRow);}
export function getCatFoodItem(id:number){const row=database.prepare("SELECT * FROM cat_food_items WHERE id=? AND user_id='local'").get(id) as Record<string,unknown>|undefined;return row?catFoodItemFromRow(row):null;}
export function createCatFoodItem(input:NewCatFoodItem){const result=database.prepare("INSERT INTO cat_food_items(user_id,name,brand,category,flavor,notes,low_stock_threshold_packages,restock_interval_days,restock_lead_days,restock_reminder_time) VALUES('local',?,?,?,?,?,?,?,?,?)").run(input.name,input.brand,input.category,input.flavor,input.notes,input.lowStockThresholdPackages,input.restockIntervalDays,input.restockLeadDays,input.restockReminderTime);return getCatFoodItem(Number(result.lastInsertRowid))!;}
export function updateCatFoodItem(id:number,input:CatFoodItemPatch){updateCatsRow("cat_food_items",id,input,{name:"name",brand:"brand",category:"category",flavor:"flavor",notes:"notes",lowStockThresholdPackages:"low_stock_threshold_packages",restockIntervalDays:"restock_interval_days",restockLeadDays:"restock_lead_days",restockReminderTime:"restock_reminder_time",restockReminderId:"restock_reminder_id",archivedAt:"archived_at"});return getCatFoodItem(id);}
export function removeCatFoodItem(id:number){if(!getCatFoodItem(id))return null;const count=Number((database.prepare("SELECT COUNT(*) AS count FROM cat_food_purchases WHERE item_id=?").get(id) as {count:number}).count);if(count){database.prepare("UPDATE cat_food_items SET archived_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=?").run(id);return{id,action:"archived" as const};}database.prepare("DELETE FROM cat_food_items WHERE id=?").run(id);return{id,action:"deleted" as const};}
export function listCatFoodPurchases(itemId?:number){const rows=itemId===undefined?database.prepare("SELECT * FROM cat_food_purchases WHERE user_id='local' ORDER BY purchased_on DESC,id DESC").all():database.prepare("SELECT * FROM cat_food_purchases WHERE user_id='local' AND item_id=? ORDER BY purchased_on DESC,id DESC").all(itemId);return(rows as Record<string,unknown>[]).map(catFoodPurchaseFromRow);}
export function getCatFoodPurchase(id:number){const row=database.prepare("SELECT * FROM cat_food_purchases WHERE id=? AND user_id='local'").get(id) as Record<string,unknown>|undefined;return row?catFoodPurchaseFromRow(row):null;}
export function createCatFoodPurchase(input:NewCatFoodPurchase){const result=database.prepare("INSERT INTO cat_food_purchases(user_id,item_id,purchased_on,merchant,package_count,remaining_package_count,amount_per_package,amount_unit,paid_amount_minor,currency,notes) VALUES('local',?,?,?,?,?,?,?,?,?,?)").run(input.itemId,input.purchasedOn,input.merchant,input.packageCount,input.remainingPackageCount,input.amountPerPackage,input.amountUnit,input.paidAmountMinor,input.currency,input.notes);return getCatFoodPurchase(Number(result.lastInsertRowid))!;}
export function updateCatFoodPurchase(id:number,input:CatFoodPurchasePatch){updateCatsRow("cat_food_purchases",id,input,{purchasedOn:"purchased_on",merchant:"merchant",packageCount:"package_count",remainingPackageCount:"remaining_package_count",amountPerPackage:"amount_per_package",amountUnit:"amount_unit",paidAmountMinor:"paid_amount_minor",currency:"currency",notes:"notes"});return getCatFoodPurchase(id);}
export function deleteCatFoodPurchase(id:number){return database.prepare("DELETE FROM cat_food_purchases WHERE id=? AND user_id='local'").run(id).changes>0;}
export function listCatEvents(petId?:number|null){return listByPet("cat_events",catEventFromRow,petId);}
export function getCatEvent(id:number){const row=database.prepare("SELECT * FROM cat_events WHERE id=?").get(id) as Record<string,unknown>|undefined;return row?catEventFromRow(row):null;}
export function createCatEvent(input:Omit<CatEvent,"id"|"createdAt"|"updatedAt">){const result=database.prepare("INSERT INTO cat_events(pet_id,event_type,occurred_at,occurred_has_explicit_time,title,note,source_type,source_id) VALUES(?,?,?,?,?,?,?,?)").run(input.petId,input.eventType,input.occurredAt,Number(input.occurredHasExplicitTime),input.title,input.note,input.sourceType,input.sourceId);return getCatEvent(Number(result.lastInsertRowid))!;}
export function updateCatEvent(id:number,input:Record<string,unknown>){updateCatsRow("cat_events",id,input,{petId:"pet_id",eventType:"event_type",occurredAt:"occurred_at",occurredHasExplicitTime:"occurred_has_explicit_time",title:"title",note:"note",sourceType:"source_type",sourceId:"source_id"},[],["occurredHasExplicitTime"]);return getCatEvent(id);}
export function deleteCatEvent(id:number){return database.prepare("DELETE FROM cat_events WHERE id=?").run(id).changes>0;}
export function listCatSymptoms(petId?:number){return listByPet("cat_symptoms",catSymptomFromRow,petId);}
export function getCatSymptom(id:number){const row=database.prepare("SELECT * FROM cat_symptoms WHERE id=?").get(id) as Record<string,unknown>|undefined;return row?catSymptomFromRow(row):null;}
export function createCatSymptom(input:Omit<CatSymptom,"id"|"createdAt"|"updatedAt">){const r=database.prepare("INSERT INTO cat_symptoms(pet_id,occurred_at,occurred_has_explicit_time,title,severity,description,body_area,note) VALUES(?,?,?,?,?,?,?,?)").run(input.petId,input.occurredAt,Number(input.occurredHasExplicitTime),input.title,input.severity,input.description,input.bodyArea,input.note);return getCatSymptom(Number(r.lastInsertRowid))!;}
export function updateCatSymptom(id:number,input:Record<string,unknown>){updateCatsRow("cat_symptoms",id,input,{petId:"pet_id",occurredAt:"occurred_at",occurredHasExplicitTime:"occurred_has_explicit_time",title:"title",severity:"severity",description:"description",bodyArea:"body_area",note:"note"},[],["occurredHasExplicitTime"]);return getCatSymptom(id);}
export function deleteCatSymptom(id:number){return database.prepare("DELETE FROM cat_symptoms WHERE id=?").run(id).changes>0;}
export function listCatVetVisits(petId?:number){return listByPet("vet_visits",catVetVisitFromRow,petId);}
export function getCatVetVisit(id:number){const row=database.prepare("SELECT * FROM vet_visits WHERE id=?").get(id) as Record<string,unknown>|undefined;return row?catVetVisitFromRow(row):null;}
export function createCatVetVisit(input:Omit<CatVetVisit,"id"|"createdAt"|"updatedAt">){const r=database.prepare("INSERT INTO vet_visits(pet_id,occurred_at,occurred_has_explicit_time,clinic,doctor,reason,symptoms,diagnosis,examinations,treatment,prescriptions,cost,follow_up_at,notes) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)").run(input.petId,input.occurredAt,Number(input.occurredHasExplicitTime),input.clinic,input.doctor,input.reason,input.symptoms,input.diagnosis,input.examinations,input.treatment,input.prescriptions,input.cost,input.followUpAt,input.notes);return getCatVetVisit(Number(r.lastInsertRowid))!;}
export function updateCatVetVisit(id:number,input:Record<string,unknown>){updateCatsRow("vet_visits",id,input,{petId:"pet_id",occurredAt:"occurred_at",occurredHasExplicitTime:"occurred_has_explicit_time",clinic:"clinic",doctor:"doctor",reason:"reason",symptoms:"symptoms",diagnosis:"diagnosis",examinations:"examinations",treatment:"treatment",prescriptions:"prescriptions",cost:"cost",followUpAt:"follow_up_at",notes:"notes"},[],["occurredHasExplicitTime"]);return getCatVetVisit(id);}
export function deleteCatVetVisit(id:number){return database.prepare("DELETE FROM vet_visits WHERE id=?").run(id).changes>0;}
export function listCatMedications(petId?:number){return listByPet("cat_medications",catMedicationFromRow,petId,"started_at");}
export function getCatMedication(id:number){const row=database.prepare("SELECT * FROM cat_medications WHERE id=?").get(id) as Record<string,unknown>|undefined;return row?catMedicationFromRow(row):null;}
export function createCatMedication(input:Omit<CatMedication,"id"|"createdAt"|"updatedAt">){const r=database.prepare("INSERT INTO cat_medications(pet_id,name,dose,unit,frequency_text,started_at,started_has_explicit_time,ended_at,ended_has_explicit_time,reason,active,notes) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)").run(input.petId,input.name,input.dose,input.unit,input.frequencyText,input.startedAt,Number(input.startedHasExplicitTime),input.endedAt,Number(input.endedHasExplicitTime),input.reason,Number(input.active),input.notes);return getCatMedication(Number(r.lastInsertRowid))!;}
export function updateCatMedication(id:number,input:Record<string,unknown>){updateCatsRow("cat_medications",id,input,{petId:"pet_id",name:"name",dose:"dose",unit:"unit",frequencyText:"frequency_text",startedAt:"started_at",startedHasExplicitTime:"started_has_explicit_time",endedAt:"ended_at",endedHasExplicitTime:"ended_has_explicit_time",reason:"reason",active:"active",notes:"notes"},[],["active","startedHasExplicitTime","endedHasExplicitTime"]);return getCatMedication(id);}
export function deleteCatMedication(id:number){return database.prepare("DELETE FROM cat_medications WHERE id=?").run(id).changes>0;}
export function listCatMeasurements(petId?:number){return listByPet("cat_measurements",catMeasurementFromRow,petId);}
export function getCatMeasurement(id:number){const row=database.prepare("SELECT * FROM cat_measurements WHERE id=?").get(id) as Record<string,unknown>|undefined;return row?catMeasurementFromRow(row):null;}
export function createCatMeasurement(input:Omit<CatMeasurement,"id"|"createdAt"|"updatedAt">){const r=database.prepare("INSERT INTO cat_measurements(pet_id,occurred_at,occurred_has_explicit_time,measurement_type,value,unit,note) VALUES(?,?,?,?,?,?,?)").run(input.petId,input.occurredAt,Number(input.occurredHasExplicitTime),input.measurementType,input.value,input.unit,input.note);return getCatMeasurement(Number(r.lastInsertRowid))!;}
export function updateCatMeasurement(id:number,input:Record<string,unknown>){updateCatsRow("cat_measurements",id,input,{petId:"pet_id",occurredAt:"occurred_at",occurredHasExplicitTime:"occurred_has_explicit_time",measurementType:"measurement_type",value:"value",unit:"unit",note:"note"},[],["occurredHasExplicitTime"]);return getCatMeasurement(id);}
export function deleteCatMeasurement(id:number){return database.prepare("DELETE FROM cat_measurements WHERE id=?").run(id).changes>0;}

export function listCatRoutines(input:{scope?:string;petId?:number|null;enabledOnly?:boolean}={}){const c:string[]=[],v:Array<string|number>=[];if(input.scope){c.push("scope=?");v.push(input.scope);}if(input.petId===null)c.push("pet_id IS NULL");else if(typeof input.petId==="number"){c.push("pet_id=?");v.push(input.petId);}if(input.enabledOnly)c.push("enabled=1");return(database.prepare(`SELECT * FROM cat_routines ${c.length?`WHERE ${c.join(" AND ")}`:""} ORDER BY enabled DESC,next_due_at,id`).all(...v) as Record<string,unknown>[]).map(catRoutineFromRow);}
export function getCatRoutine(id:number){const row=database.prepare("SELECT * FROM cat_routines WHERE id=?").get(id) as Record<string,unknown>|undefined;return row?catRoutineFromRow(row):null;}
type CatCompletionUndo = {
  eventId: number;
  nextDueAt: string;
  previousCompletedOn: string | null;
  before: Pick<CatRoutine, "anchorDate" | "nextDueDate" | "nextDueAt" | "lastCompletedAt" | "lastCompletedOn">;
  reminder: Pick<Reminder, "id" | "nextDueAt" | "lastCompletedAt" | "status" | "sentAt" | "cancelledAt" | "snoozedUntil" | "lastNotifiedAt" | "isActive"> | null;
};

function readCatCompletionUndo(id: number) {
  const row = database.prepare("SELECT completion_undo FROM cat_routines WHERE id=?").get(id) as { completion_undo: string | null } | undefined;
  return row?.completion_undo ? JSON.parse(row.completion_undo) as CatCompletionUndo : null;
}

export function completeCatRoutineOccurrence(id:number, expected:Pick<CatRoutine,"nextDueAt"|"lastCompletedAt">, completion:CatRoutineCompletion){
  database.exec("BEGIN IMMEDIATE");
  try {
    const routine=getCatRoutine(id);
    if(!routine?.enabled || routine.nextDueAt!==expected.nextDueAt || routine.lastCompletedAt!==expected.lastCompletedAt
      || (routine.lastCompletedOn && routine.lastCompletedOn >= completion.completedOn)){database.exec("ROLLBACK");return null;}
    const reminder = routine.reminderId ? getReminder(routine.reminderId) : null;
    if (routine.reminderId && !reminder) throw new Error("Routine reminder not found");
    const { completedOn, occurredAt, previousCompletedOn, ...schedule } = completion;
    const event=createCatEvent({petId:routine.scope==="cat"?routine.petId:null,eventType:routine.scope==="cat"?"care":"cleaning",occurredAt,occurredHasExplicitTime:false,title:routine.title,note:routine.notes,sourceType:"cat_routine",sourceId:id});
    const { anchorDate, nextDueDate, nextDueAt, lastCompletedAt, lastCompletedOn } = routine;
    const before = { anchorDate, nextDueDate, nextDueAt, lastCompletedAt, lastCompletedOn };
    const previousReminder = reminder && {
      id: reminder.id, nextDueAt: reminder.nextDueAt, lastCompletedAt: reminder.lastCompletedAt, status: reminder.status,
      sentAt: reminder.sentAt, cancelledAt: reminder.cancelledAt, snoozedUntil: reminder.snoozedUntil,
      lastNotifiedAt: reminder.lastNotifiedAt, isActive: reminder.isActive,
    };
    const receipt: CatCompletionUndo = { eventId:event.id, nextDueAt:schedule.nextDueAt, previousCompletedOn, before, reminder:previousReminder };
    const updated=updateCatRoutine(id,{...schedule,lastCompletedOn:completedOn,completionUndo:JSON.stringify(receipt)})!;
    if(reminder){
      createReminderOccurrence({reminderId:reminder.id,action:"completed",scheduledFor:routine.nextDueAt,actedAt:schedule.lastCompletedAt!,completedOn,createdEventId:event.id});
      updateReminder(reminder.id,{nextDueAt:schedule.nextDueAt,lastCompletedAt:schedule.lastCompletedAt,status:"scheduled",sentAt:null,cancelledAt:null,snoozedUntil:null,lastNotifiedAt:null,isActive:true});
    }
    database.exec("COMMIT");return {routine:updated,event};
  }catch(error){database.exec("ROLLBACK");throw error;}
}

export function changeCatCompletion(eventId: number, edit: CatCompletionEdit | { deleteHistory: true } | null) {
  database.exec("BEGIN IMMEDIATE");
  try {
    const event = getCatEvent(eventId);
    if (!event || !["cat_routine","reminder"].includes(event.sourceType ?? "")) { database.exec("ROLLBACK"); return null; }
    const routine = event.sourceType === "cat_routine" && event.sourceId ? getCatRoutine(event.sourceId) : null;
    const receipt = routine ? readCatCompletionUndo(routine.id) : null;
    const reminder = routine?.reminderId ? getReminder(routine.reminderId) : null;
    const latest = routine?.enabled && receipt?.eventId === eventId && Date.parse(receipt.nextDueAt) === Date.parse(routine.nextDueAt)
      && (!routine.reminderId && !receipt.reminder || (reminder?.isActive && reminder.id === receipt.reminder?.id && reminder.nextDueAt === routine.nextDueAt
        && reminder.lastCompletedAt === routine.lastCompletedAt && !reminder.snoozedUntil));
    const deleting = !edit || "deleteHistory" in edit;
    if (deleting) {
      if (!edit && !latest) { database.exec("ROLLBACK"); return null; }
      database.prepare("DELETE FROM reminder_occurrences WHERE created_event_id=? AND action='completed'").run(eventId);
      deleteCatEvent(eventId);
      if(latest){
        updateCatRoutine(routine.id,{...receipt.before,completionUndo:null});
        if (receipt.reminder) updateReminder(receipt.reminder.id,receipt.reminder);
      }
    } else {
      const { completedOn, ...patch } = edit;
      if (latest && completedOn !== routine.lastCompletedOn) {
        if (receipt.previousCompletedOn && completedOn <= receipt.previousCompletedOn) { database.exec("ROLLBACK"); return null; }
        if (routine.recurrenceMode === "completion") {
          const nextDueDate = addCalendarInterval(completedOn,routine.intervalValue,routine.intervalUnit);
          const nextDueAt = zonedDateTimeToUtc(nextDueDate,routine.configuredReminderTime,routine.timezone);
          updateCatRoutine(routine.id,{lastCompletedOn:completedOn,anchorDate:completedOn,nextDueDate,nextDueAt,completionUndo:JSON.stringify({...receipt,nextDueAt})});
          if (reminder) updateReminder(reminder.id,{nextDueAt,status:"scheduled",sentAt:null,lastNotifiedAt:null});
        } else updateCatRoutine(routine.id,{lastCompletedOn:completedOn});
      }
      updateCatEvent(eventId,patch);
      database.prepare("UPDATE reminder_occurrences SET completed_on=? WHERE created_event_id=? AND action='completed'").run(completedOn,eventId);
    }
    database.exec("COMMIT");
    return deleting ? event : getCatEvent(eventId);
  } catch (error) { database.exec("ROLLBACK"); throw error; }
}
export function createCatRoutine(input:Omit<CatRoutine,"id"|"lastCompletedAt"|"createdAt"|"updatedAt">){const r=database.prepare("INSERT INTO cat_routines(scope,pet_id,title,interval_value,interval_unit,recurrence_mode,anchor_date,first_due_date,next_due_date,configured_reminder_time,timezone,first_due_at,next_due_at,reminder_lead_minutes,repeat_while_overdue,notes,enabled,reminder_id) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)").run(input.scope,input.petId,input.title,input.intervalValue,input.intervalUnit,input.recurrenceMode,input.anchorDate,input.firstDueDate,input.nextDueDate,input.configuredReminderTime,input.timezone,input.firstDueAt,input.nextDueAt,input.reminderLeadMinutes,Number(input.repeatWhileOverdue),input.notes,Number(input.enabled),input.reminderId);return getCatRoutine(Number(r.lastInsertRowid))!;}
export function updateCatRoutine(id:number,input:Record<string,unknown>){updateCatsRow("cat_routines",id,input,{scope:"scope",petId:"pet_id",title:"title",intervalValue:"interval_value",intervalUnit:"interval_unit",recurrenceMode:"recurrence_mode",anchorDate:"anchor_date",firstDueDate:"first_due_date",nextDueDate:"next_due_date",configuredReminderTime:"configured_reminder_time",timezone:"timezone",firstDueAt:"first_due_at",lastCompletedAt:"last_completed_at",lastCompletedOn:"last_completed_on",completionUndo:"completion_undo",nextDueAt:"next_due_at",reminderLeadMinutes:"reminder_lead_minutes",repeatWhileOverdue:"repeat_while_overdue",notes:"notes",enabled:"enabled",reminderId:"reminder_id"},[],["enabled","repeatWhileOverdue"]);return getCatRoutine(id);}
export function deleteCatRoutine(id:number){return database.prepare("DELETE FROM cat_routines WHERE id=?").run(id).changes>0;}
export function archiveCatRoutine(id:number){return database.prepare("UPDATE cat_routines SET enabled=0,updated_at=CURRENT_TIMESTAMP WHERE id=?").run(id).changes>0;}

export function listReminders(input:{targetType?:string;targetId?:number|null;activeOnly?:boolean;dueBefore?:string}={}){const c:string[]=[],v:Array<string|number>=[];if(input.targetType){c.push("target_type=?");v.push(input.targetType);}if(input.targetId===null)c.push("target_id IS NULL");else if(typeof input.targetId==="number"){c.push("target_id=?");v.push(input.targetId);}if(input.activeOnly)c.push("is_active=1");if(input.dueBefore){c.push("COALESCE(snoozed_until,next_due_at)<=?");v.push(input.dueBefore);}return(database.prepare(`SELECT * FROM reminders ${c.length?`WHERE ${c.join(" AND ")}`:""} ORDER BY COALESCE(snoozed_until,next_due_at),id`).all(...v) as Record<string,unknown>[]).map(reminderFromRow);}
export function getReminder(id:number){const row=database.prepare("SELECT * FROM reminders WHERE id=?").get(id) as Record<string,unknown>|undefined;return row?reminderFromRow(row):null;}
export function createReminder(input:Omit<Reminder,"id"|"overdueAfter"|"lastCompletedAt"|"snoozedUntil"|"lastNotifiedAt"|"sentAt"|"cancelledAt"|"createdAt"|"updatedAt">&{overdueAfter?:string|null}){const r=database.prepare("INSERT INTO reminders(title,target_type,target_id,source_type,source_id,schedule_type,starts_at,next_due_at,overdue_after,due_has_explicit_time,interval_value,interval_unit,times_of_day,ends_at,timezone,note,lead_time_minutes,repeat_while_overdue,delivery_channel,status,is_active) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)").run(input.title,input.targetType,input.targetId,input.sourceType,input.sourceId,input.scheduleType,input.startsAt,input.nextDueAt,input.overdueAfter??null,Number(input.dueHasExplicitTime),input.intervalValue,input.intervalUnit,JSON.stringify(input.timesOfDay),input.endsAt,input.timezone,input.note,input.leadTimeMinutes,Number(input.repeatWhileOverdue),input.deliveryChannel??"pwa",input.status,Number(input.isActive));return getReminder(Number(r.lastInsertRowid))!;}
export function updateReminder(id:number,input:Record<string,unknown>){updateCatsRow("reminders",id,input,{title:"title",targetType:"target_type",targetId:"target_id",sourceType:"source_type",sourceId:"source_id",scheduleType:"schedule_type",startsAt:"starts_at",nextDueAt:"next_due_at",overdueAfter:"overdue_after",dueHasExplicitTime:"due_has_explicit_time",intervalValue:"interval_value",intervalUnit:"interval_unit",timesOfDay:"times_of_day",endsAt:"ends_at",timezone:"timezone",note:"note",leadTimeMinutes:"lead_time_minutes",repeatWhileOverdue:"repeat_while_overdue",deliveryChannel:"delivery_channel",status:"status",sentAt:"sent_at",cancelledAt:"cancelled_at",isActive:"is_active",lastCompletedAt:"last_completed_at",snoozedUntil:"snoozed_until",lastNotifiedAt:"last_notified_at"},["timesOfDay"],["isActive","dueHasExplicitTime","repeatWhileOverdue"]);return getReminder(id);}
export function deleteReminder(id:number){return database.prepare("DELETE FROM reminders WHERE id=?").run(id).changes>0;}
export function listReminderOccurrences(range: { from: string; to: string }, date?: string) {
  const filter = date ? "(completed_on=? OR (completed_on IS NULL AND acted_at>=? AND acted_at<?))" : "acted_at>=? AND acted_at<?";
  return (database.prepare(`SELECT * FROM reminder_occurrences WHERE action='completed' AND ${filter} ORDER BY acted_at,id`).all(...(date?[date]:[]),range.from,range.to) as Record<string, unknown>[]).map(reminderOccurrenceFromRow);
}
export function createReminderOccurrence(input:Omit<ReminderOccurrence,"id"|"createdAt">){const r=database.prepare("INSERT INTO reminder_occurrences(reminder_id,action,scheduled_for,acted_at,completed_on,created_event_id) VALUES(?,?,?,?,?,?)").run(input.reminderId,input.action,input.scheduledFor,input.actedAt,input.completedOn??null,input.createdEventId);return reminderOccurrenceFromRow(database.prepare("SELECT * FROM reminder_occurrences WHERE id=?").get(Number(r.lastInsertRowid)) as Record<string,unknown>);}
export function getReminderOccurrence(reminderId: number, occurrenceId: number) {
  const row = database.prepare("SELECT * FROM reminder_occurrences WHERE id=? AND reminder_id=?").get(occurrenceId,reminderId);
  return row ? reminderOccurrenceFromRow(row) : null;
}
export function correctReminderCompletion(reminderId: number, occurrenceId: number, completedOn: string, schedule?: { expectedNextDueAt: string | null; nextDueAt: string | null; isActive: boolean }) {
  database.exec("BEGIN IMMEDIATE");
  try {
    const occurrence = getReminderOccurrence(reminderId,occurrenceId);
    const reminder = getReminder(reminderId);
    if (!reminder || occurrence?.action !== "completed" || occurrence.createdEventId !== null
      || (schedule && (reminder.status==="cancelled" || reminder.lastCompletedAt !== occurrence.actedAt || reminder.nextDueAt !== schedule.expectedNextDueAt || reminder.snoozedUntil))) {
      database.exec("ROLLBACK"); return false;
    }
    if (schedule) updateReminder(reminderId,{nextDueAt:schedule.nextDueAt,isActive:schedule.isActive,status:"scheduled",sentAt:null,lastNotifiedAt:null});
    database.prepare("UPDATE reminder_occurrences SET completed_on=? WHERE id=?").run(completedOn,occurrenceId);
    database.exec("COMMIT"); return true;
  } catch (error) { database.exec("ROLLBACK"); throw error; }
}

function relationPersonFromRow(row:Record<string,unknown>):RelationPerson{const photoCrop=readRelationPhotoCrop(row.photo_crop);return{id:Number(row.id),...(photoCrop?{photoCrop}:{}),name:String(row.name),nickname:row.nickname?String(row.nickname):null,relationLabel:row.relation_label?String(row.relation_label):null,closenessRank:row.closeness_rank===null||row.closeness_rank===undefined?null:Number(row.closeness_rank) as RelationPerson["closenessRank"],relationshipStatus:(row.relationship_status??"active") as RelationPerson["relationshipStatus"],photoPath:row.photo_path?String(row.photo_path):null,birthday:row.birthday?String(row.birthday):null,...(row.birthday_day_id!=null?{birthdayDayId:Number(row.birthday_day_id)}:{}),likes:row.likes?String(row.likes):null,avoid:row.avoid?String(row.avoid):null,note:row.note?String(row.note):null,archivedAt:row.archived_at?String(row.archived_at):null,createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}
function relationEventFromRow(row:Record<string,unknown>):RelationEvent{const id=Number(row.id);const parties=(database.prepare("SELECT * FROM relation_event_parties WHERE event_id=? ORDER BY id").all(id) as Record<string,unknown>[]).map(p=>({id:Number(p.id),partyType:p.party_type as "self"|"person",personId:p.person_id===null?null:Number(p.person_id),shareAmountMinor:p.share_amount_minor===null?null:Number(p.share_amount_minor),paidAmountMinor:p.paid_amount_minor===null?null:Number(p.paid_amount_minor)}));const items=(database.prepare("SELECT * FROM relation_event_items WHERE event_id=? ORDER BY sort_order,id").all(id) as Record<string,unknown>[]).map(i=>({id:Number(i.id),label:String(i.label),amountMinor:i.amount_minor===null?null:Number(i.amount_minor),sortOrder:Number(i.sort_order)}));const flows=(database.prepare("SELECT * FROM relation_event_flows WHERE event_id=? ORDER BY id").all(id) as Record<string,unknown>[]).map(f=>({id:Number(f.id),fromPartyId:Number(f.from_party_id),toPartyId:Number(f.to_party_id),flowType:f.flow_type as RelationEvent["flows"][number]["flowType"],amountMinor:Number(f.amount_minor),settlesFlowId:f.settles_flow_id===null?null:Number(f.settles_flow_id),note:f.note?String(f.note):null}));return{id,eventType:row.event_type as RelationEvent["eventType"],...(row.courtesies?{courtesies:JSON.parse(String(row.courtesies))}:{}),...(row.gift_direction==="out"||row.gift_direction==="in"?{giftDirection:row.gift_direction}:{}),...(row.gift_tracked ? {giftTracked:true,giftPurchasedOn:row.gift_purchased_on==null?null:String(row.gift_purchased_on),giftSentOn:row.gift_sent_on==null?null:String(row.gift_sent_on),giftDayId:row.gift_day_id==null?null:Number(row.gift_day_id),giftOccasionOn:row.gift_occasion_on==null?null:String(row.gift_occasion_on),giftMeetingId:row.gift_meeting_id==null?null:Number(row.gift_meeting_id)} : {}),title:String(row.title),note:row.note?String(row.note):null,occurredAt:String(row.occurred_at),occurredHasExplicitTime:Boolean(row.occurred_has_explicit_time),currency:"CNY",totalAmountMinor:row.total_amount_minor===null?null:Number(row.total_amount_minor),isInPerson:row.is_in_person===null?null:Boolean(row.is_in_person),parties,items,flows,createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}
export function listRelationPeople(input:{query?:string;includeArchived?:boolean;relationshipStatus?:"active"|"ended";birthdayDayId?:number}={}){const clauses=[input.includeArchived?"1=1":"archived_at IS NULL"];const args:(string|number|null)[]=[];if(input.query){clauses.push("(name LIKE ? OR nickname LIKE ? OR relation_label LIKE ?)");const q=`%${input.query}%`;args.push(q,q,q);}if(input.relationshipStatus){clauses.push("relationship_status=?");args.push(input.relationshipStatus);}if(input.birthdayDayId!==undefined){clauses.push("birthday_day_id=?");args.push(input.birthdayDayId);}return(database.prepare(`SELECT * FROM relation_people WHERE ${clauses.join(" AND ")} ORDER BY updated_at DESC,id DESC`).all(...args) as Record<string,unknown>[]).map(relationPersonFromRow);}
export function getRelationPerson(id:number){const row=database.prepare("SELECT * FROM relation_people WHERE id=?").get(id) as Record<string,unknown>|undefined;return row?relationPersonFromRow(row):null;}
export function createRelationPerson(input:NewRelationPerson){const r=database.prepare("INSERT INTO relation_people(name,nickname,relation_label,closeness_rank,relationship_status,birthday,birthday_day_id,likes,avoid,note) VALUES(?,?,?,?,?,?,?,?,?,?)").run(input.name,input.nickname,input.relationLabel,input.closenessRank,input.relationshipStatus,input.birthday,input.birthdayDayId??null,input.likes,input.avoid,input.note);return getRelationPerson(Number(r.lastInsertRowid))!;}
export function updateRelationPerson(id:number,input:RelationPersonPatch){const current=getRelationPerson(id);if(!current)return null;const next={...current,...Object.fromEntries(Object.entries(input).filter(([,value])=>value!==undefined)),updatedAt:new Date().toISOString()};database.prepare("UPDATE relation_people SET name=?,nickname=?,relation_label=?,closeness_rank=?,relationship_status=?,photo_path=?,photo_crop=?,birthday=?,birthday_day_id=?,likes=?,avoid=?,note=?,archived_at=?,updated_at=? WHERE id=?").run(next.name,next.nickname,next.relationLabel,next.closenessRank,next.relationshipStatus,next.photoPath,next.photoCrop?JSON.stringify(next.photoCrop):null,next.birthday,next.birthdayDayId??null,next.likes,next.avoid,next.note,next.archivedAt,next.updatedAt,id);return getRelationPerson(id);}
export function listRelationEvents(input:{personId?:number;from?:string;to?:string;limit?:number;pendingGifts?:boolean;includeMeetingId?:number;beforeId?:number}={}){const clauses=["1=1"],args:(string|number|null)[]=[];if(input.personId){clauses.push("id IN (SELECT event_id FROM relation_event_parties WHERE person_id=?)");args.push(input.personId);}if(input.from){clauses.push("occurred_at>=?");args.push(input.from);}if(input.to){clauses.push("occurred_at<?");args.push(input.to);}if(input.pendingGifts){clauses.push(input.includeMeetingId ? "gift_tracked=1 AND (gift_sent_on IS NULL OR gift_meeting_id=?)" : "gift_tracked=1 AND gift_sent_on IS NULL");if(input.includeMeetingId)args.push(input.includeMeetingId);}if(input.beforeId!==undefined){clauses.push("id<?");args.push(input.beforeId);}args.push(Math.min(Math.max(input.limit??200,1),500));return(database.prepare(`SELECT * FROM relation_events WHERE ${clauses.join(" AND ")} ORDER BY ${input.pendingGifts&&input.includeMeetingId?"gift_meeting_id IS NULL,":""}${input.beforeId!==undefined?"id DESC":"occurred_at DESC,id DESC"} LIMIT ?`).all(...args) as Record<string,unknown>[]).map(relationEventFromRow);}
export function getRelationEvent(id:number){const row=database.prepare("SELECT * FROM relation_events WHERE id=?").get(id) as Record<string,unknown>|undefined;if(!row)return null;const result=relationEventFromRow(row);if(result.eventType==="interaction"&&result.isInPerson)result.sentGiftIds=(database.prepare("SELECT id FROM relation_events WHERE gift_meeting_id=? ORDER BY id").all(id)).map(g=>Number(g.id));return result;}
function writeRelationChildren(eventId:number,input:RelationEventInput){
  if(input.courtesies!==undefined)database.prepare("UPDATE relation_events SET courtesies=? WHERE id=?").run(input.courtesies.length?JSON.stringify(input.courtesies):null,eventId);
  const partyIds=new Map<string,number>();for(const party of input.parties){const r=database.prepare("INSERT INTO relation_event_parties(event_id,party_type,person_id,share_amount_minor,paid_amount_minor) VALUES(?,?,?,?,?)").run(eventId,party.partyType,party.personId,party.shareAmountMinor,party.paidAmountMinor);partyIds.set(party.key,Number(r.lastInsertRowid));}for(const item of input.items)database.prepare("INSERT INTO relation_event_items(event_id,label,amount_minor,sort_order) VALUES(?,?,?,?)").run(eventId,item.label,item.amountMinor,item.sortOrder);for(const flow of input.flows)database.prepare("INSERT INTO relation_event_flows(event_id,from_party_id,to_party_id,flow_type,amount_minor,settles_flow_id,note) VALUES(?,?,?,?,?,?,?)").run(eventId,partyIds.get(flow.fromKey)!,partyIds.get(flow.toKey)!,flow.flowType,flow.amountMinor,flow.settlesFlowId,flow.note);}
function writeRelationGiftProgress(id:number,input:RelationEventInput,saved?:Record<string,unknown>){
  const tracked=Boolean(saved?.gift_tracked)||input.giftTracked===true;
  const ids=new Set(input.parties.flatMap(p=>p.personId===null?[]:[p.personId]));
  function recipientsPresent(giftId:number,meetingId:number){
    return !database.prepare("SELECT 1 FROM relation_event_parties p WHERE p.event_id=? AND p.party_type='person' AND NOT EXISTS(SELECT 1 FROM relation_event_parties m WHERE m.event_id=? AND m.person_id=p.person_id)").get(giftId,meetingId);
  }
  if(tracked){
    if(input.eventType!=="gift"||input.giftDirection!=="out"||input.isInPerson===true)throw new ConflictError("只有送出的礼物可记录进度；见面请单独记");
    const previous=(key:string)=>saved?.[key]==null?null:String(saved[key]);
    const purchased=input.giftPurchasedOn===undefined?previous("gift_purchased_on"):input.giftPurchasedOn;
    const sent=input.giftSentOn===undefined?previous("gift_sent_on"):input.giftSentOn;
    const day=input.giftDayId===undefined?(saved?.gift_day_id==null?null:Number(saved.gift_day_id)):input.giftDayId;
    const occasion=input.giftOccasionOn===undefined?previous("gift_occasion_on"):input.giftOccasionOn;
    const meeting=saved?.gift_meeting_id;
    if(day!=null&&!database.prepare("SELECT 1 FROM important_dates WHERE id=? AND user_id='local'").get(day))throw new ConflictError("关联的 Days 日期不存在");
    if(occasion&&day==null&&input.giftOccasionOn!==undefined)throw new ConflictError("请先选关联的 Days 日期");
    if(purchased&&sent&&purchased>sent)throw new ConflictError("送出日期不能早于购买日期");
    if(meeting!=null&&(sent!==previous("gift_sent_on")||!recipientsPresent(id,Number(meeting))))throw new ConflictError("请在关联的见面记录里修改送出日期或先解除关联");
    database.prepare("UPDATE relation_events SET gift_tracked=1,gift_purchased_on=?,gift_sent_on=?,gift_day_id=?,gift_occasion_on=? WHERE id=?").run(purchased,sent,day,occasion,id);
  } else if(input.giftPurchasedOn!=null||input.giftSentOn!=null||input.giftDayId!=null||input.giftOccasionOn!=null){
    throw new ConflictError("请先启用礼物进度");
  }
  const existing=database.prepare("SELECT id,gift_sent_on FROM relation_events WHERE gift_meeting_id=?").all(id);
  const requested=input.sentGiftIds??existing.map(row=>Number(row.id));
  if(!requested.length&&!existing.length)return;
  if(requested.length&&(input.eventType!=="interaction"||input.isInPerson!==true||!ids.size))throw new ConflictError("只有见面可以关联已送礼物");
  const priorDay=existing[0]?.gift_sent_on;
  const meetingOn=input.meetingOn??(saved?.occurred_at===input.occurredAt&&typeof priorDay==="string"?priorDay:dateInEvaOrbit(new Date(input.occurredAt)));
  const linked=new Set(requested);
  for(const old of existing)if(!linked.has(Number(old.id)))database.prepare("UPDATE relation_events SET gift_meeting_id=NULL,updated_at=? WHERE id=?").run(new Date().toISOString(),Number(old.id));
  for(const giftId of requested){
    const gift=database.prepare("SELECT gift_tracked,gift_meeting_id,gift_sent_on,gift_purchased_on FROM relation_events WHERE id=? AND user_id='local'").get(giftId);
    if(!gift?.gift_tracked||(gift.gift_meeting_id!=null&&Number(gift.gift_meeting_id)!==id)||(gift.gift_meeting_id==null&&gift.gift_sent_on!=null)||!recipientsPresent(giftId,id))throw new ConflictError("此礼物已送出，或收礼人不在本次见面中");
    if(typeof gift.gift_purchased_on==="string"&&gift.gift_purchased_on>meetingOn)throw new ConflictError("见面日期不能早于礼物购买日期");
    database.prepare("UPDATE relation_events SET gift_meeting_id=?,gift_sent_on=?,updated_at=? WHERE id=? AND (gift_meeting_id IS NOT ? OR gift_sent_on IS NOT ?)").run(id,meetingOn,new Date().toISOString(),giftId,id,meetingOn);
  }
}

export function createRelationEvent(input:RelationEventInput){database.exec("BEGIN");try{const r=database.prepare("INSERT INTO relation_events(event_type,title,note,occurred_at,occurred_has_explicit_time,currency,total_amount_minor,is_in_person,gift_direction) VALUES(?,?,?,?,?,?,?,?,?)").run(input.eventType,input.title,input.note,input.occurredAt,Number(input.occurredHasExplicitTime),input.currency,input.totalAmountMinor,input.isInPerson===null?null:Number(input.isInPerson),input.giftDirection??null);const id=Number(r.lastInsertRowid);writeRelationChildren(id,input);writeRelationGiftProgress(id,input);database.exec("COMMIT");return getRelationEvent(id)!;}catch(error){database.exec("ROLLBACK");throw error;}}
export function updateRelationEvent(id:number,input:RelationEventInput){database.exec("BEGIN IMMEDIATE");try{const saved=database.prepare("SELECT * FROM relation_events WHERE id=?").get(id);if(!saved){database.exec("COMMIT");return null;}if(saved.courtesies!=null&&input.courtesies===undefined)throw new ConflictError("请使用支持双向人情明细的版本编辑。");if(saved.gift_direction!=null&&input.giftDirection==null)throw new ConflictError("此记录需要使用支持礼物明细的版本编辑。");database.prepare("DELETE FROM relation_event_flows WHERE event_id=?").run(id);database.prepare("DELETE FROM relation_event_items WHERE event_id=?").run(id);database.prepare("DELETE FROM relation_event_parties WHERE event_id=?").run(id);database.prepare("UPDATE relation_events SET event_type=?,title=?,note=?,occurred_at=?,occurred_has_explicit_time=?,currency=?,total_amount_minor=?,is_in_person=?,gift_direction=?,updated_at=? WHERE id=?").run(input.eventType,input.title,input.note,input.occurredAt,Number(input.occurredHasExplicitTime),input.currency,input.totalAmountMinor,input.isInPerson===null?null:Number(input.isInPerson),input.giftDirection??null,new Date().toISOString(),id);writeRelationChildren(id,input);writeRelationGiftProgress(id,input,saved);database.exec("COMMIT");return getRelationEvent(id);}catch(error){database.exec("ROLLBACK");throw error;}}
export function deleteRelationEvent(id:number){return database.prepare("DELETE FROM relation_events WHERE id=?").run(id).changes>0;}
function memoryNoteFromRow(row:Record<string,unknown>):PersonMemoryNote{return{id:Number(row.id),personId:Number(row.person_id),content:String(row.content),createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}
export function listPersonMemoryNotes(personId:number,page?:{beforeId:number;limit:number}){return(database.prepare(page?"SELECT * FROM person_memory_notes WHERE person_id=? AND id<? ORDER BY id DESC LIMIT ?":"SELECT * FROM person_memory_notes WHERE person_id=? ORDER BY created_at DESC,id DESC").all(...(page?[personId,page.beforeId,Math.min(Math.max(page.limit,1),500)]:[personId])) as Record<string,unknown>[]).map(memoryNoteFromRow);}
export function getPersonMemoryNote(id:number){const row=database.prepare("SELECT * FROM person_memory_notes WHERE id=?").get(id) as Record<string,unknown>|undefined;return row?memoryNoteFromRow(row):null;}
export function createPersonMemoryNote(personId:number,content:string){const r=database.prepare("INSERT INTO person_memory_notes(person_id,content) VALUES(?,?)").run(personId,content);return memoryNoteFromRow(database.prepare("SELECT * FROM person_memory_notes WHERE id=?").get(Number(r.lastInsertRowid)) as Record<string,unknown>);}
export function updatePersonMemoryNote(id:number,content:string){database.prepare("UPDATE person_memory_notes SET content=?,updated_at=? WHERE id=?").run(content,new Date().toISOString(),id);const row=database.prepare("SELECT * FROM person_memory_notes WHERE id=?").get(id) as Record<string,unknown>|undefined;return row?memoryNoteFromRow(row):null;}
export function deletePersonMemoryNote(id:number){return database.prepare("DELETE FROM person_memory_notes WHERE id=?").run(id).changes>0;}
export function listNotificationDeliveries(limit=100){return(database.prepare("SELECT * FROM notification_deliveries ORDER BY created_at DESC,id DESC LIMIT ?").all(limit) as Record<string,unknown>[]).map(notificationDeliveryFromRow);}
export function createNotificationDelivery(input:Omit<NotificationDelivery,"id"|"createdAt">){const r=database.prepare("INSERT INTO notification_deliveries(reminder_id,title,source_type,source_id,target_type,target_id,scheduled_at,scheduled_has_explicit_time,sent_at,status) VALUES(?,?,?,?,?,?,?,?,?,?)").run(input.reminderId,input.title,input.sourceType,input.sourceId,input.targetType,input.targetId,input.scheduledAt,Number(input.scheduledHasExplicitTime),input.sentAt,input.status);return notificationDeliveryFromRow(database.prepare("SELECT * FROM notification_deliveries WHERE id=?").get(Number(r.lastInsertRowid)) as Record<string,unknown>);}
export function listMealReminderRules(){return(database.prepare("SELECT * FROM meal_reminder_rules ORDER BY CASE meal_type WHEN 'breakfast' THEN 1 WHEN 'lunch' THEN 2 ELSE 3 END").all() as Record<string,unknown>[]).map(mealReminderRuleFromRow);}
export function updateMealReminderRules(input:Array<Pick<MealReminderRule,"mealType"|"remindAt"|"enabled">>){const update=database.prepare("UPDATE meal_reminder_rules SET remind_at=?,enabled=?,updated_at=CURRENT_TIMESTAMP WHERE meal_type=?");for(const rule of input)update.run(rule.remindAt,Number(rule.enabled),rule.mealType);return listMealReminderRules();}
export function listPushSubscriptions(){return(database.prepare("SELECT * FROM push_subscriptions ORDER BY id").all() as Record<string,unknown>[]).map(pushSubscriptionFromRow);}
export function upsertPushSubscription(input:Pick<PushSubscriptionRecord,"endpoint"|"p256dh"|"auth">){database.prepare("INSERT INTO push_subscriptions(endpoint,p256dh,auth) VALUES(?,?,?) ON CONFLICT(endpoint) DO UPDATE SET p256dh=excluded.p256dh,auth=excluded.auth,last_used_at=CURRENT_TIMESTAMP").run(input.endpoint,input.p256dh,input.auth);return pushSubscriptionFromRow(database.prepare("SELECT * FROM push_subscriptions WHERE endpoint=?").get(input.endpoint) as Record<string,unknown>);}
export function deletePushSubscription(endpoint:string){return database.prepare("DELETE FROM push_subscriptions WHERE endpoint=?").run(endpoint).changes>0;}

export function getNutritionSettings(date:string){const row=database.prepare("SELECT * FROM daily_nutrition_summaries WHERE date=?").get(date) as Record<string,unknown>|undefined;return{restingEnergyKcal:row?.resting_energy_kcal===null||row?.resting_energy_kcal===undefined?null:Number(row.resting_energy_kcal),activeEnergyKcal:row?.active_energy_kcal===null||row?.active_energy_kcal===undefined?null:Number(row.active_energy_kcal),notes:row?String(row.notes):""};}
export function listNutritionSettings(limit=30){const size=Math.min(Math.max(Math.trunc(limit),1),90);return(database.prepare("SELECT date,resting_energy_kcal,active_energy_kcal,notes FROM daily_nutrition_summaries WHERE resting_energy_kcal IS NOT NULL OR active_energy_kcal IS NOT NULL ORDER BY date DESC LIMIT ?").all(size) as Record<string,unknown>[]).map((row)=>({date:String(row.date),restingEnergyKcal:row.resting_energy_kcal===null||row.resting_energy_kcal===undefined?null:Number(row.resting_energy_kcal),activeEnergyKcal:row.active_energy_kcal===null||row.active_energy_kcal===undefined?null:Number(row.active_energy_kcal),notes:String(row.notes??"")}));}
export function updateNutritionSettings(date:string,input:{restingEnergyKcal:number|null;activeEnergyKcal:number|null;notes:string}){database.prepare("INSERT INTO daily_nutrition_summaries(date,resting_energy_kcal,active_energy_kcal,notes) VALUES(?,?,?,?) ON CONFLICT(date) DO UPDATE SET resting_energy_kcal=excluded.resting_energy_kcal,active_energy_kcal=excluded.active_energy_kcal,notes=excluded.notes,updated_at=CURRENT_TIMESTAMP").run(date,input.restingEnergyKcal,input.activeEnergyKcal,input.notes);}

function subscriptionPaymentFromRow(row:Record<string,unknown>):SubscriptionPayment{return{id:Number(row.id),subscriptionId:Number(row.subscription_id),purchaseKey:row.purchase_key?String(row.purchase_key):null,validUntil:row.valid_until?String(row.valid_until):null,purchasedValue:row.purchased_value==null?null:Number(row.purchased_value),purchasedUnit:(row.purchased_unit??null) as SubscriptionPayment["purchasedUnit"],bonusValue:row.bonus_value==null?null:Number(row.bonus_value),bonusUnit:(row.bonus_unit??null) as SubscriptionPayment["bonusUnit"],scheduledFor:String(row.scheduled_for),paidOn:String(row.paid_on),amountMinor:Number(row.amount_minor),currency:String(row.currency),note:String(row.note??""),createdAt:String(row.created_at)};}
function subscriptionPriceChangeFromRow(row:Record<string,unknown>):SubscriptionPriceChange{return{id:Number(row.id),subscriptionId:Number(row.subscription_id),effectiveOn:String(row.effective_on),oldAmountMinor:Number(row.old_amount_minor),newAmountMinor:Number(row.new_amount_minor),oldCurrency:String(row.old_currency),newCurrency:String(row.new_currency),createdAt:String(row.created_at)};}
function subscriptionFromRow(row:Record<string,unknown>):Subscription{const spendByCurrency=JSON.parse(String(row.spend_by_currency??"{}")) as Record<string,number>;return{mode:(row.mode??"recurring") as Subscription["mode"],expiresOn:row.expires_on?String(row.expires_on):null,latestPayment:row.latest_payment?subscriptionPaymentFromRow(JSON.parse(String(row.latest_payment))):null,id:Number(row.id),name:String(row.name),iconPath:String(row.icon_path??""),currentAmountMinor:Number(row.current_amount_minor),currency:String(row.currency),billingIntervalValue:Number(row.billing_interval_value),billingIntervalUnit:row.billing_interval_unit as Subscription["billingIntervalUnit"],startedOn:String(row.started_on),nextRenewalOn:String(row.next_renewal_on),status:row.status as Subscription["status"],autoRenew:Boolean(row.auto_renew),reminderEnabled:Boolean(row.reminder_enabled),reminderDaysBefore:Number(row.reminder_days_before),reminderTime:row.reminder_time?String(row.reminder_time).slice(0,5):null,reminderId:row.reminder_id===null?null:Number(row.reminder_id),notes:String(row.notes??""),pausedAt:row.paused_at?String(row.paused_at):null,endedAt:row.ended_at?String(row.ended_at):null,totalSpentMinor:Number(spendByCurrency[String(row.currency)]??0),spendByCurrency,paymentCount:Number(row.payment_count??0),latestPriceChange:row.latest_change_id?subscriptionPriceChangeFromRow({id:row.latest_change_id,subscription_id:row.id,effective_on:row.latest_change_effective_on,old_amount_minor:row.latest_change_old_amount_minor,new_amount_minor:row.latest_change_new_amount_minor,old_currency:row.latest_change_old_currency,new_currency:row.latest_change_new_currency,created_at:row.latest_change_created_at}):null,createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}
const subscriptionSelect=`SELECT s.*,(SELECT json_object('id',p.id,'subscription_id',p.subscription_id,'paid_on',p.paid_on,'scheduled_for',p.scheduled_for,'amount_minor',p.amount_minor,'currency',p.currency,'note',p.note,'created_at',p.created_at,'purchase_key',p.purchase_key,'valid_until',p.valid_until,'purchased_value',p.purchased_value,'purchased_unit',p.purchased_unit,'bonus_value',p.bonus_value,'bonus_unit',p.bonus_unit) FROM subscription_payments p WHERE p.subscription_id=s.id ORDER BY p.paid_on DESC,p.id DESC LIMIT 1) latest_payment,(SELECT json_group_object(currency,total_minor) FROM (SELECT p.currency,SUM(p.amount_minor) total_minor FROM subscription_payments p WHERE p.subscription_id=s.id GROUP BY p.currency ORDER BY p.currency)) spend_by_currency,(SELECT COUNT(*) FROM subscription_payments p WHERE p.subscription_id=s.id) payment_count,(SELECT id FROM subscription_price_changes c WHERE c.subscription_id=s.id ORDER BY effective_on DESC,id DESC LIMIT 1) latest_change_id,(SELECT effective_on FROM subscription_price_changes c WHERE c.subscription_id=s.id ORDER BY effective_on DESC,id DESC LIMIT 1) latest_change_effective_on,(SELECT old_amount_minor FROM subscription_price_changes c WHERE c.subscription_id=s.id ORDER BY effective_on DESC,id DESC LIMIT 1) latest_change_old_amount_minor,(SELECT new_amount_minor FROM subscription_price_changes c WHERE c.subscription_id=s.id ORDER BY effective_on DESC,id DESC LIMIT 1) latest_change_new_amount_minor,(SELECT old_currency FROM subscription_price_changes c WHERE c.subscription_id=s.id ORDER BY effective_on DESC,id DESC LIMIT 1) latest_change_old_currency,(SELECT new_currency FROM subscription_price_changes c WHERE c.subscription_id=s.id ORDER BY effective_on DESC,id DESC LIMIT 1) latest_change_new_currency,(SELECT created_at FROM subscription_price_changes c WHERE c.subscription_id=s.id ORDER BY effective_on DESC,id DESC LIMIT 1) latest_change_created_at FROM subscriptions s`;
export function listSubscriptions(input:SubscriptionListInput={}){const conditions:string[]=[],values:Array<string|number>=[];if(input.status){conditions.push("s.status=?");values.push(input.status);}if(input.query){conditions.push("s.name LIKE ?");values.push(`%${input.query}%`);}values.push(Math.min(Math.max(input.limit??200,1),500));return(database.prepare(`${subscriptionSelect}${conditions.length?` WHERE ${conditions.join(" AND ")}`:""} ORDER BY CASE s.status WHEN 'active' THEN 1 WHEN 'paused' THEN 2 ELSE 3 END,s.next_renewal_on,s.id LIMIT ?`).all(...values) as Record<string,unknown>[]).map(subscriptionFromRow);}
export function getSubscription(id:number){const row=database.prepare(`${subscriptionSelect} WHERE s.id=?`).get(id) as Record<string,unknown>|undefined;return row?subscriptionFromRow(row):null;}
export function createSubscription(input:NewSubscription){const r=database.prepare("INSERT INTO subscriptions(name,current_amount_minor,currency,billing_interval_value,billing_interval_unit,started_on,next_renewal_on,status,auto_renew,reminder_enabled,reminder_days_before,reminder_time,notes,mode,expires_on) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)").run(input.name,input.currentAmountMinor,input.currency,input.billingIntervalValue,input.billingIntervalUnit,input.startedOn,input.nextRenewalOn,input.status??"active",Number(input.autoRenew),Number(input.reminderEnabled),input.reminderDaysBefore,input.reminderTime,input.notes,input.mode??"recurring",input.expiresOn??null);return getSubscription(Number(r.lastInsertRowid))!;}
export function updateSubscription(id:number,input:SubscriptionPatch,effectiveOn=new Date().toISOString().slice(0,10)){const current=getSubscription(id);if(!current)return null;database.exec("BEGIN");try{if((input.currentAmountMinor!==undefined&&input.currentAmountMinor!==current.currentAmountMinor)||(input.currency!==undefined&&input.currency!==current.currency))database.prepare("INSERT INTO subscription_price_changes(subscription_id,effective_on,old_amount_minor,new_amount_minor,old_currency,new_currency) VALUES(?,?,?,?,?,?)").run(id,effectiveOn,current.currentAmountMinor,input.currentAmountMinor??current.currentAmountMinor,current.currency,input.currency??current.currency);updateCatsRow("subscriptions",id,input,{name:"name",currentAmountMinor:"current_amount_minor",currency:"currency",mode:"mode",expiresOn:"expires_on",billingIntervalValue:"billing_interval_value",billingIntervalUnit:"billing_interval_unit",startedOn:"started_on",nextRenewalOn:"next_renewal_on",autoRenew:"auto_renew",reminderEnabled:"reminder_enabled",reminderDaysBefore:"reminder_days_before",reminderTime:"reminder_time",reminderId:"reminder_id",iconPath:"icon_path",notes:"notes"},[],["autoRenew","reminderEnabled"]);database.exec("COMMIT");return getSubscription(id);}catch(error){database.exec("ROLLBACK");throw error;}}
export function setSubscriptionStatus(id:number,status:Subscription["status"],nextRenewalOn?:string){const now=new Date().toISOString();database.prepare("UPDATE subscriptions SET status=?,next_renewal_on=COALESCE(?,next_renewal_on),paused_at=?,ended_at=?,updated_at=? WHERE id=?").run(status,nextRenewalOn??null,status==="paused"?now:null,status==="ended"?now:null,now,id);return getSubscription(id);}
export function listSubscriptionPayments(subscriptionId:number){return(database.prepare("SELECT * FROM subscription_payments WHERE subscription_id=? ORDER BY paid_on DESC,id DESC").all(subscriptionId) as Record<string,unknown>[]).map(subscriptionPaymentFromRow);}
export function updateSubscriptionPaymentDate(subscriptionId:number,paymentId:number,paidOn:string,expectedPaidOn:string){
  const row=database.prepare("UPDATE subscription_payments SET paid_on=? WHERE id=? AND subscription_id=? AND paid_on=? RETURNING *").get(paidOn,paymentId,subscriptionId,expectedPaidOn);
  if(!row)throw new ConflictError("付款日期已被修改或记录不存在，请刷新后重试");
  return subscriptionPaymentFromRow(row);
}
export function listSubscriptionPriceChanges(subscriptionId:number){return(database.prepare("SELECT * FROM subscription_price_changes WHERE subscription_id=? ORDER BY effective_on DESC,id DESC").all(subscriptionId) as Record<string,unknown>[]).map(subscriptionPriceChangeFromRow);}
export function recordSubscriptionPurchase(id:number,input:NewSubscriptionPurchase){
  database.exec("BEGIN IMMEDIATE");
  try{
    const current=getSubscription(id);
    if(!current||current.mode!=="manual")throw new ConflictError("该订阅不是手动续期会员");
    const replay=database.prepare("SELECT * FROM subscription_payments WHERE subscription_id=? AND purchase_key=?").get(id,input.purchaseKey!);
    if(replay){const payment=subscriptionPaymentFromRow(replay);if(!sameSubscriptionPurchase(payment,input))throw new ConflictError("购买请求标识已用于另一笔购买");database.exec("COMMIT");return payment;}
    const result=database.prepare("INSERT INTO subscription_payments(subscription_id,scheduled_for,paid_on,amount_minor,currency,note,purchase_key,valid_until,purchased_value,purchased_unit,bonus_value,bonus_unit) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)").run(id,input.paidOn,input.paidOn,input.amountMinor,input.currency,input.note,input.purchaseKey!,input.validUntil!,input.purchasedValue,input.purchasedUnit,input.bonusValue,input.bonusUnit);
    const expiresOn=!current.latestPayment||input.paidOn>=current.latestPayment.paidOn?input.validUntil!:current.expiresOn!;
    database.prepare("UPDATE subscriptions SET expires_on=?,next_renewal_on=?,status='active',paused_at=NULL,ended_at=NULL,updated_at=CURRENT_TIMESTAMP WHERE id=?").run(expiresOn,expiresOn,id);
    const payment=subscriptionPaymentFromRow(database.prepare("SELECT * FROM subscription_payments WHERE id=?").get(Number(result.lastInsertRowid))!);
    database.exec("COMMIT");return payment;
  }catch(error){database.exec("ROLLBACK");throw error;}
}
export function updateSubscriptionPurchase(id:number,paymentId:number,input:NewSubscriptionPurchase,original:NewSubscriptionPurchase){
  database.exec("BEGIN IMMEDIATE");
  try{
    const current=getSubscription(id),payments=listSubscriptionPayments(id),payment=payments.find(p=>p.id===paymentId);
    if(!current||current.mode!=="manual"||!payment?.purchaseKey)throw new ConflictError("手动会员购买记录不存在");
    if(input.purchaseKey!==payment.purchaseKey||original.purchaseKey!==payment.purchaseKey)throw new ConflictError("不能更改购买请求标识");
    // A retry acknowledges the same result; a stale editor cannot overwrite a newer edit.
    if(sameSubscriptionPurchase(payment,input)){database.exec("COMMIT");return payment;}
    if(!sameSubscriptionPurchase(payment,original))throw new ConflictError("购买记录已被修改，请刷新后重试");
    const latest=payments.find(p=>p.purchaseKey),datesChanged=payment.paidOn!==input.paidOn||payment.validUntil!==input.validUntil;
    database.prepare("UPDATE subscription_payments SET scheduled_for=?,paid_on=?,amount_minor=?,currency=?,note=?,valid_until=?,purchased_value=?,purchased_unit=?,bonus_value=?,bonus_unit=? WHERE id=? AND subscription_id=?").run(input.paidOn,input.paidOn,input.amountMinor,input.currency,input.note,input.validUntil!,input.purchasedValue,input.purchasedUnit,input.bonusValue,input.bonusUnit,paymentId,id);
    // Preserve an expiry explicitly adjusted independently of purchase history.
    if(datesChanged&&latest?.validUntil===current.expiresOn){
      const next=listSubscriptionPayments(id).find(p=>p.purchaseKey)!;
      database.prepare("UPDATE subscriptions SET expires_on=?,next_renewal_on=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").run(next.validUntil!,next.validUntil!,id);
    }
    const updated=listSubscriptionPayments(id).find(p=>p.id===paymentId)!;
    database.exec("COMMIT");return updated;
  }catch(error){database.exec("ROLLBACK");throw error;}
}
export function recordSubscriptionPayment(subscriptionId:number,input:NewSubscriptionPayment,nextRenewalOn:string){const current=getSubscription(subscriptionId);if(!current||current.status!=="active"||current.mode==="manual")throw new ConflictError("固定周期订阅不存在或未启用");database.exec("BEGIN");try{if(input.updateCurrentPrice&&(input.amountMinor!==current.currentAmountMinor||input.currency!==current.currency))database.prepare("INSERT INTO subscription_price_changes(subscription_id,effective_on,old_amount_minor,new_amount_minor,old_currency,new_currency) VALUES(?,?,?,?,?,?)").run(subscriptionId,input.paidOn,current.currentAmountMinor,input.amountMinor,current.currency,input.currency);const r=database.prepare("INSERT INTO subscription_payments(subscription_id,scheduled_for,paid_on,amount_minor,currency,note) VALUES(?,?,?,?,?,?)").run(subscriptionId,input.scheduledFor,input.paidOn,input.amountMinor,input.currency,input.note);database.prepare("UPDATE subscriptions SET next_renewal_on=?,current_amount_minor=?,currency=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").run(nextRenewalOn,input.updateCurrentPrice?input.amountMinor:current.currentAmountMinor,input.updateCurrentPrice?input.currency:current.currency,subscriptionId);database.exec("COMMIT");return subscriptionPaymentFromRow(database.prepare("SELECT * FROM subscription_payments WHERE id=?").get(Number(r.lastInsertRowid)) as Record<string,unknown>);}catch(error){database.exec("ROLLBACK");if(error instanceof Error&&error.message.includes("UNIQUE constraint failed"))throw new ConflictError("这个账期已经记录过扣款");throw error;}}

function memoryEntityFromRow(row:Record<string,unknown>):MemoryEntity{return{id:String(row.id),canonicalName:String(row.canonical_name),entityType:String(row.entity_type),aliases:stringArrayFromRow(row.aliases),description:row.description===null?null:String(row.description),status:row.status as MemoryEntity["status"],mergedIntoEntityId:row.merged_into_entity_id===null?null:String(row.merged_into_entity_id),createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}
function memoryFactFromRow(row:Record<string,unknown>):MemoryFact{return{id:String(row.id),subjectEntityId:String(row.subject_entity_id),predicate:String(row.predicate),objectEntityId:row.object_entity_id===null?null:String(row.object_entity_id),objectValue:row.object_value===null?null:jsonValue(row.object_value,null),perspectiveEntityId:row.perspective_entity_id===null?null:String(row.perspective_entity_id),epistemicType:(row.epistemic_type??"unknown") as MemoryFact["epistemicType"],supersedesFactId:row.supersedes_fact_id===null||row.supersedes_fact_id===undefined?null:String(row.supersedes_fact_id),confidence:Number(row.confidence),importance:Number(row.importance),validFrom:row.valid_from===null?null:String(row.valid_from),validTo:row.valid_to===null?null:String(row.valid_to),status:row.status as MemoryFact["status"],invalidatedAt:row.invalidated_at===null?null:String(row.invalidated_at),invalidationReason:row.invalidation_reason===null?null:String(row.invalidation_reason),createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}
function memorySourceFromRow(row:Record<string,unknown>):MemorySource{return{id:String(row.id),factId:String(row.fact_id),sourceResource:String(row.source_resource),sourceRecordId:row.source_record_id===null?null:String(row.source_record_id),sourceUrl:row.source_url===null?null:String(row.source_url),excerpt:row.excerpt===null?null:String(row.excerpt),note:row.note===null?null:String(row.note),createdAt:String(row.created_at),updatedAt:String(row.updated_at)};}
function memoryFactCandidateFromRow(row:Record<string,unknown>):MemoryFactCandidate{return{id:String(row.id),proposedFact:jsonValue(row.proposed_fact,{}) as MemoryFactCandidate["proposedFact"],proposedSources:jsonValue(row.proposed_sources,[]) as MemoryFactCandidate["proposedSources"],proposedBy:row.proposed_by as MemoryFactCandidate["proposedBy"],proposerModel:row.proposer_model===null?null:String(row.proposer_model),reviewClient:row.review_client==null?null:String(row.review_client),reviewMode:(row.review_mode??"manual") as MemoryFactCandidate["reviewMode"],writtenBy:row.written_by==null?null:String(row.written_by),actor:row.actor==null?null:String(row.actor),client:row.client==null?null:String(row.client),requestId:row.request_id==null?null:String(row.request_id),status:row.status as MemoryFactCandidate["status"],reviewNote:row.review_note===null?null:String(row.review_note),promotedFactId:row.promoted_fact_id===null?null:String(row.promoted_fact_id),createdAt:String(row.created_at),reviewedAt:row.reviewed_at===null?null:String(row.reviewed_at)};}

export function countMemorySources() {
  return (database.prepare("SELECT count(*) AS total FROM memory_sources WHERE user_id='local'").get() as { total: number }).total;
}

export function getEchoOverview() {
  const counts = database.prepare(`SELECT
    (SELECT count(*) FROM memos WHERE user_id='local') AS memoCount,
    (SELECT count(*) FROM memory_entities WHERE user_id='local' AND status<>'merged') AS entityCount,
    (SELECT count(*) FROM memory_facts WHERE user_id='local') AS factCount,
    (SELECT count(*) FROM memory_fact_candidates WHERE user_id='local' AND status='pending') AS pendingCount`
  ).get() as { memoCount: number; entityCount: number; factCount: number; pendingCount: number };
  const facts = database.prepare("SELECT * FROM memory_facts WHERE user_id='local' ORDER BY updated_at DESC,id LIMIT 2")
    .all().map(memoryFactFromRow);
  return { ...counts, memos: listMemos({ limit: 2 }), facts };
}

export function pageMemory<K extends MemoryResource>(resource: K, input: MemoryPageInput<K> = {} as MemoryPageInput<K>) {
  const page = prepareMemoryPage(resource, "local", input);
  page.signal?.throwIfAborted();
  const args: Array<string | number> = [];
  const bind = (value: string | number) => { args.push(value); return "?"; };
  const where = ["r.user_id='local'"];
  const exact = (column: string, value: string | undefined) => {
    if (value !== undefined) where.push(column + "=" + bind(value));
  };
  const match = (column: string) => "instr(lower(" + column + "),lower(q.value))>0";
  const entityMatch = (alias: string) => "(" + match(alias + ".canonical_name") +
    " OR EXISTS (SELECT 1 FROM json_each(" + alias + ".aliases) a WHERE " + match("a.value") + "))";
  const sourceMatch = (alias: string, includeId = false) => ["excerpt", "note", "source_resource", ...(includeId ? ["source_record_id"] : [])]
    .map(column => match(alias + "." + column)).join(" OR ");
  let terms: string[] = [];
  let text = "";
  switch (resource) {
    case "memo": {
      const filters = input as MemoryPageInput<"memo">;
      exact("r.status", filters.status); exact("r.type", filters.type);
      if (filters.tag) where.push("EXISTS (SELECT 1 FROM json_each(r.tags) t WHERE t.value=" + bind(filters.tag) + ")");
      terms = filters.relatedTerms ?? (filters.query?.trim() ? [filters.query.trim()] : []);
      text = match("r.title") + " OR " + match("r.content");
      if (filters.relatedTerms) text += " OR EXISTS (SELECT 1 FROM json_each(r.tags) tag WHERE " + match("tag.value") +
        ") OR " + match("r.type") + " OR " + match("r.status");
      break;
    }
    case "entity": {
      const filters = input as MemoryPageInput<"entity">;
      exact("r.status", filters.status); exact("r.entity_type", filters.entityType);
      if (!filters.status && !filters.includeMerged) where.push("r.status<>'merged'");
      if (filters.ids) where.push("r.id IN (SELECT value FROM json_each(" + bind(JSON.stringify(filters.ids)) + "))");
      terms = filters.relatedTerms ?? (filters.query?.trim() ? [filters.query.trim()] : []);
      text = entityMatch("r");
      break;
    }
    case "fact": {
      const filters = input as MemoryPageInput<"fact">;
      exact("r.status", filters.status); exact("r.predicate", filters.predicate);
      if (filters.ids) where.push("r.id IN (SELECT value FROM json_each(" + bind(JSON.stringify(filters.ids)) + "))");
      if (filters.supersedesIds) where.push("r.supersedes_fact_id IN (SELECT value FROM json_each(" + bind(JSON.stringify(filters.supersedesIds)) + "))");
      if (filters.relatedEntityIds) where.push("EXISTS (SELECT 1 FROM json_each(" + bind(JSON.stringify(filters.relatedEntityIds)) +
        ") e WHERE e.value IN (r.subject_entity_id,r.object_entity_id,r.perspective_entity_id))");
      if (filters.entityId) {
        const columns = filters.direction === "in" ? ["object_entity_id"] : filters.direction === "out" ? ["subject_entity_id"] : ["subject_entity_id", "object_entity_id"];
        where.push("(" + columns.map(column => "r." + column + "=" + bind(filters.entityId!)).join(" OR ") + ")");
      }
      if (filters.perspectiveEntityId === null) where.push("r.perspective_entity_id IS NULL");
      else exact("r.perspective_entity_id", filters.perspectiveEntityId);
      if (filters.validOn) where.push("(r.valid_from IS NULL OR r.valid_from<=" + bind(filters.validOn) +
        ") AND (r.valid_to IS NULL OR r.valid_to>=" + bind(filters.validOn) + ")");
      const related = filters.relatedTerms !== undefined;
      terms = filters.relatedTerms ?? (filters.query?.trim() ? [filters.query.trim()] : []);
      const entityIds = related ? "r.subject_entity_id,r.object_entity_id,r.perspective_entity_id" : "r.object_entity_id";
      text = match("r.predicate") + " OR EXISTS (SELECT 1 FROM json_tree(r.object_value) j WHERE " +
        "(typeof(j.key)='text' AND " + match("j.key") + ") OR (j.type IN ('text','true','false','null') AND " +
        match("case when j.type='text' then j.atom else j.type end") + ") OR " +
        "(j.type IN ('integer','real') AND CASE WHEN json_valid(q.value) THEN json_type(q.value) IN ('integer','real') " +
        "AND j.atom=json_extract(q.value, '$') ELSE 0 END))" +
        " OR EXISTS (SELECT 1 FROM memory_entities e WHERE e.user_id=r.user_id AND e.id IN (" + entityIds + ") AND " + entityMatch("e") + ")";
      if (related) text += " OR EXISTS (SELECT 1 FROM memory_sources s WHERE s.user_id=r.user_id AND s.fact_id=r.id AND (" + sourceMatch("s", true) + "))";
      break;
    }
    case "source": {
      const filters = input as MemoryPageInput<"source">;
      exact("r.fact_id", filters.factId); exact("r.source_resource", filters.sourceResource); exact("r.source_record_id", filters.sourceRecordId);
      if (filters.factIds) where.push("r.fact_id IN (SELECT value FROM json_each(" + bind(JSON.stringify(filters.factIds)) + "))");
      if (filters.query?.trim()) terms = [filters.query.trim()];
      text = sourceMatch("r");
      break;
    }
    case "candidate": {
      const filters = input as MemoryPageInput<"candidate">;
      exact("r.status", filters.status); exact("r.proposed_by", filters.proposedBy); exact("r.promoted_fact_id", filters.promotedFactId);
      break;
    }
  }
  if ("relatedTerms" in input && Array.isArray(input.relatedTerms) && input.relatedTerms.length === 0) where.push("0");
  if (terms.length) where.push("EXISTS (SELECT 1 FROM json_each(" + bind(JSON.stringify(terms)) + ") q WHERE " + text + ")");
  const time = "r." + page.sortTime;
  const idOrder = page.idDescending ? "DESC" : "ASC";
  if (page.after) {
    const key = page.after;
    const earlier = () => "(" + time + "<" + bind(key.time) + " OR (" + time + "=" + bind(key.time) +
      " AND r.id" + (page.idDescending ? "<" : ">") + bind(key.id) + "))";
    where.push(page.sortImportance
      ? "(r.importance<" + bind(key.importance!) + " OR (r.importance=" + bind(key.importance!) + " AND " + earlier() + "))"
      : earlier());
  }
  const order = (page.sortImportance ? "r.importance DESC, " : "") + time + " DESC, r.id " + idOrder;
  const includeMatches = resource === "fact" && (input as MemoryPageInput<"fact">).includeSourceMatches && terms.length;
  const matches = includeMatches ? ", (SELECT json_group_array(DISTINCT json_object('term',q.value,'field',m.key)) " +
    "FROM memory_sources s, json_each(?) q, json_each(json_object('source_excerpt',s.excerpt,'source_note',s.note," +
    "'source_resource',s.source_resource,'source_record_id',s.source_record_id)) m " +
    "WHERE s.user_id=r.user_id AND s.fact_id=r.id AND " + match("m.value") + ") AS source_matches" : "";
  const sql = "SELECT r.*" + matches + " FROM " + memoryPageTables[resource] + " r WHERE " + where.join(" AND ") + " ORDER BY " + order + " LIMIT " + bind(page.limit + 1);
  const rows = database.prepare(sql).all(...(includeMatches ? [JSON.stringify(terms), ...args] : args)) as Record<string, unknown>[];
  page.signal?.throwIfAborted();
  const mappers = { memo: memoFromRow, entity: memoryEntityFromRow,
    fact: (row: Record<string, unknown>) => ({ ...memoryFactFromRow(row),
      ...(typeof row.source_matches === "string" ? { sourceMatches: JSON.parse(row.source_matches) as MemorySourceMatch[] } : {}) }),
    source: memorySourceFromRow, candidate: memoryFactCandidateFromRow };
  return finishMemoryPage(rows.map(row => mappers[resource](row)) as MemoryPageItem<K>[], page);
}

export function listMemoryEntities(input:MemoryEntityListInput={}){const conditions=["user_id='local'"],values:Array<string|number>=[];if(!input.includeMerged&&!input.status)conditions.push("status<>'merged'");if(input.status){conditions.push("status=?");values.push(input.status);}if(input.entityType){conditions.push("entity_type=?");values.push(input.entityType);}if(input.query){const pattern=`%${escapedLike(input.query.trim())}%`;conditions.push("(canonical_name LIKE ? ESCAPE '\\' COLLATE NOCASE OR EXISTS(SELECT 1 FROM json_each(memory_entities.aliases) WHERE value LIKE ? ESCAPE '\\' COLLATE NOCASE))");values.push(pattern,pattern);}const limit=Math.min(Math.max(input.limit??100,1),200);return(database.prepare(`SELECT * FROM memory_entities WHERE ${conditions.join(" AND ")} ORDER BY updated_at DESC,id LIMIT ?`).all(...values,limit) as Record<string,unknown>[]).map(memoryEntityFromRow);}
export function getMemoryEntity(id:string){const row=database.prepare("SELECT * FROM memory_entities WHERE id=? AND user_id='local'").get(id) as Record<string,unknown>|undefined;return row?memoryEntityFromRow(row):null;}
export function createMemoryEntity(input:NewMemoryEntity){database.prepare("INSERT INTO memory_entities(id,user_id,canonical_name,entity_type,aliases,description,status) VALUES(?,'local',?,?,?,?,?)").run(input.id,input.canonicalName,input.entityType,JSON.stringify(input.aliases),input.description,input.status);return getMemoryEntity(input.id)!;}
export function updateMemoryEntity(id:string,input:MemoryEntityPatch){const existing=getMemoryEntity(id);if(!existing||existing.status==="merged")return null;const map={canonicalName:"canonical_name",entityType:"entity_type",aliases:"aliases",description:"description"};const entries=Object.entries(map).filter(([key])=>input[key as keyof MemoryEntityPatch]!==undefined);if(entries.length)database.prepare(`UPDATE memory_entities SET ${entries.map(([,column])=>`${column}=?`).join(",")},updated_at=CURRENT_TIMESTAMP WHERE id=? AND user_id='local' AND status<>'merged'`).run(...entries.map(([key])=>key==="aliases"?JSON.stringify(input.aliases):input[key as keyof MemoryEntityPatch] as string|null),id);return getMemoryEntity(id);}
export function setMemoryEntityArchived(id:string,archived:boolean){const result=database.prepare("UPDATE memory_entities SET status=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND user_id='local' AND status IN ('active','archived')").run(archived?"archived":"active",id);return result.changes?getMemoryEntity(id):null;}
export function mergeMemoryEntities(sourceId:string,targetId:string){database.exec("BEGIN IMMEDIATE");try{if(sourceId===targetId)throw new ConflictError("Memory Entity source and target must differ.");const source=getMemoryEntity(sourceId),target=getMemoryEntity(targetId);if(!source||!target){database.exec("COMMIT");return null;}if(source.status!=="active"||target.status!=="active")throw new ConflictError("Both Memory Entities must be active.");const seen=new Set<string>(),mergedAliases=[...target.aliases,...source.aliases,source.canonicalName].filter(value=>{const key=value.trim().toLocaleLowerCase();if(!key||key===target.canonicalName.toLocaleLowerCase()||seen.has(key))return false;seen.add(key);return true;});if(mergedAliases.length>50)throw new ConflictError("Merged aliases would exceed the 50-alias limit.");const rows=database.prepare("SELECT id FROM memory_facts WHERE user_id='local' AND (subject_entity_id=? OR object_entity_id=? OR perspective_entity_id=?)").all(sourceId,sourceId,sourceId) as Array<{id:string}>;database.prepare("UPDATE memory_entities SET aliases=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND user_id='local'").run(JSON.stringify(mergedAliases),targetId);database.prepare("UPDATE memory_facts SET subject_entity_id=?,updated_at=CURRENT_TIMESTAMP WHERE subject_entity_id=? AND user_id='local'").run(targetId,sourceId);database.prepare("UPDATE memory_facts SET object_entity_id=?,updated_at=CURRENT_TIMESTAMP WHERE object_entity_id=? AND user_id='local'").run(targetId,sourceId);database.prepare("UPDATE memory_facts SET perspective_entity_id=?,updated_at=CURRENT_TIMESTAMP WHERE perspective_entity_id=? AND user_id='local'").run(targetId,sourceId);database.prepare("UPDATE memory_entities SET status='merged',merged_into_entity_id=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND user_id='local'").run(targetId,sourceId);const selfLoops=Number((database.prepare("SELECT count(*) count FROM memory_facts WHERE user_id='local' AND subject_entity_id=? AND object_entity_id=?").get(targetId,targetId) as {count:number}).count);database.exec("COMMIT");return{entity:getMemoryEntity(targetId)!,redirectedFacts:rows.length,selfLoops};}catch(error){database.exec("ROLLBACK");throw error;}}

export function listMemoryFacts(input:MemoryFactListInput={}){const conditions=["user_id='local'"],values:Array<string|number>=[];if(input.entityId){const direction=input.direction??"both";if(direction==="in"){conditions.push("object_entity_id=?");values.push(input.entityId);}else if(direction==="out"){conditions.push("subject_entity_id=?");values.push(input.entityId);}else{conditions.push("(subject_entity_id=? OR object_entity_id=?)");values.push(input.entityId,input.entityId);}}if(input.predicate){conditions.push("predicate=?");values.push(input.predicate);}if(input.perspectiveEntityId===null)conditions.push("perspective_entity_id IS NULL");else if(input.perspectiveEntityId){conditions.push("perspective_entity_id=?");values.push(input.perspectiveEntityId);}if(input.status){conditions.push("status=?");values.push(input.status);}if(input.validOn){conditions.push("(valid_from IS NULL OR valid_from<=?) AND (valid_to IS NULL OR valid_to>=?)");values.push(input.validOn,input.validOn);}const limit=Math.min(Math.max(input.limit??100,1),200);return(database.prepare(`SELECT * FROM memory_facts WHERE ${conditions.join(" AND ")} ORDER BY importance DESC,updated_at DESC,id LIMIT ?`).all(...values,limit) as Record<string,unknown>[]).map(memoryFactFromRow);}
export function getMemoryFact(id:string){const row=database.prepare("SELECT * FROM memory_facts WHERE id=? AND user_id='local'").get(id) as Record<string,unknown>|undefined;return row?memoryFactFromRow(row):null;}
function insertMemoryFact(input:NewMemoryFact){database.prepare("INSERT INTO memory_facts(id,user_id,subject_entity_id,predicate,object_entity_id,object_value,perspective_entity_id,epistemic_type,supersedes_fact_id,confidence,importance,valid_from,valid_to,status) VALUES(?,'local',?,?,?,?,?,?,?,?,?,?,?,?)").run(input.id,input.subjectEntityId,input.predicate,input.objectEntityId,input.objectValue===null?null:JSON.stringify(input.objectValue),input.perspectiveEntityId,input.epistemicType??"unknown",input.supersedesFactId??null,input.confidence,input.importance,input.validFrom,input.validTo,input.status);return getMemoryFact(input.id)!;}
export function updateMemoryFact(id:string,input:MemoryFactPatch){const existing=getMemoryFact(id);if(!existing)return null;const validFrom=input.validFrom===undefined?existing.validFrom:input.validFrom,validTo=input.validTo===undefined?existing.validTo:input.validTo;if(validFrom&&validTo&&validTo<validFrom)throw new ConflictError("validTo cannot be earlier than validFrom.");const entries=Object.entries({confidence:"confidence",importance:"importance",validFrom:"valid_from",validTo:"valid_to"}).filter(([key])=>input[key as keyof MemoryFactPatch]!==undefined);if(entries.length)database.prepare(`UPDATE memory_facts SET ${entries.map(([,column])=>`${column}=?`).join(",")},updated_at=CURRENT_TIMESTAMP WHERE id=? AND user_id='local'`).run(...entries.map(([key])=>input[key as keyof MemoryFactPatch] as string|number|null),id);return getMemoryFact(id);}
export function invalidateMemoryFact(id:string,reason:string|null){const result=database.prepare("UPDATE memory_facts SET status='invalidated',invalidated_at=CURRENT_TIMESTAMP,invalidation_reason=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND user_id='local' AND status='active'").run(reason,id);return result.changes?getMemoryFact(id):null;}
function memoryWriteTransaction<T>(write: () => T): T {
  database.exec("BEGIN IMMEDIATE");
  try {
    const result = write();
    database.exec("COMMIT");
    return result;
  } catch (error) {
    database.exec("ROLLBACK");
    throw error;
  }
}

export function restoreMemoryFact(id: string) {
  return memoryWriteTransaction(() => {
    if (getMemoryFact(id)?.status !== "invalidated") return null;
    const active = database.prepare(`
      WITH RECURSIVE successors(id) AS (
        SELECT id FROM memory_facts WHERE user_id='local' AND supersedes_fact_id=?
        UNION SELECT f.id FROM memory_facts f JOIN successors s ON f.supersedes_fact_id=s.id WHERE f.user_id='local'
      ), predecessors(id) AS (
        SELECT supersedes_fact_id FROM memory_facts WHERE user_id='local' AND id=?
        UNION SELECT f.supersedes_fact_id FROM memory_facts f JOIN predecessors p ON f.id=p.id WHERE f.user_id='local'
      )
      SELECT 1 FROM memory_facts WHERE user_id='local' AND status='active'
      AND (id IN (SELECT id FROM successors) OR id IN (SELECT id FROM predecessors))
      LIMIT 1`).get(id,id);
    if (active) throw new ConflictError("This Memory Fact has an active Fact in its replacement chain and cannot be restored.");
    if (!memorySourcesForFact(id).some(hasMemorySourceEvidence)) throw new ConflictError("Attach a valid Source before restoring this Memory Fact.");
    database.prepare("UPDATE memory_facts SET status='active',invalidated_at=NULL,invalidation_reason=NULL,updated_at=CURRENT_TIMESTAMP WHERE id=? AND user_id='local'").run(id);
    return getMemoryFact(id);
  });
}
export function listMemorySources(input:MemorySourceListInput={}){const conditions=["user_id='local'"],values:Array<string|number>=[];if(input.factId){conditions.push("fact_id=?");values.push(input.factId);}if(input.sourceResource){conditions.push("source_resource=?");values.push(input.sourceResource);}if(input.sourceRecordId){conditions.push("source_record_id=?");values.push(input.sourceRecordId);}const limit=Math.min(Math.max(input.limit??100,1),200);return(database.prepare(`SELECT * FROM memory_sources WHERE ${conditions.join(" AND ")} ORDER BY created_at DESC,id LIMIT ?`).all(...values,limit) as Record<string,unknown>[]).map(memorySourceFromRow);}
export function getMemorySource(id:string){const row=database.prepare("SELECT * FROM memory_sources WHERE id=? AND user_id='local'").get(id) as Record<string,unknown>|undefined;return row?memorySourceFromRow(row):null;}
export function createMemorySource(input:NewMemorySource) {
  const source = parseMemorySourceDraft(input);
  database.prepare("INSERT INTO memory_sources(id,user_id,fact_id,source_resource,source_record_id,source_url,excerpt,note) VALUES(?,'local',?,?,?,?,?,?)")
    .run(input.id,input.factId,source.sourceResource,source.sourceRecordId,source.sourceUrl,source.excerpt,source.note);
  return getMemorySource(input.id)!;
}

function memorySourcesForFact(factId: string) {
  return (database.prepare("SELECT * FROM memory_sources WHERE user_id='local' AND fact_id=?").all(factId) as Record<string,unknown>[]).map(memorySourceFromRow);
}

export function updateMemorySource(id: string, input: MemorySourcePatch) {
  return memoryWriteTransaction(() => {
    const existing = getMemorySource(id);
    if (!existing) return null;
    const patch = parseMemorySourcePatch(input);
    const fields = [
      ["sourceRecordId", "source_record_id"],
      ["sourceUrl", "source_url"],
      ["excerpt", "excerpt"],
      ["note", "note"],
    ] as const;
    const submitted = fields.filter(([key]) => patch[key] !== undefined);
    if (submitted.some(([key]) => key !== "note" && patch[key] !== existing[key])) {
      assertMemorySourceEvidence({
        sourceResource: existing.sourceResource,
        sourceRecordId: patch.sourceRecordId === undefined ? existing.sourceRecordId : patch.sourceRecordId,
        sourceUrl: patch.sourceUrl === undefined ? existing.sourceUrl : patch.sourceUrl,
        excerpt: patch.excerpt === undefined ? existing.excerpt : patch.excerpt,
      });
    }
    const assignments = submitted.map(([, column]) => `${column}=?`).join(",");
    database.prepare(`UPDATE memory_sources SET ${assignments},updated_at=CURRENT_TIMESTAMP WHERE id=? AND user_id='local'`)
      .run(...submitted.map(([key]) => patch[key] ?? null), id);
    return getMemorySource(id);
  });
}

export function deleteMemorySource(id: string) {
  return memoryWriteTransaction(() => {
    const source = getMemorySource(id);
    if (!source) return false;
    if (getMemoryFact(source.factId)?.status === "active" && hasMemorySourceEvidence(source) &&
        !memorySourcesForFact(source.factId).some((other) => other.id !== id && hasMemorySourceEvidence(other))) {
      throw new ConflictError("Cannot delete the last valid Source of an active Memory Fact.");
    }
    return database.prepare("DELETE FROM memory_sources WHERE id=? AND user_id='local'").run(id).changes > 0;
  });
}

export function listMemoryFactCandidates(input:MemoryFactCandidateListInput={}){const conditions=["user_id='local'"],values:Array<string|number>=[];if(input.requestId){conditions.push("request_id=?");values.push(input.requestId);}if(input.status){conditions.push("status=?");values.push(input.status);}if(input.proposedBy){conditions.push("proposed_by=?");values.push(input.proposedBy);}if(input.promotedFactId){conditions.push("promoted_fact_id=?");values.push(input.promotedFactId);}values.push(Math.min(Math.max(input.limit??100,1),200));return(database.prepare(`SELECT * FROM memory_fact_candidates WHERE ${conditions.join(" AND ")} ORDER BY created_at DESC,id LIMIT ?`).all(...values) as Record<string,unknown>[]).map(memoryFactCandidateFromRow);}
export function getMemoryFactCandidate(id:string){const row=database.prepare("SELECT * FROM memory_fact_candidates WHERE id=? AND user_id='local'").get(id) as Record<string,unknown>|undefined;return row?memoryFactCandidateFromRow(row):null;}
function validateMemoryFactTargets(fact: NewMemoryFactCandidate["proposedFact"], newId?: string) {
  const ids = new Set([fact.subjectEntityId, fact.objectEntityId, fact.perspectiveEntityId]);
  for (const id of ids) if (id && getMemoryEntity(id)?.status !== "active") throw new ConflictError("Memory Entity is missing or inactive.");
  if (!fact.supersedesFactId) return;
  const old = getMemoryFact(fact.supersedesFactId);
  if (newId === fact.supersedesFactId || !old || old.status !== "active") throw new ConflictError("The superseded Memory Fact is missing, inactive, or self-referential.");
  if (old.subjectEntityId !== fact.subjectEntityId || old.predicate !== fact.predicate || old.perspectiveEntityId !== fact.perspectiveEntityId) {
    throw new ConflictError("A correction must match the subject, predicate and perspective of the old Memory Fact.");
  }
  if (database.prepare("SELECT 1 FROM memory_facts WHERE user_id='local' AND supersedes_fact_id=?").get(old.id)) {
    throw new ConflictError("The Memory Fact already has a replacement.");
  }
}

function promotePendingMemoryCandidate(candidate: MemoryFactCandidate, reviewNote: string | null, reviewClient: string) {
  const { proposedFact, proposedSources } = parseMemoryCandidateSubmission({
    fact: candidate.proposedFact, sources: candidate.proposedSources, proposedBy: candidate.proposedBy,
    reviewMode: candidate.reviewMode, writtenBy: candidate.writtenBy, requestId: candidate.requestId ?? undefined,
  });
  const factId = randomUUID();
  validateMemoryFactTargets(proposedFact, factId);
  insertMemoryFact({ id: factId, ...proposedFact, status: "active" });
  for (const source of proposedSources) createMemorySource({ id: randomUUID(), factId, ...source });
  if (proposedFact.supersedesFactId) invalidateMemoryFact(proposedFact.supersedesFactId, "superseded");
  database.prepare("UPDATE memory_fact_candidates SET status='promoted',review_note=?,promoted_fact_id=?,review_client=?,reviewed_at=CURRENT_TIMESTAMP WHERE id=? AND user_id='local'")
    .run(reviewNote,factId,reviewClient,candidate.id);
  return getMemoryFactCandidate(candidate.id)!;
}

export function submitMemoryFactCandidate(input: NewMemoryFactCandidate) {
  if (!input.client?.trim() || input.client.length > 200) throw new ConflictError("Memory write client is required and must not exceed 200 characters.");
  const parsed = parseMemoryCandidateSubmission({
    fact: input.proposedFact, sources: input.proposedSources, proposedBy: input.proposedBy,
    proposerModel: input.proposerModel, reviewMode: input.reviewMode, writtenBy: input.writtenBy, requestId: input.requestId,
  });
  return memoryWriteTransaction(() => {
    const writtenBy = parsed.writtenBy ?? "local";
    const existing = database.prepare("SELECT * FROM memory_fact_candidates WHERE user_id='local' AND request_id=?").get(input.requestId);
    if (existing) {
      const item = memoryFactCandidateFromRow(existing);
      if (item.client !== input.client || item.reviewMode !== parsed.reviewMode || item.writtenBy !== writtenBy ||
          item.proposedBy !== parsed.proposedBy || item.proposerModel !== parsed.proposerModel ||
          !isDeepStrictEqual(item.proposedFact, parsed.proposedFact) || !isDeepStrictEqual(item.proposedSources, parsed.proposedSources)) {
        throw new ConflictError("requestId was already used for a different Memory Candidate.");
      }
      return item;
    }
    validateMemoryFactTargets(parsed.proposedFact);
    database.prepare(`INSERT INTO memory_fact_candidates(id,user_id,proposed_fact,proposed_sources,proposed_by,proposer_model,review_mode,written_by,actor,client,request_id)
      VALUES(?,'local',?,?,?,?,?,?,'local',?,?)`)
      .run(input.id,JSON.stringify(parsed.proposedFact),JSON.stringify(parsed.proposedSources),parsed.proposedBy,parsed.proposerModel,parsed.reviewMode,writtenBy,input.client,input.requestId);
    const candidate = getMemoryFactCandidate(input.id)!;
    return parsed.reviewMode === "user_confirmed" ? promotePendingMemoryCandidate(candidate,null,input.client) : candidate;
  });
}

export function promoteMemoryFactCandidate(id: string, reviewNote: string | null, reviewClient = "local") {
  return memoryWriteTransaction(() => {
    const candidate = getMemoryFactCandidate(id);
    return candidate?.status === "pending" ? promotePendingMemoryCandidate(candidate,reviewNote,reviewClient) : null;
  });
}
export function rejectMemoryFactCandidate(id:string,reviewNote:string|null,reviewClient="local"){const result=database.prepare("UPDATE memory_fact_candidates SET status='rejected',review_note=?,review_client=?,reviewed_at=CURRENT_TIMESTAMP WHERE id=? AND user_id='local' AND status='pending'").run(reviewNote,reviewClient,id);return result.changes?getMemoryFactCandidate(id):null;}

if (!database.prepare("SELECT 1 FROM migrations WHERE version=103").get()) {
  database.exec("PRAGMA foreign_keys=OFF");
  try {
    database.exec("BEGIN");
    // Rebuild from the current schema, preserving every existing column, index and trigger.
    for (const table of ["reminders", "notification_deliveries"]) {
      const schema = String(database.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name=?").get(table)!.sql);
      if (!/CHECK\s*\(target_type IN/i.test(schema)) continue;
      const attached = database.prepare("SELECT sql FROM sqlite_master WHERE tbl_name=? AND type IN ('index','trigger') AND sql IS NOT NULL").all(table);
      const sequence = database.prepare("SELECT seq FROM sqlite_sequence WHERE name=?").get(table);
      const create = schema.replace(/CREATE TABLE\s+"?\w+"?/i, `CREATE TABLE ${table}_days`).replace(/CHECK\s*\(target_type IN\s*\(([^)]+)\)\)/i, "CHECK(target_type IN ($1,'important_date'))");
      database.exec(create);
      database.exec(`INSERT INTO ${table}_days SELECT * FROM ${table}; DROP TABLE ${table}; ALTER TABLE ${table}_days RENAME TO ${table};`);
      for (const item of attached) database.exec(String(item.sql));
      if (sequence) database.prepare("UPDATE sqlite_sequence SET seq=max(seq,?) WHERE name=?").run(sequence.seq, table);
    }
    database.exec(`CREATE TABLE important_dates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,user_id TEXT NOT NULL DEFAULT 'local',title TEXT NOT NULL CHECK(length(trim(title)) BETWEEN 1 AND 120),
      date TEXT NOT NULL,recurrence TEXT NOT NULL CHECK(recurrence IN ('none','yearly')),category TEXT NOT NULL DEFAULT '',note TEXT NOT NULL DEFAULT '',
      pinned INTEGER NOT NULL DEFAULT 0,archived INTEGER NOT NULL DEFAULT 0,reminder_time TEXT,reminder_days_before INTEGER NOT NULL DEFAULT 0 CHECK(reminder_days_before BETWEEN 0 AND 366),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
      CREATE UNIQUE INDEX idx_reminders_important_date ON reminders(source_id) WHERE source_type='important_date';
      INSERT INTO migrations(version) VALUES(103);`);
    if (database.prepare("PRAGMA foreign_key_check").all().length) throw new Error("Important dates migration failed foreign-key validation");
    database.exec("COMMIT");
  } catch (error) { database.exec("ROLLBACK"); throw error; }
  finally { database.exec("PRAGMA foreign_keys=ON"); }
}

if (!database.prepare("SELECT 1 FROM migrations WHERE version=104").get()) {
  database.exec(`BEGIN;
    CREATE TABLE important_date_categories(user_id TEXT NOT NULL DEFAULT 'local',name TEXT NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 40),color TEXT CHECK(color IS NULL OR (length(color)=7 AND color GLOB '#[0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F]')),updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(user_id,name));
    INSERT INTO migrations(version) VALUES(104); COMMIT;`);
}
if (!database.prepare("SELECT 1 FROM migrations WHERE version=105").get()) {
  database.exec(`BEGIN; ALTER TABLE important_dates ADD COLUMN calendar_type TEXT NOT NULL DEFAULT 'solar' CHECK(calendar_type IN ('solar','lunar'));
    ALTER TABLE important_dates ADD COLUMN lunar_date TEXT;
    ALTER TABLE important_dates ADD COLUMN lunar_leap_policy TEXT NOT NULL DEFAULT 'regular' CHECK(lunar_leap_policy IN ('regular','skip'));
    INSERT INTO migrations(version) VALUES(105); COMMIT;`);
}
if (!database.prepare("SELECT 1 FROM migrations WHERE version=106").get()) {
  database.exec(`BEGIN; ALTER TABLE important_dates ADD COLUMN background TEXT NOT NULL DEFAULT '{"kind":"none"}';
    ALTER TABLE important_dates ADD COLUMN background_image TEXT;
    ALTER TABLE important_dates ADD COLUMN background_image_version TEXT;
    INSERT INTO migrations(version) VALUES(106); COMMIT;`);
}
export function listImportantDateCategories() { return database.prepare("SELECT name,color FROM important_date_categories WHERE user_id='local' ORDER BY name").all().map(row => ({name:String(row.name),color:row.color ? String(row.color) : null})); }
if (!database.prepare("SELECT 1 FROM migrations WHERE version=107").get()) {
  database.exec("BEGIN; ALTER TABLE important_dates ADD COLUMN count_mode TEXT NOT NULL DEFAULT 'elapsed' CHECK(count_mode IN ('elapsed','ordinal')); INSERT INTO migrations(version) VALUES(107); COMMIT;");
}

if (!database.prepare("SELECT 1 FROM migrations WHERE version=108").get()) {
  database.exec("PRAGMA foreign_keys=OFF");
  try {
    database.exec("BEGIN");
    const schema=String(database.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='important_dates'").get()!.sql);
    const attached=database.prepare("SELECT sql FROM sqlite_master WHERE tbl_name='important_dates' AND type IN ('index','trigger') AND sql IS NOT NULL").all();
    const sequence=database.prepare("SELECT seq FROM sqlite_sequence WHERE name='important_dates'").get();
    database.exec(schema.replace(/CREATE TABLE\s+"?important_dates"?/i,"CREATE TABLE important_dates_repeat").replace(/recurrence IN \('none','yearly'\)/i,"recurrence IN ('none','weekly','monthly','yearly')"));
    database.exec("INSERT INTO important_dates_repeat SELECT * FROM important_dates; DROP TABLE important_dates; ALTER TABLE important_dates_repeat RENAME TO important_dates;");
    for(const row of attached)database.exec(String(row.sql));
    if(sequence)database.prepare("UPDATE sqlite_sequence SET seq=max(seq,?) WHERE name='important_dates'").run(sequence.seq);
    database.exec("ALTER TABLE important_dates ADD COLUMN display_mode TEXT NOT NULL DEFAULT 'auto' CHECK(display_mode IN ('auto','elapsed','countdown')); INSERT INTO migrations(version) VALUES(108);");
    if(database.prepare("PRAGMA foreign_key_check").all().length)throw new Error("Days repeat migration failed foreign-key validation");
    database.exec("COMMIT");
  }catch(error){database.exec("ROLLBACK");throw error;}finally{database.exec("PRAGMA foreign_keys=ON");}
}

if (!database.prepare("SELECT 1 FROM migrations WHERE version=113").get()) {
  database.exec("BEGIN; ALTER TABLE important_dates ADD COLUMN dual_birthday INTEGER NOT NULL DEFAULT 0 CHECK(dual_birthday IN (0,1) AND (dual_birthday=0 OR recurrence='yearly')); INSERT INTO migrations(version) VALUES(113); COMMIT;");
}

if (!database.prepare("SELECT 1 FROM migrations WHERE version=114").get()) {
  database.exec(`BEGIN;
    ALTER TABLE relation_people ADD COLUMN birthday_day_id INTEGER REFERENCES important_dates(id) ON DELETE SET NULL;
    CREATE INDEX relation_people_birthday_day ON relation_people(user_id,birthday_day_id) WHERE birthday_day_id IS NOT NULL;
    INSERT INTO migrations(version) VALUES(114); COMMIT;`);
}

// Keep tracking opt-in: old gifts retain the original event date and direction.
if (!database.prepare("SELECT 1 FROM migrations WHERE version=131").get()) {
  database.exec("BEGIN; ALTER TABLE relation_events ADD COLUMN gift_tracked INTEGER NOT NULL DEFAULT 0 CHECK(gift_tracked IN (0,1)); " +
    "ALTER TABLE relation_events ADD COLUMN gift_purchased_on TEXT; ALTER TABLE relation_events ADD COLUMN gift_sent_on TEXT; " +
    "ALTER TABLE relation_events ADD COLUMN gift_day_id INTEGER REFERENCES important_dates(id) ON DELETE SET NULL; ALTER TABLE relation_events ADD COLUMN gift_occasion_on TEXT; " +
    "ALTER TABLE relation_events ADD COLUMN gift_meeting_id INTEGER REFERENCES relation_events(id) ON DELETE SET NULL; " +
    "CREATE INDEX relation_gifts_pending ON relation_events(user_id,occurred_at DESC,id) WHERE gift_tracked=1 AND gift_sent_on IS NULL; " +
    "CREATE INDEX relation_gifts_by_meeting ON relation_events(gift_meeting_id) WHERE gift_meeting_id IS NOT NULL; INSERT INTO migrations(version) VALUES(131); COMMIT;");
}

if (!database.prepare("SELECT 1 FROM migrations WHERE version=132").get()) {
  database.exec("BEGIN; ALTER TABLE relation_people ADD COLUMN photo_crop TEXT; INSERT INTO migrations(version) VALUES(132); COMMIT;");
}

if (!database.prepare("SELECT 1 FROM migrations WHERE version=133").get()) {
  database.exec("BEGIN; ALTER TABLE food_logs ADD COLUMN meal_drink_id INTEGER REFERENCES drink_logs(id) ON DELETE SET NULL; CREATE UNIQUE INDEX food_logs_meal_drink_unique ON food_logs(meal_drink_id) WHERE meal_drink_id IS NOT NULL; INSERT INTO migrations(version) VALUES(133); COMMIT;");
}

export function saveImportantDateCategory(name:string,color:string|null){database.prepare("INSERT INTO important_date_categories(name,color) VALUES(?,?) ON CONFLICT(user_id,name) DO UPDATE SET color=excluded.color,updated_at=CURRENT_TIMESTAMP").run(name,color);return {name,color};}
export function getImportantDateBackground(id:number,version:string){const row=database.prepare("SELECT background_image FROM important_dates WHERE user_id='local' AND id=? AND background_image_version=?").get(id,version);return row?.background_image?String(row.background_image):null;}
export function listImportantDates() { return database.prepare(`SELECT ${importantDateColumns.map(column=>`d.${column}`).join(",")},c.color AS category_color FROM important_dates d LEFT JOIN important_date_categories c ON c.user_id=d.user_id AND c.name=d.category WHERE d.user_id='local' ORDER BY d.id`).all().map(importantDateFromRow); }
function syncImportantDateReminder(id: number) {
  const item = listImportantDates().find(item => item.id === id);
  const existing = database.prepare("SELECT id FROM reminders WHERE source_type='important_date' AND source_id=?").get(id);
  const due = item ? importantDateReminderAt(item) : null;
  if (!due) {
    if (existing) updateReminder(Number(existing.id), { isActive: false, status: "cancelled", nextDueAt: null, snoozedUntil: null });
    return;
  }
  const before = existing ? getReminder(Number(existing.id)) : null;
  if (before?.nextDueAt === due && before.isActive) { updateReminder(before.id, { title: item!.title }); return; }
  if (Date.parse(due) < Date.now()) {
    if (before) updateReminder(before.id, { isActive: false, status: "cancelled", nextDueAt: null, snoozedUntil: null });
    return;
  }
  const input = { title: item!.title, targetType: "important_date" as const, targetId: id, sourceType: "important_date", sourceId: id, scheduleType: "one_time" as const, startsAt: due, nextDueAt: due, dueHasExplicitTime: true, intervalValue: null, intervalUnit: null, timesOfDay: [], endsAt: null, timezone: "Asia/Shanghai", note: "", leadTimeMinutes: 0, repeatWhileOverdue: false, status: "scheduled" as const, isActive: true };
  if (before) updateReminder(before.id, { ...input, sentAt: null, lastNotifiedAt: null, snoozedUntil: null, cancelledAt: null });
  else createReminder(input);
}
export function saveImportantDate(id: number | null, input: ImportantDateInput) {
  database.exec("BEGIN");
  try {
    if(id!==null&&input.calendar===undefined){
      const existing=listImportantDates().find(item=>item.id===id);
      if(existing?.calendar==="lunar")input={...input,calendar:existing.calendar,lunar:existing.lunar,lunarLeapPolicy:existing.lunarLeapPolicy};
    }
    input=parseImportantDate(input.recurrence!=="yearly"&&input.dualBirthday===undefined?{...input,dualBirthday:false}:input);
    const row:Record<string,unknown> = importantDateToRow(input);
    if(input.background!==undefined){
      const image=input.background.kind==="photo"?(input.background.image??(id!==null?database.prepare("SELECT background_image FROM important_dates WHERE id=? AND user_id='local'").get(id)?.background_image:null)):null;
      if(input.background.kind==="photo"&&!image)throw new ValidationError("请选择背景图片");
      row.background_image=image;row.background_image_version=image?createHash("md5").update(String(image)).digest("hex"):null;
    }
    const keys = Object.keys(row), values = Object.values(row).map(value => typeof value === "boolean" ? Number(value) : value&&typeof value==="object"?JSON.stringify(value):value) as SQLInputValue[];
    if (id === null) {
      id = Number(database.prepare(`INSERT INTO important_dates(${keys.join(",")}) VALUES(${keys.map(() => "?").join(",")})`).run(...values).lastInsertRowid);
    } else if (!database.prepare(`UPDATE important_dates SET ${keys.map(key => `${key}=?`).join(",")},updated_at=CURRENT_TIMESTAMP WHERE id=? AND user_id='local'`).run(...values, id).changes) {
      database.exec("ROLLBACK"); return null;
    }
    if (input.category && input.categoryColor !== undefined) database.prepare("INSERT INTO important_date_categories(name,color) VALUES(?,?) ON CONFLICT(user_id,name) DO UPDATE SET color=excluded.color,updated_at=CURRENT_TIMESTAMP").run(input.category,input.categoryColor);
    syncImportantDateReminder(id);
    const item = listImportantDates().find(item => item.id === id)!;
    database.exec("COMMIT"); return item;
  } catch (error) { database.exec("ROLLBACK"); throw error; }
}
export function deleteImportantDate(id: number) {
  database.exec("BEGIN");
  try {
    const removed = database.prepare("DELETE FROM important_dates WHERE id=? AND user_id='local'").run(id).changes > 0;
    if (removed) syncImportantDateReminder(id);
    database.exec("COMMIT"); return removed;
  } catch (error) { database.exec("ROLLBACK"); throw error; }
}


if(!database.prepare("SELECT 1 FROM migrations WHERE version=134").get()){
 database.exec("BEGIN; ALTER TABLE daily_journal_entries ADD COLUMN journal_payload TEXT; ALTER TABLE daily_journal_entries ADD COLUMN journal_end_date TEXT; ALTER TABLE daily_journal_entries ADD COLUMN journal_time TEXT; CREATE INDEX journal_documents_date ON daily_journal_entries(user_id,date DESC,journal_time DESC,id DESC) WHERE journal_payload IS NOT NULL; INSERT INTO migrations(version) VALUES(134); COMMIT;");
}
if(!database.prepare("SELECT 1 FROM migrations WHERE version=136").get()){
  database.exec(`BEGIN;
    ALTER TABLE relation_events ADD COLUMN courtesies TEXT CHECK(courtesies IS NULL OR (json_valid(courtesies) AND json_type(courtesies)='array'));
    INSERT INTO migrations(version) VALUES(136);
    COMMIT;`);
}
if(!database.prepare("SELECT 1 FROM migrations WHERE version=137").get()){
  database.exec(`BEGIN;
    ALTER TABLE food_library ADD COLUMN drink_variants TEXT CHECK(drink_variants IS NULL OR (json_valid(drink_variants) AND json_type(drink_variants)='array'));
    INSERT INTO migrations(version) VALUES(137);
    COMMIT;`);
}
export function listJournalDocuments(input:import("./journal").JournalQuery={}){
 const where=["user_id='local'","journal_payload IS NOT NULL"],args:Array<string|number>=[];
 if(input.id!==undefined){where.push("id=?");args.push(input.id);}
 if(input.from){where.push("journal_end_date>=?");args.push(input.from);}
 if(input.to){where.push("date<=?");args.push(input.to);}
 if(input.search){where.push("instr(lower(content),lower(?))>0");args.push(input.search);}
 const order=input.sort==="asc"?"ASC":"DESC",limit=Math.min(Math.max(input.limit??60,1),200),offset=Math.max(input.offset??0,0);
 return(database.prepare("SELECT * FROM daily_journal_entries WHERE "+where.join(" AND ")+" ORDER BY date "+order+",journal_time IS NULL,journal_time "+order+",id "+order+" LIMIT ? OFFSET ?").all(...args,limit,offset) as Record<string,unknown>[]).map(journalRow);
}
export function saveJournalDocument(id:number|null,draft:import("./journal").JournalDraft){
 const row=journalFields(draft);
 if(id===null){const result=database.prepare("INSERT INTO daily_journal_entries(user_id,date,journal_end_date,journal_time,journal_payload,content,has_full_diary) VALUES('local',?,?,?,?,?,1)").run(row.date,row.journal_end_date,row.journal_time,JSON.stringify(row.journal_payload),row.content);return listJournalDocuments({id:Number(result.lastInsertRowid)})[0]??null;}
 const result=database.prepare("UPDATE daily_journal_entries SET date=?,journal_end_date=?,journal_time=?,journal_payload=?,content=?,updated_at=CURRENT_TIMESTAMP WHERE user_id='local' AND id=? AND journal_payload IS NOT NULL").run(row.date,row.journal_end_date,row.journal_time,JSON.stringify(row.journal_payload),row.content,id);
 return result.changes?listJournalDocuments({id})[0]??null:null;
}
export function deleteJournalDocument(id:number){return database.prepare("DELETE FROM daily_journal_entries WHERE user_id='local' AND id=? AND journal_payload IS NOT NULL").run(id).changes>0;}
