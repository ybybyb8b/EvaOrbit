"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type InputHTMLAttributes, type Ref } from "react";
import { DatePicker } from "./date-picker";
import { currentLocalTime, readTimeEdit } from "./date-time-field";
import { useLocale } from "./locale-controller";
import "./date-time-input.css";

type DateTimeInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & {
  type: "date" | "time" | "datetime-local";
  ref?: Ref<HTMLInputElement>;
  /** Commit only on explicit acceptance, for controls that cause immediate writes. */
  apply?: boolean;
  defaultMode?: "calendar" | "entry";
  shortcuts?: boolean;
};

const fullTime = /^([01]\d|2[0-3]):[0-5]\d$/;
const split = (value: string) => ({date: value.slice(0,10), time: value.slice(11)});
const timeCaption = (english: boolean) => english ? "Time" : "时间";

/** The existing themed controls, with a hidden input for form values, validity and refs. */
export function DateTimeInput({
  type, ref, apply = false, defaultMode, shortcuts, onChange, onInput, defaultValue,
  value: controlledValue, className, "aria-label": ariaLabel, "aria-labelledby": labelledBy,
  onInvalid, disabled, required, min, max, readOnly, autoFocus, ...native
}: DateTimeInputProps) {
  const {english} = useLocale();
  const t = (en: string, zh: string) => english ? en : zh;
  const id = useId();
  const sink = useRef<HTMLInputElement>(null);
  const root = useRef<HTMLSpanElement>(null);
  const pendingFocus = useRef<"entry" | "add" | null>(null);
  const [uncontrolled, setUncontrolled] = useState(String(defaultValue ?? ""));
  const controlled = controlledValue !== undefined && controlledValue !== null;
  const value = controlled ? String(controlledValue) : uncontrolled;
  const [label, setLabel] = useState(ariaLabel ?? (type === "time" ? "时间" : "日期"));
  const [draft, setDraft] = useState<{base: string; date: string; time: string} | null>(null);
  const [partial, setPartial] = useState<{base: string; text: string} | null>(null);
  const [error, setError] = useState("");
  const combined = type === "datetime-local";
  const pending = draft?.base === value ? draft : null;
  const parts = combined ? pending ?? split(value) : {date: type === "date" ? value : "", time: type === "time" ? value : ""};
  const timeText = partial?.base === value ? partial.text : parts.time;
  const [editingTime, setEditingTime] = useState(false);
  const when = parts.date && parts.time ? parts.date + "T" + parts.time : "";
  const incomplete = !apply && combined && Boolean(parts.date || parts.time) && !when;
  const blocked = Boolean(partial?.base === value) || incomplete;
  const editingDisabled = disabled || readOnly;
  const focusVisible = () => root.current?.querySelector<HTMLElement>(
    type === "time" ? "[data-time-entry], [data-time-add]" : "[data-date-trigger]",
  )?.focus({preventScroll:true});
  useLayoutEffect(() => {
    const input = sink.current;
    if (!input) return;
    const source = input.labels?.[0] ?? root.current?.closest("label,.field");
    setLabel(ariaLabel ?? (labelledBy?.split(/\s+/).map(key=>document.getElementById(key)?.textContent?.trim()).filter(Boolean).join(" ") ||
      source?.querySelector(":scope > span:not(.eva-date-time-input), :scope > strong")?.textContent?.trim() ||
      Array.from(source?.childNodes ?? []).filter(node=>node.nodeType===3).map(node=>node.textContent?.trim()).filter(Boolean).join(" ") ||
      (type === "time" ? timeCaption(english) : english ? "Date" : "日期")));
  }, [ariaLabel, labelledBy, type, english]);
  useEffect(() => {
    if (autoFocus && !editingDisabled) focusVisible();
    // Like the original input, autofocus applies at mount, not when its value changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const form = sink.current?.form;
    if (!form) return;
    function reset() {
      if (!controlled) setUncontrolled(String(defaultValue ?? ""));
      setDraft(null); setPartial(null); setEditingTime(false); setError("");
    }
    form.addEventListener("reset", reset);
    return () => form.removeEventListener("reset", reset);
  }, [controlled, defaultValue, native.form]);
  function commit(next: string) {
    const field = sink.current;
    setError("");
    if (!field || next === value) return;
    // A blocked sink already tracks "". Restore the committed value before
    // clearing so React can observe the final deletion in controlled forms.
    if (blocked && !next && value) field.value = value;
    // Set through the native setter so React's change tracking sees a real input event.
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(field, next);
    field.dispatchEvent(new Event("input", {bubbles:true}));
    if (!controlled) setUncontrolled(next);
  }
  function update(date: string, time: string) {
    setError("");
    if (!combined) { commit(type === "date" ? date : time); return; }
    setDraft({base:value,date,time});
    if (!apply) {
      if (date && time) commit(date+"T"+time);
      else if (value) {
        // Keep the half-entry locally; don't invent a midnight or persist it as complete.
        setDraft({base:"",date,time});
        commit("");
      }
    }
  }
  function setTime(next: string) {
    setError("");
    if (!next || fullTime.test(next)) {
      setPartial(null);
      update(parts.date,next);
    } else setPartial({base:value,text:next});
  }
  function clearTime() {
    pendingFocus.current = "add";
    setPartial(null); setEditingTime(false);
    update(parts.date,"");
  }
  function beginTime(keyboard: boolean) {
    if (keyboard) pendingFocus.current = "entry";
    setPartial(null); setEditingTime(true);
    update(parts.date,currentLocalTime());
  }
  function accept() {
    if (!when || blocked) return;
    commit(when);
    setDraft(null);
  }
  const showClock = Boolean(timeText || editingTime || partial?.base === value);
  useLayoutEffect(()=>{
    const focus = pendingFocus.current;
    if (!focus) return;
    pendingFocus.current = null;
    root.current?.querySelector<HTMLElement>(focus === "entry" ? "[data-time-entry]" : "[data-time-add]")?.focus({preventScroll:true});
  }, [showClock]);
  const nativeError = (field: HTMLInputElement) => field.validity.customError ? field.validationMessage :
    field.validity.stepMismatch ? t("Choose a time in the allowed interval.", "请选择符合间隔要求的时间。") :
    (field.validity.rangeOverflow || field.validity.rangeUnderflow) ? t("Choose a date or time in range.", "请选择范围内的日期或时间。") :
    blocked && !incomplete ? t("Enter a valid 24-hour time.", "请输入有效的 24 小时时间。") :
    combined ? t("Choose a date and time.", "请选择日期和时间。") :
    type === "date" ? t("Choose a date.", "请选择日期。") : t("Enter a time.", "请输入时间。");

  return <span ref={root} data-date-time-input={type} className={`eva-date-time-input${className ? " "+className : ""}`} data-date-time-invalid={error ? true : undefined}>
    <input {...native} ref={node=>{
      sink.current = node;
      if (typeof ref === "function") return ref(node);
      if (ref) ref.current = node;
    }} type={type} value={blocked ? "" : value} name={native.name} min={min} max={max}
      required={required || blocked} disabled={disabled} readOnly={readOnly} hidden aria-hidden="true" tabIndex={-1}
      className="eva-date-time-sink" data-date-time-sink
      onInput={onInput} onChange={onChange}
      onInvalid={event=>{
        onInvalid?.(event); event.preventDefault(); setError(nativeError(event.currentTarget));
        if (type === "time" || combined && parts.date) {
          root.current?.querySelector<HTMLElement>("[data-time-entry], [data-time-add]")?.focus();
        } else {
          focusVisible();
          const trigger = root.current?.querySelector<HTMLButtonElement>("[data-date-trigger]");
          if (trigger?.getAttribute("aria-expanded") === "false") trigger.click();
        }
      }} />
    {type !== "time" && <DatePicker value={parts.date} label={label}
      min={typeof min === "string" ? min.slice(0,10) : undefined} max={typeof max === "string" ? max.slice(0,10) : undefined}
      required={required && !combined} disabled={editingDisabled} defaultMode={defaultMode} shortcuts={shortcuts}
      externalValidation describedBy={error ? id : native["aria-describedby"]} invalid={Boolean(error)} onValueChange={date=>{ if (!date) {setPartial(null);setEditingTime(false);} update(date,date ? parts.time : ""); }} />}
    {type !== "date" && (showClock ? <span className="date-time-clock-row">
      <input type="text" data-time-entry inputMode="numeric" autoComplete="off" spellCheck={false} maxLength={5}
        className="eva-time-entry" value={timeText} placeholder="HH:MM" disabled={editingDisabled}
        aria-label={combined ? timeCaption(english) : label} aria-invalid={Boolean(error) || undefined}
        aria-describedby={error ? id : native["aria-describedby"]}
        onFocus={()=>setEditingTime(true)} onChange={event=>setTime(readTimeEdit(event.currentTarget, timeText, event.nativeEvent))}
        onBlur={()=>{if (partial?.base === value) setError(t("Enter a valid 24-hour time.", "请输入有效的 24 小时时间。"));}}
        onKeyDown={event=>{
          if(event.key==="Escape"&&partial?.base === value){event.preventDefault();event.stopPropagation();setPartial(null);setError("");}
          if(event.key==="Enter"&&apply){event.preventDefault();accept();}
        }}/>
      {!required && <button type="button" className="date-time-clear" data-form-change disabled={editingDisabled}
        onClick={clearTime} aria-label={t("Remove time","清除时间")}>×</button>}
    </span> : <button type="button" className="date-time-add" data-time-add data-form-change
      disabled={editingDisabled || combined && !parts.date} aria-describedby={error ? id : native["aria-describedby"]}
      aria-label={`${t("Add time","添加时间")} · ${combined ? timeCaption(english) : label}`} onClick={event=>beginTime(event.detail===0)}>{t("Add time","添加时间")}</button>)}
    {apply && <button type="button" className="button compact primary eva-date-time-apply" data-form-change
      disabled={editingDisabled || !when || blocked} onClick={accept}>{t("Apply","确定")}</button>}
    {error && <span id={id} className="eva-date-time-error" role="alert">{error}</span>}
  </span>;
}
