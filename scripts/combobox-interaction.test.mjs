import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";
import path from "node:path";

// Exercise the shipped event handlers with controlled hook state, without a DOM dependency.
function harness(file, exportName, initialProps, environment = {}) {
  const slots = []; let cursor = 0; let tree; let props = initialProps;
  const jsx = (type, props) => ({ type, props });
  const react = {
    Children: { toArray: children => [children].flat(Infinity).filter(child => child !== null && child !== undefined && child !== false) },
    isValidElement: child => Boolean(child && typeof child === "object" && child.type),
    createContext: value => ({ value }), useContext: context => context.value,
    useId: () => "test-list", useEffect: () => {}, useLayoutEffect: environment.layoutEffect ?? (() => {}), useCallback: callback => callback,
    useRef: value => { const index = cursor++; return slots[index] ??= { current: value }; },
    useState: value => { const index = cursor++; if (!(index in slots)) slots[index] = typeof value === "function" ? value() : value; return [slots[index], next => { slots[index] = typeof next === "function" ? next(slots[index]) : next; }]; },
  };
  const modules = new Map();
  function load(file) {
    if (modules.has(file)) return modules.get(file);
    const loaded = { exports: {} };
    const code = ts.transpileModule(readFileSync(file, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
    const require = name => {
      if (name === "react") return react;
      if (name.endsWith("business-request-context")) return {useBusinessRequest:()=>environment.fetch??globalThis.fetch};
      if (name === "react/jsx-runtime") return { jsx, jsxs: jsx, Fragment: "fragment" };
      if (name === "react-dom") return { createPortal: node => node, flushSync: update => update() };
      if (name === "reicon-react") return { Trash2: "minimal-trash" };
      if (name.endsWith("locale-controller")) return { useLocale: () => ({ english: environment.english ?? false, language: environment.english ? "en" : "zh-CN" }) };
      if (name.endsWith("cats-data-context")) return {useCatsData:()=>({read:environment.fetch??globalThis.fetch,local:false})};
      if (name.endsWith("form-preview")) return {useFormPreview:()=>environment.previewOnly??false,FormPreviewNotice:"form-preview-notice"};
      if (name.endsWith("food-data-context")) return {useFoodData:()=>({read:environment.fetch??globalThis.fetch,local:false}),useFoodLink:fallback=>fallback};
      if (name.endsWith("drink-record-card")) return load("src/components/drink-record-card.tsx");
      if (name.endsWith("page-loading")) return load("src/components/page-loading.tsx");
      if (name.endsWith("select-dropdown")) return { SelectDropdown: "dropdown" };
      if (name.endsWith("suggested-input")) return { SuggestedInput: "suggested-input" };
      if (name.endsWith("use-form-history")) return { useFormHistory: () => [], historyValues: () => [] };
      if (name.endsWith("choice-select")) return { ChoiceSelect: "choice-select" };
      if (name.endsWith("note-textarea")) return { NoteTextarea: "textarea" };
      if (name.endsWith("cat-log-picker")) return { CatLogPicker: "cat-log-picker", catRecordTitles: { event: "Record care", medication: "Medication" } };
      if (name.endsWith(".css")) return { default: {} };
      if (name === "next/link") return { default: "link" };
      if (name === "./drink-variants") return load("src/app/drinks/drink-variants.tsx");
      if (name.endsWith("food-name-input")) return { FoodNameInput: "food-name-input" };
      if (name.endsWith("food-library-picker")) return { FoodLibraryPicker: "library-picker" };
      if (name.endsWith("food-link-picker")) return { FoodLinkPicker: "link-picker" };
      if (name.endsWith("food-delete-action")) return { FoodDeleteAction: "delete-action" };
      if (name.endsWith("food-consumption-fields")) return { FoodConsumptionFields: "consumption-fields", consumptionFromItem: load("src/app/food/food-consumption-fields.tsx").consumptionFromItem };
      if (name.endsWith("native-bridge")) return { reconcileNativeNotifications: async () => {} };
      if (name.endsWith("form-sheet")) return { FormSheet: "sheet" };
      if (name.endsWith("disclosure")) return { Disclosure: "disclosure" };
      if (name.endsWith("action-toast")) return { showActionToast() {} };
      if (name.endsWith("error-notice")) return { ErrorNotice: "error-notice" };
      if (name.endsWith("icons")) return { Icon: "icon" };
      if (name.endsWith("client-json-cache")) return { invalidateCachedJson() {} };
      if (name.endsWith("searchable-select")) return { SearchableSelect: "searchable-select" };
      if (name.endsWith("date-time-input")) return { DateTimeInput: "date-time-input" };
      if (name.endsWith("date-time-field")) return load("src/components/date-time-field.tsx");
      if (name.endsWith("date-picker")) return { DatePicker: "date-picker" };
      if (name.startsWith("@/lib/")) return load(`src/lib/${name.slice(6)}.ts`);
      if (name.startsWith(".") && file.startsWith("src/lib/")) return load(path.posix.join(path.posix.dirname(file), name).replace(/\.ts$/, "") + ".ts");
      throw Error(`Unexpected import ${name}`);
    };
    new Function("require", "module", "exports", "document", "fetch", "window", "getComputedStyle", "ResizeObserver", code)(require, loaded, loaded.exports, environment.document ?? { activeElement: null }, environment.fetch ?? globalThis.fetch, environment.window, environment.getComputedStyle, environment.ResizeObserver);
    modules.set(file, loaded.exports); return loaded.exports;
  }
  const component = load(file)[exportName];
  function nodes(node = tree) { return !node || typeof node !== "object" ? [] : Array.isArray(node) ? node.filter(child => child !== undefined).flatMap(nodes) : [node, ...nodes(node.props?.children ?? null)]; }
  function render() { cursor = 0; tree = component(props); return tree; }
  function input() { return nodes().find(node => node.type === "input" && node.props.role === "combobox"); }
  return { render, nodes, input, setProps: next => { props = { ...props, ...next }; }, slots };
}

for (const keepClearOfAnchor of [true, undefined]) test(`suggestion popup follows its field even when the iOS-like top layer is shifted (legacy option: ${keepClearOfAnchor})`, () => {
  const effects = [], noop = () => {};
  const viewport = { offsetLeft: 0, offsetTop: 40, width: 402, height: 370, addEventListener: noop, removeEventListener: noop };
  const layer = { getBoundingClientRect: () => ({ top: 24 }) };
  const body = { getBoundingClientRect: () => ({ top: 40, bottom: 370 }), closest: () => layer };
  const field = { getBoundingClientRect: () => ({ left: 18, right: 384, width: 366, top: 280, bottom: 330 }), closest: () => body };
  const popup = { style: {}, showPopover: noop, hidePopover: noop, scrollHeight: 130, getBoundingClientRect() {
    const left = parseFloat(this.style.left) || 0;
    const top = (parseFloat(this.style.top) || 0) - 72;
    const height = Math.min(130, parseFloat(this.style.maxHeight) || 130);
    return { left, right: left + (parseFloat(this.style.width) || 0), top, bottom: top + height, height };
  } };
  const h = harness("src/components/select-dropdown.tsx", "SelectDropdown", { anchor: { current: field }, onClose: noop, keepClearOfAnchor }, {
    layoutEffect: effect => effects.push(effect),
    document: { addEventListener: noop, removeEventListener: noop },
    window: { visualViewport: viewport, addEventListener: noop, removeEventListener: noop, cancelAnimationFrame: noop },
    getComputedStyle: () => ({ paddingTop: "54px" }),
    ResizeObserver: class { observe() {} disconnect() {} },
  });
  const tree = h.render();
  tree.props.ref(popup);
  effects.forEach(effect => effect());
  const bounds = popup.getBoundingClientRect();
  assert.equal(popup.style.visibility, "visible");
  assert.ok(bounds.top >= 78);
  assert.equal(bounds.bottom, field.getBoundingClientRect().top - 6);
});

test("deleting the last candidate preserves the current value and allows explicit recreation", () => {
  const deleted = [];
  const actions = { busy: false, error: "", remove(value) { deleted.push(value); h.setProps({ suggestions: [] }); }, create(value) { h.setProps({ suggestions: [value] }); } };
  const h = harness("src/components/suggested-input.tsx", "SuggestedInput", { value: "Alpha", suggestions: ["Alpha"], suggestionLabel: "动作", suggestionActions: actions, onValueChange() {} });
  h.render(); h.input().props.onFocus({}); h.render();
  h.nodes().find(node => node.props?.["aria-label"] === "删除选项「Alpha」").props.onClick(); h.render();
  assert.equal(h.input().props.value, "Alpha"); assert.equal(h.input().props["aria-expanded"], true);
  assert.deepEqual(deleted, ["Alpha"]);
  assert.equal(h.nodes().some(node => node.props?.className === "input-removed-options"), false);
  h.input().props.onChange({ target: { value: "Alpha" } }); h.render();
  h.nodes().find(node => node.props?.className?.includes("eo-select-create")).props.onClick(); h.render();
  h.input().props.onFocus({}); h.render();
  assert.ok(h.nodes().some(node => node.props?.["aria-label"] === "删除选项「Alpha」"));
});

test("shared creatable input opens, filters, selects, closes, reopens and preserves free input", () => {
  let value = "";
  const h = harness("src/components/suggested-input.tsx", "SuggestedInput", { value, suggestions: ["Alpha", "Beta"], suggestionLabel: "品牌", onValueChange: next => { value = next; h.setProps({ value }); } });
  h.render();
  h.slots[0].current = { focus() { h.input().props.onFocus({}); } };
  assert.equal(h.input().props["aria-expanded"], false);
  h.input().props.onFocus({}); h.render();
  assert.equal(h.input().props["aria-expanded"], true);
  assert.equal(h.nodes().filter(node => node.props?.role === "option").length, 2);
  assert.equal(h.nodes().some(node => node.props?.className === "input-recommendations"), false);
  h.input().props.onChange({ target: { value: "bet" } }); h.render();
  assert.equal(value, "bet");
  const beta = h.nodes().find(node => node.props?.role === "option" && node.props.children[0].props.children === "Beta");
  assert.ok(beta); assert.equal(h.nodes().some(node => node.props?.role === "option" && node.props.children[0].props.children === "Alpha"), false);
  beta.props.onClick(); h.render();
  assert.equal(value, "Beta"); assert.equal(h.input().props["aria-expanded"], false);
  // Moving away and back should expose all historical values, including the selected one.
  h.nodes()[0].props.onBlur({ relatedTarget: null }); h.input().props.onFocus({}); h.render();
  assert.equal(h.nodes().filter(node => node.props?.role === "option").length, 2);
  h.input().props.onChange({ target: { value: "New brand" } }); h.render();
  const create = h.nodes().find(node => node.props?.className?.includes("eo-select-create"));
  assert.ok(create); create.props.onClick(); h.render();
  assert.equal(value, "New brand"); assert.equal(h.input().props["aria-expanded"], false);
  h.input().props.onClick({}); h.render();
  h.input().props.onKeyDown({ key: "Escape", nativeEvent: {}, preventDefault() {}, stopPropagation() {} }); h.render();
  assert.equal(h.input().props["aria-expanded"], false);
  // Free text persists even without selecting a create option.
  h.input().props.onChange({ target: { value: "Unconfirmed value" } }); h.render();
  h.nodes()[0].props.onBlur({ relatedTarget: null }); h.render();
  assert.equal(value, "Unconfirmed value");
});

test("free text without history never opens an empty suggestion popup", () => {
  let value = "";
  const h = harness("src/components/suggested-input.tsx", "SuggestedInput", { value, suggestions: [], suggestionLabel: "Reason", onValueChange: next => { value = next; h.setProps({ value }); } });
  const input = () => h.nodes().find(node => node.type === "input");
  h.render(); input().props.onFocus({}); h.render();
  input().props.onChange({ target: { value: "Annual checkup" } }); h.render();
  assert.equal(value, "Annual checkup");
  assert.equal(input().props.role, undefined);
  assert.equal(h.nodes().some(node => node.type === "dropdown"), false);
});

test("late history does not reopen a field after the user leaves it", () => {
  const h = harness("src/components/suggested-input.tsx", "SuggestedInput", { value: "", suggestions: [], suggestionLabel: "购买渠道", onValueChange() {} });
  h.render(); h.nodes().find(node => node.type === "input").props.onFocus({}); h.render();
  h.nodes()[0].props.onBlur({ relatedTarget: null });
  h.setProps({ suggestions: ["天猫超市"] }); h.render();
  assert.equal(h.input().props["aria-expanded"], false);
  h.input().props.onFocus({}); h.render();
  assert.ok(h.nodes().some(node => node.props?.role === "option"));
});

test("history selection preserves committed tags and replaces only the typed partial tag", () => {
  let value = "已有";
  const h = harness("src/components/suggested-input.tsx", "SuggestedInput", { value, tags: true, suggestions: ["完整标签"], suggestionLabel: "标签", onValueChange: next => { value = next; h.setProps({ value }); } });
  h.render(); h.input().props.onFocus({}); h.render();
  h.input().props.onChange({ target: { value: "完整" } }); h.render();
  h.nodes().find(node => node.props?.role === "option").props.onClick(); h.render();
  assert.equal(value, "已有, 完整标签");
  assert.equal(h.input().props.value, "");
});

test("a deliberate suggestion tap commits during IME composition without selecting on Enter", () => {
  let value = "王", blurred = 0;
  const h = harness("src/components/suggested-input.tsx", "SuggestedInput", { value, suggestions: ["王老师"], suggestionLabel: "老师", onValueChange: next => { value = next; h.setProps({ value }); } });
  h.render();
  h.slots[0].current = { blur() { blurred++; h.input().props.onCompositionEnd({ currentTarget: { value } }); }, focus() {} };
  h.input().props.onFocus({}); h.render();
  h.input().props.onChange({ target: { value } }); h.render();
  h.input().props.onCompositionStart();
  h.input().props.onKeyDown({ key: "Enter", nativeEvent: { isComposing: true }, preventDefault() { assert.fail("IME Enter must remain available to the input method"); } });
  assert.equal(value, "王");
  h.nodes().find(node => node.props?.role === "option" && node.props.children[0].props.children === "王老师").props.onClick(); h.render();
  assert.equal(value, "王老师");
  assert.equal(blurred, 1);
  assert.equal(h.input().props["aria-expanded"], false);
});

test("medication keeps end date optional and saves a date-only course without a reminder", async () => {
  let payload;
  const h = harness("src/app/cats/cat-record-editor.tsx", "CatRecordEditor", { pets: [{ id: 1, name: "Luna" }], initialPetId: 1, initialKind: "medication", initialDate: "2026-10-19", onSaved() {} }, { english: true, fetch: async (url, options) => {
    assert.equal(url, "/api/cats/records"); payload = JSON.parse(options.body); return { ok: true, json: async () => ({ ...payload, id: 9 }) };
  } });
  h.render();
  const field = label => h.nodes().find(node => node.props?.label === label);
  field("Medication name").props.onChange("Recorded medicine"); h.render();
  assert.equal(field("End date · Optional").props.optional, true);
  assert.equal(field("Amount per dose").props.optional, true);
  await h.nodes().find(node => node.type === "form").props.onSubmit({ preventDefault() {} });
  assert.equal(payload.name, "Recorded medicine");
  assert.equal(payload.startedHasExplicitTime, false);
  assert.equal(payload.endedAt, null);
  assert.equal(payload.active, true);
  assert.equal(payload.createMedicationReminder, false);
});

test("care keeps a specific project name separate from its optional category", async () => {
  let payload;
  const h = harness("src/app/cats/cat-record-editor.tsx", "CatRecordEditor", { pets: [{ id: 1, name: "Luna" }], initialPetId: 1, initialKind: "event", initialDate: "2026-10-19", onSaved() {} }, { english: true, fetch: async (_, options) => { payload = JSON.parse(options.body); return { ok: true, json: async () => ({ ...payload, id: 8 }) }; } });
  h.render();
  h.nodes().find(node => node.props?.label === "What was done?").props.onChange("Nail trim"); h.render();
  await h.nodes().find(node => node.type === "form").props.onSubmit({ preventDefault() {} });
  assert.equal(payload.title, "Nail trim");
  assert.equal(payload.eventType, "care");
  assert.equal(payload.occurredHasExplicitTime, false);
});

test("date and time share a row and keep the date when time is added or cleared", () => {
  for (const english of [false, true]) {
    let value = { date: "2026-10-10", time: "" };
    const h = harness("src/components/date-time-field.tsx", "DateTimeField", { label: "日期", optionalDate: true, value, now: () => "09:41", onChange: next => { value = next; h.setProps({ value }); } }, { english });
    h.render();
    const add = () => h.nodes().find(node => node.props.className === "date-time-add");
    const time = () => h.nodes().find(node => typeof node.type === "function" && node.type.name === "TimeInput");
    assert.equal(time(), undefined);
    assert.equal(add().props.children, english ? "Add time" : "添加时间");
    add().props.onClick({ detail: 1 });
    h.render();
    assert.equal(time().props.value, "09:41");
    assert.deepEqual(value, { date: "2026-10-10", time: "09:41" });
    time().props.onValueChange("13:27");
    h.render();
    assert.equal(value.time, "13:27");
    const clear = h.nodes().find(node => node.props.className === "date-time-clear");
    assert.equal(clear.props.children, "×");
    clear.props.onClick();
    h.render();
    assert.deepEqual(value, { date: "2026-10-10", time: "" });
    assert.equal(time(), undefined);
    assert.equal(add().props.disabled, false);
    h.nodes().find(node => node.type === "date-picker").props.onValueChange("");
    h.render();
    assert.equal(add().props.disabled, true);
  }
});

test("time input accepts raw digits and keeps invalid hours or minutes visible without committing them", () => {
  let value = "09:41";
  const h = harness("src/components/date-time-field.tsx", "TimeInput", { value, labelledBy: "time", onValueChange: next => { value = next; h.setProps({ value }); } });
  h.render();
  const type = (next, inputType = "insertText", start = next.length) => {
    const input = { value: next, selectionStart: start, selectionEnd: start, selectionDirection: "none",
      setSelectionRange(a, b, direction) { this.selectionStart = a; this.selectionEnd = b; this.selectionDirection = direction; } };
    h.nodes()[0].props.onChange({ target: input, currentTarget: input, nativeEvent: { inputType } });
    h.render();
    return input;
  };
  type("１９３７");
  assert.equal(h.nodes()[0].props.value, "19:37");
  assert.equal(value, "19:37");
  type("1977");
  assert.equal(h.nodes()[0].props.value, "19:77");
  assert.equal(value, "19:37");
  assert.equal(new RegExp(`^${h.nodes()[0].props.pattern}$`).test(h.nodes()[0].props.value), false);
  const first = type("9:37", "deleteContentBackward", 0);
  assert.equal(first.selectionStart, 0);
  assert.equal(h.nodes()[0].props.value, "9:37");
  assert.equal(value, "19:37");
  type("1937", "deleteContentBackward", 2);
  assert.equal(h.nodes()[0].props.value, "1937");
  assert.equal(value, "19:37");
  type("0930", "insertFromPaste");
  assert.equal(value, "09:30");
  type("", "deleteContentBackward", 0);
  assert.equal(value, "");
});

test("ChoiceSelect uses common presentation and keeps only a hidden native form control", () => {
  let value = 0; let changes = 0; let focused = false;
  const options = [0, 1, 2, 3, 4, 5].map(value => ({ type: "option", props: { value, children: String(value), disabled: value === 4 } }));
  const h = harness("src/components/choice-select.tsx", "ChoiceSelect", { value, name: "number", children: options, required: true, onChange: event => { value = Number(event.target.value); changes++; h.setProps({ value }); } });
  h.render();
  const native = () => h.nodes().find(node => node.type === "select");
  const visible = () => h.nodes().find(node => node.type === "searchable-select");
  h.slots[0].current = { value: "0", dispatchEvent(event) { assert.equal(event.type, "change"); assert.equal(event.bubbles, true); native().props.onChange({ target: this, currentTarget: this }); } };
  h.slots[1].current = { querySelector() { return { focus() { focused = true; }, closest() {}, click() {} }; } };
  visible().props.onValueChange("2"); h.render();
  assert.equal(value, 2); assert.equal(changes, 1);
  assert.equal(visible().props.value, "2");
  assert.equal(visible().props.options.find(option => option.value === "4").disabled, true);
  assert.equal(visible().props.options.length, 6);
  native().props.onInvalid({ preventDefault() {} }); assert.equal(focused, true);
  assert.equal(native().props.hidden, true);
  assert.equal(native().props.required, true);
  assert.equal(native().props.name, "number");
});

test("fixed shared choices use capsules while searchable resources retain a dropdown", () => {
  let value = "";
  const options = ["", "a", "b", "c", "d"].map(value => ({ value, label: value || "未评价" }));
  const h = harness("src/components/searchable-select.tsx", "SearchableSelect", { label: "评价", value, options, searchable: false, onValueChange: next => { value = next; h.setProps({ value }); } });
  h.render(); h.nodes().find(node => node.type === "button" && node.props.children[0] === "b").props.onClick(); h.render();
  assert.equal(value, "b"); assert.equal(h.nodes().some(node => node.type === "details"), false);
  assert.equal(h.nodes().filter(node => node.type === "button").length, 4);
  h.nodes().find(node => node.type === "button" && node.props.children[0] === "b").props.onClick(); h.render();
  assert.equal(value, "");
  h.setProps({ searchable: true }); h.render(); assert.equal(h.nodes().some(node => node.type === "details"), true);
});


test("fixed and searchable dropdowns share a top-layer panel and Reicon arrow, while fixed labels follow locale", () => {
  for (const searchable of [false, true]) {
    const options = ["其他", "咖啡", "茶", "奶茶", "汽水", "果汁"].map(value => ({ value, label: value }));
    const h = harness("src/components/searchable-select.tsx", "SearchableSelect", { value: "咖啡", options, label: "类型", searchable, onValueChange() {} }, { english: true });
    h.render();
    assert.ok(h.nodes().find(node=>node.type==="icon"&&node.props.name==="chevronDown"));
    h.nodes().find(node=>node.type==="details").props.onToggle({currentTarget:{open:true}}); h.render();
    assert.equal(h.nodes().filter(node=>node.type==="dropdown").length,1);
    assert.equal(h.nodes().some(node=>node.props.className==="searchable-select-menu"),false);
    assert.equal(h.nodes().some(node=>node.type==="input"&&node.props.type==="search"),searchable);
    const option=h.nodes().find(node=>node.type==="button"&&node.props.children.props.children[0].props.children[0]===(searchable?"咖啡":"Coffee"));
    assert.ok(option);
    assert.equal(option.props.className.includes("user-content"),searchable);
  }
});

test("catalog input localizes its controls while preserving the user's drink name", () => {
  for (const english of [false, true]) {
    const h = harness("src/app/food/food-name-input.tsx", "FoodNameInput", { kind: "drink", value: "乌龙茶", label: "喝了什么", onValueChange() {}, onSelect() {} }, { english });
    h.render();
    assert.equal(h.input().props.value, "乌龙茶");
    assert.equal(h.input().props["aria-label"], english ? "What did you drink?" : "喝了什么");
    assert.equal(/[\u4e00-\u9fff]/.test(h.input().props.placeholder), !english);
  }
});

test("food meals reuse shared capsules, have no recommendation badge, and details remain visible", () => {
  const h = harness("src/app/food/food-record-editor.tsx", "FoodRecordEditor", { date:"2026-10-10", initialMealType:"lunch", onClose(){}, onSaved(){} });
  h.render();
  const meal=()=>h.nodes().find(node=>node.type==="searchable-select"&&node.props.label==="餐次");
  assert.equal(meal().props.value,"lunch"); assert.equal(meal().props.searchable,false);
  assert.equal(h.nodes().some(node=>node.type==="details"||node.type==="summary"),false);
  assert.equal(h.nodes().some(node=>node.type==="small"&&node.props.children==="推荐"),false);
  meal().props.onValueChange("dinner");h.render();assert.equal(meal().props.value,"dinner");
  h.nodes().find(node=>node.type==="searchable-select"&&node.props.label==="场景").props.onValueChange("restaurant");h.render();
  const rating=h.nodes().find(node=>node.type==="searchable-select"&&node.props.label==="评价");
  assert.equal(rating.props.clearable,true);assert.equal(rating.props.value,"");
});

const foodRows = h => h.nodes().filter(node => node.type === "consumption-fields");
const foodRow = (h, name) => foodRows(h).find(node => node.props.name === name).props;
const foodButton = (h, label) => h.nodes().find(node => node.type === "button" && node.props.children === label);
function renameFood(h, title) {
  foodButton(h, "改名").props.onClick(); h.render();
  h.nodes().find(node => node.type === "input" && node.props.maxLength === 200).props.onChange({ target: { value: title } }); h.render();
}

test("food keeps calorie input optional, preserves hidden bounds and places notes after location", async () => {
  let payload;
  const record = { id: 1, title: "午餐", description: "原有明细\n\n份量说明：原有份量\n\n原有备注", occurredAt: "2026-10-09T04:00:00.000Z", occurredHasExplicitTime: false, mealType: "lunch", scene: "restaurant", rating: "good", estimatedKcal: 180, kcalMin: 0, kcalMax: 240, confidence: "medium", portion: "原有份量", notes: "原有备注", foodPlaceId: 2, foodPlaceName: "餐厅", foodDishIds: [3] };
  const h = harness("src/app/food/food-record-editor.tsx", "FoodRecordEditor", { date: "2026-10-10", record, onClose() {}, onSaved() {} }, { fetch: async (_, options) => { payload = JSON.parse(options.body); return { ok: true }; } });
  h.render();
  const labels = h.nodes().filter(node => node.type === "span").map(node => node.props.children);
  const mealIndex = labels.indexOf("餐次");
  const sceneIndex = labels.indexOf("场景（可选）");
  assert.ok(mealIndex >= 0 && sceneIndex > mealIndex, "optional scene follows the meal field");
  assert.equal(labels.includes("热量估算 kcal"), false);
  const nodes = h.nodes();
  const dateIndex = nodes.findIndex(node => node.type?.name === "DateTimeField" && node.props.label === "日期");
  const foodIndex = nodes.findIndex(node => node.type === "food-name-input");
  assert.ok(dateIndex >= 0 && foodIndex > dateIndex, "the shared date field precedes food search");
  const placeIndex = nodes.findIndex(node => node.type === "link-picker");
  const notesIndex = nodes.findIndex(node => node.type === "textarea");
  assert.ok(placeIndex >= 0 && notesIndex > placeIndex, "notes follow the location picker");
  assert.equal(nodes.filter(node => node.type === "input" && node.props.type === "number").length, 1);
  assert.equal(nodes.some(node => node.type === "p" && node.props.children === "热量与营养 · 可选"), false);
  assert.equal(nodes.some(node => node.type === "p" && node.props.children === "按店铺查找（备选）"), false);
  await nodes.find(node => node.type === "form").props.onSubmit({ preventDefault() {} });
  assert.equal(payload.kcalMin, 0); assert.equal(payload.kcalMax, 240); assert.equal(payload.estimatedKcal, 180);
  assert.equal(payload.description, "原有明细\n\n份量说明：原有份量\n\n原有备注"); assert.equal("portion" in payload, false); assert.equal("notes" in payload, false); assert.equal(nodes.filter(node => node.type === "textarea").length, 1);
  assert.equal(payload.occurredHasExplicitTime, false); assert.deepEqual(payload.foodDishIds, [3]);
});

test("Food search clears after each selection, shows one row per selection and saves complete names", async () => {
  for (const menu of [false, true]) {
    let payload;
    const h=harness("src/app/food/food-record-editor.tsx","FoodRecordEditor",{date:"2026-10-10",onClose(){},onSaved(){}},{fetch:async(_,options)=>{payload=JSON.parse(options.body);return{ok:true};}});
    const primary=()=>h.nodes().find(node=>node.type==="food-name-input"&&node.props.label==="吃了什么");
    h.render();primary().props.onValueChange("黄油");h.render();
    primary().props.onSelect({key:menu?"menu:2":"library:11",name:"黄油小面包",placeId:menu?2:null,placeName:menu?"面包店":"",menu:menu?{id:2}:null,library:{id:11,name:"黄油小面包",brand:"",referenceType:"per_serving",referenceKcal:180,referenceEnergyKj:null,servingKcal:180,servingWeight:null},servingKcal:180});h.render();
    assert.equal(primary().props.value,"");
    assert.equal(h.nodes().filter(node=>node.props?.["aria-label"]==="已选食物").length,1);
    assert.equal(foodRow(h, "黄油小面包").dish, menu);
    await h.nodes().find(node=>node.type==="form").props.onSubmit({preventDefault(){}});h.render();
    assert.equal(payload.title,"黄油小面包");assert.equal(payload.foodLibraryItems[0].foodLibraryId,11);
    assert.deepEqual(payload.foodDishIds,menu?[2]:[]);assert.equal(payload.foodPlaceId,null);
    primary().props.onValueChange("黄油");h.render();
    primary().props.onSelect({key:menu?"menu:2":"library:11",name:"黄油小面包",placeId:menu?2:null,placeName:menu?"面包店":"",menu:menu?{id:2}:null,library:{id:11,name:"黄油小面包"},servingKcal:180});h.render();
    assert.equal(primary().props.value,"","duplicate selection clears the query without duplicating a link");
    await h.nodes().find(node=>node.type==="form").props.onSubmit({preventDefault(){}});h.render();
    assert.equal(payload.foodLibraryItems.length,1);assert.deepEqual(payload.foodDishIds,menu?[2]:[]);
    primary().props.onValueChange("牛奶");h.render();
    primary().props.onSelect({key:"library:12",name:"纯牛奶",placeId:null,placeName:"",library:{id:12,name:"纯牛奶",brand:"",referenceType:"per_serving",referenceKcal:120,referenceEnergyKj:null,servingKcal:120,servingWeight:null},servingKcal:120});h.render();
    await h.nodes().find(node=>node.type==="form").props.onSubmit({preventDefault(){}});h.render();
    assert.equal(payload.title,"黄油小面包 + 纯牛奶");assert.deepEqual(payload.foodLibraryItems.map(item=>item.foodLibraryId),[11,12]);
    primary().props.onValueChange("没有选中的搜索词");h.render();
    await h.nodes().find(node=>node.type==="form").props.onSubmit({preventDefault(){}});h.render();
    assert.equal(payload.title,"黄油小面包 + 纯牛奶","search text must not overwrite the record name");
    renameFood(h, "早餐的小面包");
    await h.nodes().find(node=>node.type==="form").props.onSubmit({preventDefault(){}});h.render();
    assert.equal(payload.title,"早餐的小面包","a later manual title edit remains authoritative");
  }
});

test("Food appends menu and Library selections, rejects duplicates, supports multiple sources and removes dishes individually", async () => {
  let payload;
  const h=harness("src/app/food/food-record-editor.tsx","FoodRecordEditor",{date:"2026-10-10",onClose(){},onSaved(){}},{fetch:async(_,options)=>{payload=JSON.parse(options.body);return{ok:true};}});
  const save=async()=>{await h.nodes().find(node=>node.type==="form").props.onSubmit({preventDefault(){}});h.render();};
  const add=item=>{h.nodes().find(node=>node.type==="food-name-input"&&node.props.label==="吃了什么").props.onSelect(item);h.render();};
  const library={id:11,name:"食品 A",brand:"",referenceType:"per_100g",referenceKcal:100,referenceEnergyKj:null,servingKcal:null,servingWeight:null};
  h.render();
  add({key:"menu:1",name:"菜品 A",placeId:2,placeName:"店铺",menu:{id:1},library,servingKcal:null});
  add({key:"menu:2",name:"菜品 B",placeId:2,placeName:"店铺",menu:{id:2},servingKcal:null});
  add({key:"library:12",name:"食品 B",placeId:null,placeName:"",library:{...library,id:12,name:"食品 B"},servingKcal:null});
  await save();assert.deepEqual(payload.foodDishIds,[1,2]);assert.deepEqual(payload.foodLibraryItems.map(item=>item.foodLibraryId),[11,12]);assert.equal(payload.foodPlaceId,null);
  assert.equal(payload.title,"菜品 A + 菜品 B + 食品 B");
  add({key:"menu:2",name:"菜品 B",placeId:2,placeName:"店铺",menu:{id:2},servingKcal:null});
  await save();assert.deepEqual(payload.foodDishIds,[1,2]);
  add({key:"menu:3",name:"外店菜品",placeId:3,placeName:"外店",menu:{id:3},servingKcal:null});
  await save();assert.equal(payload.foodPlaceId,null);assert.deepEqual(payload.foodDishIds,[1,2,3]);assert.equal(payload.foodLibraryItems.length,2);
  foodRow(h, "菜品 A").onRemove();h.render();
  await save();assert.deepEqual(payload.foodDishIds,[2,3]);assert.deepEqual(payload.foodLibraryItems.map(item=>item.foodLibraryId),[12]);
  renameFood(h, "我手动维护的标题");
  add({key:"menu:4",name:"菜品 D",placeId:2,placeName:"店铺",menu:{id:4},servingKcal:null});
  await save();assert.equal(payload.title,"我手动维护的标题");assert.deepEqual(payload.foodDishIds,[2,3,4]);assert.equal(payload.foodLibraryItems.length,1);
});

test("Food rows rehydrate, remove the final item and preserve free-text recording", async () => {
  let payload;
  const reference={referenceType:"per_serving",referenceKcal:180,referenceEnergyKj:null,servingWeight:null,servingKcal:180};
  const record={id:1,title:"黄油小面包",description:"原备注",occurredAt:"2026-10-09T04:00:00Z",occurredHasExplicitTime:false,mealType:"lunch",scene:"other",rating:null,estimatedKcal:180,kcalMin:null,kcalMax:null,confidence:"medium",foodPlaceId:null,foodDishIds:[],foodKcalMode:"auto",foodLibraryItems:[{foodLibraryId:11,item:{id:11,name:"黄油小面包",brand:""},quantity:1,unit:"serving",nutritionReference:reference,calculatedKcal:180}]};
  const h=harness("src/app/food/food-record-editor.tsx","FoodRecordEditor",{date:"2026-10-10",record,onClose(){},onSaved(){}},{fetch:async(_,options)=>{payload=JSON.parse(options.body);return{ok:true};}});
  const primary=()=>h.nodes().find(node=>node.type==="food-name-input");
  const save=async()=>{await h.nodes().find(node=>node.type==="form").props.onSubmit({preventDefault(){}});h.render();};
  h.render();assert.equal(primary().props.value,"");assert.equal(h.nodes().filter(node=>node.type==="food-name-input").length,1);
  assert.equal(foodRow(h, "黄油小面包").value.quantity, 1);
  primary().props.onValueChange("自制蛋羹");h.render();
  foodRow(h, "黄油小面包").onRemove();h.render();
  assert.equal(h.nodes().some(node=>node.props?.["aria-label"]==="已选食物"),false);
  await save();assert.equal(payload.title,"自制蛋羹");assert.deepEqual(payload.foodLibraryItems,[]);assert.equal(payload.foodLibraryId,null);assert.equal(payload.foodKcalMode,"manual");assert.equal(payload.estimatedKcal,null);assert.equal(payload.description,"原备注");
  primary().props.onRecord("自制蛋羹");h.render();assert.equal(primary().props.value,"");
  await save();assert.equal(payload.title,"自制蛋羹");assert.deepEqual(payload.foodLibraryItems,[]);
});

test("removing the last food clears its inferred place but preserves a manually selected place", async () => {
  for(const manual of [false,true]){
    let payload;
    const h=harness("src/app/food/food-record-editor.tsx","FoodRecordEditor",{date:"2026-10-10",onClose(){},onSaved(){}},{fetch:async(_,options)=>{payload=JSON.parse(options.body);return{ok:true};}});
    h.render();
    if(manual){h.nodes().find(node=>node.type==="link-picker").props.onChange([2]);h.render();}
    const library={id:11,name:"面包",brand:"",referenceType:"per_serving",referenceKcal:180,referenceEnergyKj:null,servingKcal:180,servingWeight:null};
    h.nodes().find(node=>node.type==="food-name-input").props.onSelect({key:"library:11",name:"面包",placeId:2,placeName:"面包店",library,servingKcal:180});h.render();
    assert.deepEqual(h.nodes().find(node=>node.type==="link-picker").props.selected,manual?[2]:[]);
    foodRow(h, "面包").onRemove();h.render();
    assert.deepEqual(h.nodes().find(node=>node.type==="link-picker").props.selected,manual?[2]:[]);
    h.nodes().find(node=>node.type==="food-name-input").props.onValueChange("手填餐食");h.render();
    await h.nodes().find(node=>node.type==="form").props.onSubmit({preventDefault(){}});h.render();
    assert.equal(payload.foodPlaceId,manual?2:null);assert.deepEqual(payload.foodLibraryItems,[]);
  }
});

test("removing a menu row preserves a shared nutrition reference until its last menu is removed", async () => {
  let payload;
  const h=harness("src/app/food/food-record-editor.tsx","FoodRecordEditor",{date:"2026-10-10",onClose(){},onSaved(){}},{fetch:async(_,options)=>{payload=JSON.parse(options.body);return{ok:true};}});
  const library={id:11,name:"面包营养",brand:"",referenceType:"per_serving",referenceKcal:180,referenceEnergyKj:null,servingKcal:180,servingWeight:null};
  h.render();
  for(const id of [1,2]){h.nodes().find(node=>node.type==="food-name-input").props.onSelect({key:`menu:${id}`,name:`面包 ${id}`,placeId:2,placeName:"面包店",menu:{id},library,servingKcal:180});h.render();}
  assert.equal(foodRows(h).length,2);
  assert.equal(foodRow(h, "面包 1").value.quantity, 1);
  assert.equal(foodRow(h, "面包 2").shared, true);
  for(const id of [1,2]){
    foodRow(h, `面包 ${id}`).onRemove();h.render();
    if(id===1){await h.nodes().find(node=>node.type==="form").props.onSubmit({preventDefault(){}});h.render();assert.deepEqual(payload.foodDishIds,[2]);assert.equal(payload.foodLibraryItems.length,1);assert.equal(payload.title,"面包 2");}
  }
  assert.equal(h.nodes().some(node=>node.type==="consumption-fields"),false);
  assert.equal(h.nodes().find(node=>node.type==="food-name-input").props.required,true);
});

test("Food preserves manual calories on weight edits and clears hidden bounds only after calorie changes", async () => {
  let payload;
  const reference={referenceType:"per_100g",referenceKcal:200,referenceEnergyKj:null,servingWeight:100,servingKcal:200};
  const record={id:1,title:"午餐",description:"备注",occurredAt:"2026-10-09T04:00:00Z",occurredHasExplicitTime:false,mealType:"lunch",scene:"restaurant",rating:null,foodDishIds:[],consumedWeightG:250,foodLibraryItems:[{foodLibraryId:1,item:{id:1,name:"食品",brand:""},quantity:250,unit:"g",nutritionReference:reference,calculatedKcal:500}],foodKcalMode:"manual",estimatedKcal:900,kcalMin:800,kcalMax:1000,confidence:"high"};
  const h=harness("src/app/food/food-record-editor.tsx","FoodRecordEditor",{date:"2026-10-10",record,onClose(){},onSaved(){}},{fetch:async(_,options)=>{payload=JSON.parse(options.body);return{ok:true};}});
  const save=async()=>{await h.nodes().find(node=>node.type==="form").props.onSubmit({preventDefault(){}});h.render();};
  h.render();
  const row = foodRow(h, "食品");
  row.onChange({ ...row.value, quantity: 200, calculatedKcal: 400 }); h.render();
  await save();assert.equal(payload.foodKcalMode,"manual");assert.equal(payload.estimatedKcal,900);assert.equal(payload.kcalMin,800);assert.equal(payload.kcalMax,1000);assert.equal(payload.foodLibraryItems[0].quantity,200);assert.equal(payload.consumedWeightG,250);assert.equal(payload.confidence,"high");
  foodButton(h,"修改热量").props.onClick();h.render();
  h.nodes().find(node=>node.type==="input"&&node.props.step==="any").props.onChange({target:{value:"750"}});h.render();
  await save();assert.equal(payload.estimatedKcal,750);assert.equal(payload.kcalMin,null);assert.equal(payload.kcalMax,null);assert.equal(payload.confidence,"high");
  h.nodes().find(node=>node.type==="button"&&node.props.children==="恢复自动计算").props.onClick();h.render();
  await save();assert.equal(payload.foodKcalMode,"auto");assert.equal(payload.estimatedKcal,400);assert.equal(payload.kcalMin,null);assert.equal(payload.kcalMax,null);
});

test("single Food ml/serving quantities stay editable independently of measured grams", async () => {
  for(const unit of ["ml","serving"]){
    let payload;
    const record={id:1,title:"食品",description:"",occurredAt:"2026-10-09T04:00:00Z",occurredHasExplicitTime:false,mealType:"lunch",scene:"other",rating:null,estimatedKcal:100,kcalMin:null,kcalMax:null,confidence:"low",foodKcalMode:"auto",consumedWeightG:90,foodDishIds:[],foodLibraryItems:[{foodLibraryId:1,item:{id:1,name:"食品",brand:""},quantity:unit==="ml"?100:0.5,unit,nutritionReference:{referenceType:unit==="ml"?"per_100ml":"per_serving",referenceKcal:100,referenceEnergyKj:null,servingKcal:200,servingWeight:null},calculatedKcal:100}]};
    const h=harness("src/app/food/food-record-editor.tsx","FoodRecordEditor",{date:"2026-10-10",record,onClose(){},onSaved(){}},{fetch:async(_,options)=>{payload=JSON.parse(options.body);return{ok:true};}});
    h.render();const fields=h.nodes().find(node=>node.type==="consumption-fields");
    fields.props.onChange({...fields.props.value,quantity:unit==="ml"?150:0.75,calculatedKcal:150});h.render();
    await h.nodes().find(node=>node.type==="form").props.onSubmit({preventDefault(){}});
    assert.equal(payload.foodLibraryItems[0].unit,unit);assert.equal(payload.foodLibraryItems[0].quantity,unit==="ml"?150:0.75);assert.equal(payload.consumedWeightG,90);assert.equal(payload.estimatedKcal,150);
  }
});

test("food amount stays in its own row and switches units only with a known conversion", () => {
  let changed;
  const value={foodLibraryId:1,item:{id:1,name:"食品",brand:""},quantity:100,unit:"g",nutritionReference:{referenceType:"per_100g",referenceKcal:100,referenceEnergyKj:null,servingWeight:200,servingKcal:200},calculatedKcal:100};
  const h=harness("src/app/food/food-consumption-fields.tsx","FoodConsumptionFields",{value,name:"食品",onChange:next=>{changed=next;},onLoaded(){},onRemove(){}});
  h.render();const units=h.nodes().find(node=>node.type==="choice-select");assert.ok(units);assert.equal(h.nodes().find(node=>node.type==="input").props.value,100);
  units.props.onChange({target:{value:"serving"}});assert.equal(changed.unit,"serving");assert.equal(changed.quantity,0.5);assert.equal(changed.calculatedKcal,100);
  h.setProps({value:{...value,unit:"g",quantity:100,nutritionReference:{...value.nutritionReference,referenceType:"per_100ml",servingWeight:null}}});h.render();
  h.nodes().find(node=>node.type==="choice-select").props.onChange({target:{value:"ml"}});assert.equal(changed.unit,"ml");assert.equal(changed.quantity,null,"mass must not be guessed as volume");
});

test("optional capsules start empty, omit the empty pill and toggle off; fixed sugar can show six choices", () => {
  let value = "";
  const options = ["", "a", "b", "c", "d", "e", "f"].map(value => ({ value, label: value || "未填写" }));
  const h = harness("src/components/searchable-select.tsx", "SearchableSelect", { label: "糖度", value, options, searchable: false, clearable: true, presentation: "capsules", onValueChange: next => { value = next; h.setProps({ value }); } });
  h.render();
  const buttons = () => h.nodes().filter(node => node.type === "button");
  assert.equal(buttons().length, 6);
  assert.equal(buttons().some(node => node.props["aria-pressed"]), false);
  buttons()[0].props.onClick(); h.render(); assert.equal(value, "a");
  buttons()[0].props.onClick(); h.render(); assert.equal(value, "");
  h.setProps({ presentation: "auto", options: options.slice(0, 6) }); h.render();
  assert.equal(buttons().length, 5);
});

test("measured food and drink amounts calculate decimal calories and persist separately from historical capacity", async () => {
  const reference = { id: 4, name: "测试物品", brand: "", referenceEnergyKj: null, referenceKcal: 40, servingKcal: null, servingWeight: null, referenceType: "per_100ml" };
  for (const kind of ["food", "drink"]) {
    let payload;
    const h = harness(kind === "food" ? "src/app/food/food-record-editor.tsx" : "src/app/drinks/drink-ui.tsx", kind === "food" ? "FoodRecordEditor" : "DrinkRecordEditor", { date: "2026-10-10", initialDate: "2026-10-10", onClose() {}, onSaved() {} }, { fetch: async (_, options) => { payload = JSON.parse(options.body); return { ok: true }; } });
    h.render();
    h.nodes().find(node => node.type === "food-name-input" && !node.props.placeId).props.onSelect({ key: "library:4", name: "测试物品", placeId: null, placeName: "", servingKcal: null, library: { ...reference, referenceType: kind === "food" ? "per_100g" : "per_100ml" } });
    h.render();
    function setAmount(value) {
      if (kind === "drink") h.nodes().find(node => node.type === "input" && node.props.step === "0.01").props.onChange({ target: { value: String(value) } });
      else {
        const row = foodRow(h, "测试物品");
        row.onChange({ ...row.value, quantity: value, calculatedKcal: value * 0.4 });
      }
      h.render();
    }
    setAmount(250.25);
    await h.nodes().find(node => node.type === "form").props.onSubmit({ preventDefault() {} });
    assert.equal(kind === "food" ? payload.foodLibraryItems[0].quantity : payload.consumedVolumeMl, 250.25);
    if (kind === "drink") {
      assert.equal("volumeMl" in payload, false);
      assert.equal(payload.drinkKcalMode, "auto");
      assert.ok(h.nodes().some(node => node.type === "strong" && node.props.children === "100.1 kcal"));
    } else assert.equal(payload.estimatedKcal, 100.1);
    setAmount(0);
    await h.nodes().find(node => node.type === "form").props.onSubmit({ preventDefault() {} });
    if (kind === "drink") assert.ok(h.nodes().some(node => node.type === "strong" && node.props.children === "0 kcal"));
    else assert.equal(payload.estimatedKcal, 0);
  }
});

test("renaming and searching preserve the drink link until a replacement is explicitly chosen", async () => {
  let payload;
  const record={id:1,occurredAt:"2026-10-09T04:00:00.000Z",occurredHasExplicitTime:false,name:"拿铁",brand:"历史品牌",drinkType:"coffee",volumeMl:350,caffeineMg:0,sugarLevel:"",temperature:null,rating:null,estimatedKcal:null,kcalMin:0,kcalMax:120,confidence:"medium",notes:"",foodLibraryId:3,foodPlaceId:1,foodPlaceName:"咖啡店",drinkMenuId:2,drinkMenuName:"拿铁"};
  const h=harness("src/app/drinks/drink-ui.tsx","DrinkRecordEditor",{record,suggestions:{names:[],brands:[]},onClose(){},onSaved(){}},{fetch:async(_,options)=>{payload=JSON.parse(options.body);return{ok:true};}});
  const save=async()=>h.nodes().find(node=>node.type==="form").props.onSubmit({preventDefault(){}});
  const name=()=>h.nodes().find(node=>node.type==="food-name-input"&&!node.props.placeId);
  h.render();await save();h.render();assert.equal(payload.foodLibraryId,3);assert.equal(payload.drinkMenuId,2);assert.equal(payload.kcalMax,120);
  foodButton(h,"改名").props.onClick();h.render();
  h.nodes().find(node=>node.type==="input"&&node.props.maxLength===200).props.onChange({target:{value:"我的拿铁"}});h.render();
  await save();assert.equal(payload.customName,"我的拿铁");assert.equal(payload.drinkMenuId,2);assert.equal(payload.foodLibraryId,3);
  foodButton(h,"更换饮品").props.onClick();h.render();
  name().props.onValueChange("乌龙");h.render();await save();assert.equal(payload.drinkMenuId,2);
  name().props.onSelect({key:"menu:5",name:"乌龙茶",placeId:4,placeName:"茶店",menu:{id:5,drinkType:"tea"},library:{id:9,drinkType:"tea",referenceType:"per_serving",referenceKcal:80,referenceEnergyKj:null,servingWeight:null,servingKcal:80},servingKcal:80});h.render();await save();h.render();
  assert.equal(payload.foodPlaceId,4);assert.equal(payload.foodLibraryId,9);assert.equal(payload.drinkMenuId,5);assert.equal(payload.drinkType,"tea");assert.equal(payload.estimatedKcal,null);assert.equal(payload.customName,null);
  foodButton(h,"按一整份计入").props.onClick();h.render();await save();assert.equal(payload.drinkKcalMode,"serving");assert.equal(payload.consumedVolumeMl,null);
  assert.equal(payload.occurredHasExplicitTime,false);assert.equal("caffeineMg" in payload,false);assert.equal("brand" in payload,false);assert.equal("volumeMl" in payload,false);
  foodButton(h,"更换饮品").props.onClick();h.render();
  name().props.onRecord("手填饮品");h.render();await save();
  assert.equal(payload.name,"手填饮品");assert.equal(payload.foodPlaceId,null);assert.equal(payload.foodLibraryId,null);assert.equal(payload.drinkMenuId,null);assert.equal(payload.estimatedKcal,null);
});

test("free input with more than five recommendations uses search and preserves free text", () => {
  const h = harness("src/components/suggested-input.tsx", "SuggestedInput", { value: "", recommendationStyle: "chips", suggestions: ["A", "B", "C", "D", "E", "F"], suggestionLabel: "饮品", onValueChange() {} });
  h.render(); h.input().props.onFocus({}); h.render();
  assert.equal(h.nodes()[0].props["data-recommendation-style"], "search");
  assert.equal(h.nodes().filter(node => node.props?.role === "option").length, 6);
  assert.equal(h.nodes().some(node => node.props?.className === "input-recommendations"), false);
});

test("capsule-only, disabled and read-only inputs keep their existing strategy", () => {
  for (const props of [{ recommendationStyle: "chips" }, { disabled: true }, { readOnly: true }]) {
    const h = harness("src/components/suggested-input.tsx", "SuggestedInput", { value: "", suggestions: ["Alpha"], suggestionLabel: "城市", onValueChange() {}, ...props });
    h.render(); const input = h.nodes().find(node => node.type === "input"); input.props.onFocus({}); h.render();
    assert.equal(h.nodes().some(node => node.type === "dropdown"), false);
  }
  const numeric = harness("src/components/suggested-input.tsx", "SuggestedInput", { value: "", type: "number", suggestions: ["1", "2"], suggestionLabel: "数值", onValueChange() {} });
  numeric.render(); numeric.nodes().find(node => node.type === "input").props.onFocus({}); numeric.render();
  assert.equal(numeric.nodes().some(node => node.props?.className === "input-recommendations"), true);
});

test("place capsules preserve enum values, scope defaults, manual overrides and hidden fields", () => {
  let values = { kind: "restaurant", scope: "branch", serviceType: "food", branch: "分店", city: "成都", location: "商圈", address: "地址", category: "面馆" };
  const h = harness("src/app/food/places/place-location-fields.tsx", "PlaceSuggestionFields", { values, onChange: patch => { values = { ...values, ...patch }; h.setProps({ values }); } });
  const pick = (group, label) => { const node = h.nodes().find(node => node.props?.role === "group" && node.props["aria-label"] === group); const button = h.nodes(node).find(node => node.type === "button" && node.props.children === label); assert.ok(button); button.props.onClick(); h.render(); };
  h.render(); assert.equal(h.nodes().filter(node => node.props?.role === "group").length, 3);
  assert.equal(h.nodes().some(node => node.props?.suggestionLabel === "区域"), false);
  pick("来源类型", "饮品"); assert.equal(values.kind, "drink"); assert.equal(values.scope, "brand");
  assert.equal(h.nodes().some(node => node.type === "input"), false);
  pick("地点范围", "具体门店"); assert.equal(values.scope, "branch");
  assert.equal(h.nodes().some(node => node.type === "input" && node.props.value === "分店"), true);
  pick("来源类型", "零售"); assert.equal(values.scope, "branch", "manual scope survives a kind change");
  pick("饮食能力", "喝"); assert.equal(values.serviceType, "drink");
  pick("地点范围", "虚拟地点"); assert.equal(values.scope, "virtual");
  assert.equal(h.nodes().some(node => node.type === "input"), false);
  assert.equal(values.city, "成都", "hidden fields are preserved rather than deleted");
});

test("without the Popover API the same options remain inline and dismiss on outside taps", () => {
  const effects = [], listeners = {}, field = { contains: node => node === "trigger" };
  const popup = { dataset: {}, contains: node => node === "option", removeAttribute(name) { assert.equal(name, "popover"); } };
  const reasons = [];
  const h = harness("src/components/select-dropdown.tsx", "SelectDropdown", { anchor: { current: field }, onClose: reason => reasons.push(reason) }, {
    layoutEffect: effect => effects.push(effect),
    document: { addEventListener: (type, listener) => {listeners[type] = listener;}, removeEventListener: type => delete listeners[type] },
  });
  h.render().props.ref(popup);
  effects[0]();
  const cleanup = effects[1]();
  assert.equal(popup.dataset.inlineFallback, "true");
  listeners.pointerdown({target: "option"});
  listeners.pointerdown({target: "trigger"});
  assert.deepEqual(reasons, []);
  listeners.pointerdown({target: "outside"});
  assert.deepEqual(reasons, ["outside"]);
  cleanup();
  assert.equal(listeners.pointerdown, undefined);
});
