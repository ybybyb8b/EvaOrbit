import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { HOME_MODULE_IDS, normalizeHomeModuleOrder } from "./home-modules.ts";

test("normalizes a partial home module order without losing new modules", () => {
  const result = normalizeHomeModuleOrder(["cats", "food", "cats", "unknown"]);
  assert.deepEqual(result.slice(0, 2), ["cats", "food"]);
  assert.equal(result.length, HOME_MODULE_IDS.length);
  assert.deepEqual(new Set(result), new Set(HOME_MODULE_IDS));
});

test("drops the legacy Settings entry from saved Home orders", () => {
  const result = normalizeHomeModuleOrder(["settings", "eva", "inbox"]);
  assert.equal((result as readonly string[]).includes("settings"), false);
  assert.deepEqual(result.slice(0, 2), ["eva", "inbox"]);
});

test("Home keeps quick capture in the universal Log without favorite shortcuts", () => {
  const page = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");
  const calendar = readFileSync(new URL("../components/home-calendar-timeline.tsx", import.meta.url), "utf8");
  const quickLog = readFileSync(new URL("../app/home-quick-log.tsx", import.meta.url), "utf8");
  const options = readFileSync(new URL("../components/quick-log-options.ts", import.meta.url), "utf8");
  const picker = readFileSync(new URL("../components/quick-log-picker.tsx", import.meta.url), "utf8");
  const shell = readFileSync(new URL("../components/app-shell.tsx", import.meta.url), "utf8");
  const healthQuickLog = readFileSync(new URL("../app/health/health-quick-log.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(page, /HomeDestinations|home-destinations/);
  assert.match(calendar, /<BottomLogScope selectedDate=\{selected\} onSaved=\{refreshTasks\}/);
  assert.match(shell, /<HomeQuickLog key=\{pathname\}/);
  assert.match(quickLog, /<QuickLogTrigger label=\{action\?\.label\}/);
  assert.match(picker, /label\?\?\(english\?"Quick Log":"快速记录"\)/);
  assert.match(picker, /aria-label=\{title\}/);
  assert.doesNotMatch(quickLog, /<span>Log<\/span>/);
  assert.match(quickLog, /QUICK_LOG_OPTIONS/);
  assert.match(options, /\.\.\.HEALTH_QUICK_LOGS/);
  for (const kind of ["training", "weight", "period", "medication-dose", "health-record"]) assert.match(healthQuickLog, new RegExp(`kind: "${kind}"`));
  assert.match(healthQuickLog, /TrainingLogEditor/);
  assert.match(healthQuickLog, /WeightEditor/);
  assert.match(healthQuickLog, /HealthRecordEditor/);
  assert.match(healthQuickLog, /kind: "training", icon: Dumbbell/);
  assert.match(healthQuickLog, /kind: "weight", icon: Weight/);
  assert.match(healthQuickLog, /kind: "health-record", icon: Health/);
  assert.match(options, /from "reicon-react"/);
  assert.match(picker, /icon:LogIcon/);
  assert.match(picker, /<LogIcon className="home-quick-log-icon"/);
  assert.match(quickLog, /tracker\.quickCaptureEnabled/);
  assert.match(quickLog, /\/api\/trackers\/\$\{tracker\.id\}\/entries/);
  assert.match(quickLog, /if \(!tracker\.quickCaptureEnabled\) \{ setSelectedTracker\(tracker\); return; \}/);
  assert.match(healthQuickLog, /<Editor initialDate=\{initialDate\}/);
  assert.match(healthQuickLog, /<HealthRecordEditor initialType=\{scene.kind\} initialDate=\{initialDate\}/);
  assert.equal(healthQuickLog.match(/initialDate=\{initialDate\}/g)?.length, 7);
  assert.match(healthQuickLog, /\/api\/health\/weight\?limit=1/);
  assert.doesNotMatch(healthQuickLog, /AppleHealthSection|WeightSettingsSheet|DailyEnergyCard/);
});

test("Home passes due reminders into the shared task list", () => {
  const page = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");
  const timeline = readFileSync(new URL("../components/home-calendar-timeline.tsx", import.meta.url), "utf8");
  assert.match(page, /getDueReminders\(50, now, \{ readOnly: true \}\)/);
  assert.match(page, /<HomeCalendarTimeline[^>]*dueItems=\{due\}/);
  assert.match(timeline, /<HomeTasksSummary[^>]*reminders=\{dueItems\?\?\[\]\}/);
});

test("Global mobile chrome excludes Login from the scroll-aware header", () => {
  const shell = readFileSync(new URL("../components/app-shell.tsx", import.meta.url), "utf8");
  const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
  assert.match(shell, /const hasGlobalHeader = !inParlor && pathname !== "\/login";/);
  assert.match(shell, /window\.scrollY \/ 80/);
  assert.match(shell, /<header ref=\{globalHeaderRef\} className="mobile-global-header"/);
  assert.match(css, /\.mobile-global-header \{[^}]*env\(safe-area-inset-top\)[^}]*z-index:55/);
  assert.match(css, /\.mobile-global-header::before \{[^}]*background:var\(--surface-canvas\)/);
  assert.match(css, /\.mobile-global-header::before \{[^}]*backdrop-filter:blur\(12px\)/);
  assert.match(css, /\.mobile-global-header::before \{[^}]*inset:0 0 -56px[^}]*mask-image:linear-gradient/);
  assert.match(css, /\.mobile-global-header::before \{[^}]*opacity:var\(--header-opacity,0\)/);
  assert.doesNotMatch(css, /\.mobile-global-header::before \{[^}]*transition:opacity/);
});
