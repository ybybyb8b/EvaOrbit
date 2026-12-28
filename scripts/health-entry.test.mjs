import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import * as jsx from "react/jsx-runtime";
import ts from "typescript";
import * as episode from "../src/lib/symptom-episode.ts";
import { shiftDate } from "../src/lib/time.ts";
import { healthRecordUsesStatus } from "../src/lib/health-dashboard.ts";

const today = "2026-12-24";

// Re-render the same component after invoking its actual field handlers.
function fixture(english = false) {
  const state = [], writes = [];
  let index = 0;
  const hooks = {
    useState(initial) {
      const slot = index++;
      if (!(slot in state)) state[slot] = typeof initial === "function" ? initial() : initial;
      return [state[slot], next => { state[slot] = typeof next === "function" ? next(state[slot]) : next; }];
    },
  };
  const shared = {
    ...episode, useLocale: () => ({ english }), useFormPreview: () => false,
    useHealthData: () => ({ read: async (_, init) => {
      writes.push(JSON.parse(init.body));
      return { ok: true, json: async () => ({ id: 1 }) };
    }}),
    useFormHistory: () => [], historyValues: (_, key) => key === "title" ? ["头痛"] : [],
    currentLocalDate: () => today, shiftDate, healthRecordUsesStatus,
    compactDateTimePayload: value => ({ value, hasExplicitTime: value.includes("T") }),
    compactDateTimeValue: value => value ?? "",
  };
  function load(file) {
    const source = readFileSync(new URL("../src/app/health/" + file, import.meta.url), "utf8");
    const code = ts.transpileModule(source, { fileName: file, compilerOptions: {
      target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX,
    }}).outputText;
    const exports = {};
    new Function("require", "exports", code)(name => {
      if (name === "react") return hooks;
      if (name === "react/jsx-runtime") return jsx;
      if (name.endsWith(".css")) return { default: {} };
      return shared;
    }, exports);
    return exports;
  }
  Object.assign(shared, load("health-record-utils.ts"), load("health-record-editor.tsx"));
  const { HealthEntrySheet } = load("health-quick-log.tsx");
  return { writes, ...shared, HealthEntrySheet, render(component, props) { index = 0; return component(props); } };
}

function nodes(tree) {
  if (!tree?.props) return [];
  return [tree, ...[tree.props.children].flat(Infinity).flatMap(nodes)];
}

test("Health offers 11 direct actions, record-only callers offer 7, neither creates notes", () => {
  for (const includeDaily of [true, false]) {
    const f = fixture();
    const render = () => f.render(f.HealthEntrySheet, { initialDate: today, includeDaily });
    const buttons = nodes(render()).filter(node => node.type === "button");
    assert.equal(buttons.length, includeDaily ? 11 : 7);
    const labels = buttons.map(button => button.props.children[1].props.children);
    assert.equal(new Set(labels).size, labels.length);
    assert.equal(labels.includes("服药"), includeDaily);
    assert.ok(!labels.includes("随手记"));
    buttons[labels.indexOf("就诊")].props.onClick();
    const editor = render().props.children;
    assert.equal(editor.props.initialType, "visit");
    assert.equal(editor.props.initialDate, today);
  }
});

test("a symptom can be saved using only marked quick choices with no invented time", async () => {
  const f = fixture();
  const render = () => f.render(f.HealthRecordEditor, { initialType: "symptom", formId: "test", onSaved() {} });
  for (const label of ["头痛", "轻度", "昨天"]) {
    const tree = nodes(render());
    const date = tree.find(node => node.props.quick);
    const button = [...tree, ...nodes(date.type(date.props))].find(node => node.props.children === label);
    assert.equal(button.props["data-form-change"], true);
    button.props.onClick();
  }
  await render().props.onSubmit({ preventDefault() {} });
  const [entry] = f.writes;
  assert.equal(entry.title, "头痛");
  assert.equal(entry.details.severity, "mild");
  assert.equal(entry.occurredAt, "2026-12-23");
  assert.equal(entry.occurredHasExplicitTime, false);
});

test("editing a legacy note keeps its fields separate when correcting the category", () => {
  const f = fixture();
  const editing = { type: "note", title: "旧标题", summary: "旧内容", details: { source: "旧来源" }, occurredAt: today };
  const render = () => nodes(f.render(f.HealthRecordEditor, { editing, formId: "test" }));
  const switchTo = type => render().find(node => node.props.label === "记录类型").props.onValueChange(type);
  switchTo("test");
  assert.equal(render().find(node => node.props.suggestionLabel === "检查项目").props.value, "");
  assert.equal(render().find(node => node.type === "textarea").props.value, "");
  switchTo("note");
  assert.equal(render().find(node => node.props.suggestionLabel === "标题").props.value, "旧标题");
  assert.equal(render().find(node => node.type === "textarea").props.value, "旧内容");
});

test("legacy severity labels refill in either language and save enum values", async () => {
  for (const [old, english, label] of [["轻度", true, "Mild"], ["Mild", false, "轻度"], ["mild", true, "Mild"]]) {
    const f = fixture(english);
    const editing = { type: "symptom", title: "QA", summary: "", status: "active", details: { severity: old }, occurredAt: today };
    const tree = f.render(f.HealthRecordEditor, { editing, formId: "test", onSaved() {} });
    const button = nodes(tree).find(node => node.type === "button" && node.props.children === label);
    assert.equal(button.props["aria-pressed"], true);
    assert.deepEqual(nodes(tree).find(node => node.props.suggestionLabel).props.suggestions, []);
    await tree.props.onSubmit({ preventDefault() {} });
    assert.equal(f.writes[0].details.severity, "mild");
  }
});
