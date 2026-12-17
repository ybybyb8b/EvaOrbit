import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";
import { trainingPlanDayVariant, trainingTemplate } from "../src/lib/training-plan.ts";
import { trainingSessionTitle } from "../src/lib/training-session.ts";
import { trainingRecordsWithoutSources, trainingWorkoutSession, workoutActivityLabel, workoutStatus } from "../src/lib/training-workout.ts";

test("Day capsules only preview; switching requires an explicit action and confirmation", async () => {
  const slots = [], requests = [], confirmations = [];
  let cursor = 0, confirmSwitch = false;
  const jsx = (type, props) => ({ type, props });
  const editor = () => null;
  const plan = { ...trainingTemplate(), version: 1, updatedAt: "" };
  const react = {
    useState(initial) {
      const index = cursor++;
      if (!(index in slots)) slots[index] = typeof initial === "function" ? initial() : initial;
      return [slots[index], next => { slots[index] = typeof next === "function" ? next(slots[index]) : next; }];
    },
    useRef: initial => slots[cursor++] ??= { current: initial },
    useEffect: () => { cursor++; },
    useMemo: create => create(),
    useLayoutEffect: () => { cursor++; },
    useSyncExternalStore: (_subscribe, _getSnapshot, getServerSnapshot) => getServerSnapshot(),
  };
  const code = ts.transpileModule(readFileSync("src/app/health/training-section.tsx", "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const loaded = {};
  const earlierWorkout = { id: 99, occurredAt: "2026-10-14T15:50:00Z", trainingType: "strength", bodyParts: ["背"], teacher: "", course: "", durationMinutes: 25, workout: { workout: { activityType: 50, activityName: "traditionalStrengthTraining" } } };
  const request=async(url, options)=>{requests.push({url,...options});if(!options?.method)return {ok:true,json:async()=>[earlierWorkout,{...earlierWorkout,id:100,planCompleted:true}]};const payload=JSON.parse(options.body);return {ok:true,json:async()=>({...plan,currentDayId:payload.currentDayId,version:2})};};
  new Function("require", "exports", "window", "fetch", code)(name => {
    if (name === "react") return react;
    if (name === "reicon-react") return { ArrowSwapHorizontal: "swap-icon" };
    if(name.endsWith("form-preview"))return {useFormPreview:()=>false};
    if(name.endsWith("health-data-context"))return {useHealthData:()=>({read:request}),HealthLink:"health-link"};
    if (name.endsWith("error-notice")) return { ErrorNotice: "error-notice" };
    if (name.endsWith("use-data-refresh")) return { useServerDataState: react.useState, useDataRefresh: () => {} };
    if (name === "react/jsx-runtime") return { jsx, jsxs: jsx };
    if (name.endsWith("locale-controller")) return { useLocale: () => ({ english: false }) };
    if (name.endsWith("bottom-log-core")) return { PageLogAction: "log-action" };
    if (name.endsWith("page-heading")) return { PageHeading:"page-heading" };
    if (name.endsWith("page-navigation-heading")) return { PageNavigationBackAction:"page-back" };
    if (name === "./training-recovery") return { TrainingRecovery:"training-recovery" };
    if (name === "./training-history") return { TrainingHistory:"training-history" };
    if (name === "./training-session-detail") return { TrainingSessionDetail:"training-session-detail" };
    if (name.endsWith("form-sheet")) return {FormSheet:"form-sheet"};
    if (name.endsWith("destructive-confirmation")) return { confirmAction: async (message, action) => { assert.equal(action, "switchDay"); confirmations.push(message); return confirmSwitch; } };
    if (name.endsWith("disclosure")) return {Disclosure:"disclosure"};
    if (name.endsWith("icons")) return { Icon: "icon" };
    if (name.endsWith("date-time-field")) return { compactDateTimeValue: () => "" };
    if (name.endsWith("time")) return { dateInEvaOrbit: () => "2026-10-15", shiftDate: value => value };
    if (name.endsWith("training-library")) return { TrainingLibraryManager: "training-library" };
    if (name === "@/lib/training-plan") return { trainingPlanDayVariant };
    if (name.endsWith("training-plan-editor")) return { TrainingPlanEditor: "plan-editor" };
    if (name.endsWith("training-session")) return { trainingSessionTitle };
    if (name.endsWith("training-workout")) return { trainingRecordsWithoutSources, trainingWorkoutSession, workoutActivityLabel, workoutStatus };
    if (name.endsWith("training-workout-picker")) return { TrainingWorkoutSegments:"workout-segments" };
    if (name.endsWith("training-workout-summary")) return { TrainingWorkoutSummary:"workout-summary" };
    if (name.endsWith("training-record-details")) return { TrainingRecordDetails:"training-details",hasTrainingDetails:()=>false };
    if (name.endsWith("training-section.module.css")) return { default: {} };
    if (name.endsWith("training-log-editor")) return {
      TrainingLogEditor: editor,
      trainingTypeLabels: Object.fromEntries(["strength", "cardio", "mixed"].map(type => [type, { en: type, zh: type }])),
      trainingBodyPartLabels: Object.fromEntries(["手臂", "核心", "腿", "背", "全身"].map(part => [part, { en: part, zh: part }])),
    };
    throw new Error(name);
  }, loaded, {}, async (url, options) => {
    requests.push({ url, ...options });
    const payload = JSON.parse(options.body);
    return { ok: true, json: async () => ({ ...plan, currentDayId: payload.currentDayId, version: 2 }) };
  });
  const text = node => node == null || typeof node === "boolean" ? "" : Array.isArray(node) ? node.map(text).join("") : typeof node === "object" ? text(node.props?.children) : String(node);
  const nodes = node => node == null || typeof node !== "object" ? [] : Array.isArray(node) ? node.flatMap(nodes) : [node, ...nodes(node.props?.children)];
  const render = () => { cursor = 0; return nodes(loaded.TrainingSection({ initial: [earlierWorkout], initialRecent: [], initialSuggestions: { teachers: [], courses: [], presets: [] }, initialPlan: plan, today: "2026-10-15" })); };
  const button = (tree, name) => tree.find(node => node.type === "button" && text(node) === name);
  let tree = render();
  button(tree, "Day 3").props.onClick(); tree = render();
  assert.equal(requests.length, 0);
  assert.equal(confirmations.length, 0);
  assert.ok(tree.some(node => node.type === "h3" && text(node).includes("Day 3")));
  assert.equal(button(tree, "Day 3").props["aria-pressed"], true);
  assert.equal(button(tree, "Day 1").props["aria-current"], "step");
  assert.equal(button(tree, "完成并记录"), undefined);
  button(tree, "设为待练").props.onClick();
  assert.equal(confirmations.length, 1);
  assert.equal(requests.length, 0, "dismissing confirmation never writes progress");
  confirmSwitch = true;
  button(tree, "设为待练").props.onClick();
  await new Promise(resolve => setImmediate(resolve)); tree = render();
  assert.equal(requests.length, 1);
  assert.equal(JSON.parse(requests[0].body).currentDayId, "day-3");
  assert.equal(button(tree, "Day 3").props["aria-current"], "step");
  assert.equal(button(tree, "设为待练"), undefined);
  button(tree, "完成并记录").props.onClick(); tree = render();
  assert.equal(tree.find(node => node.type === editor).props.planCompletion.plan.currentDayId, "day-3");
  assert.equal(requests.length, 1, "opening the log editor also leaves progress unchanged");
  const originalEditor = tree.find(node => node.type === editor);
  assert.equal(originalEditor.props.record, undefined, "opening the plan form leaves the original Workout independent");
  assert.deepEqual(originalEditor.props.initialWorkouts, [earlierWorkout]);
  tree.find(node => node.type === "log-action").props.onClick(); tree = render();
  const temporaryEditor = tree.find(node => node.type === editor);
  assert.equal(temporaryEditor.props.compact, true, "Log opens the compact standalone editor directly");
  assert.equal(temporaryEditor.props.planCompletion, undefined);
  assert.equal(temporaryEditor.props.record, undefined);
  assert.equal(requests.filter(request => request.method === "PUT" || request.method === "POST").length, 1, "choosing temporary training leaves the plan unchanged");
});
