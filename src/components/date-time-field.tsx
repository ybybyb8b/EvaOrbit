"use client";

import { useLocale } from "@/components/locale-controller";
import { useId, useRef, useState, type Ref } from "react";
import { flushSync } from "react-dom";
import { DatePicker } from "./date-picker";

export type DateTimeDraft = { date: string; time: string };

export function currentLocalDate() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

export function dateTimeDraft(value?: string | null, hasExplicitTime = true): DateTimeDraft {
  if (!value) return { date: "", time: "" };
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return { date: "", time: "" };
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString();
  return { date: local.slice(0, 10), time: hasExplicitTime ? local.slice(11, 16) : "" };
}

export function dateTimePayload(value: DateTimeDraft) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value.date)) throw new Error("Date is required");
  const hasExplicitTime = /^([01]\d|2[0-3]):[0-5]\d$/.test(value.time);
  const local = new Date(`${value.date}T${hasExplicitTime ? value.time : "12:00"}:00`);
  if (Number.isNaN(local.getTime())) throw new Error("Date is invalid");
  return { value: local.toISOString(), hasExplicitTime };
}

export function compactDateTimeValue(value?: string | null, hasExplicitTime = true) {
  const draft = dateTimeDraft(value, hasExplicitTime);
  return draft.date && draft.time ? `${draft.date}T${draft.time}` : draft.date;
}

export function compactDateTimePayload(value: string) {
  return dateTimePayload({ date: value.slice(0, 10), time: value.length > 10 ? value.slice(11, 16) : "" });
}

const timePattern = "([01][0-9]|2[0-3]):[0-5][0-9]";

export function currentLocalTime(now = new Date()) {
  return [now.getHours(), now.getMinutes()].map(value => String(value).padStart(2, "0")).join(":");
}

const timeCharacters = (raw: string) => raw.normalize("NFKC").replace(/[^0-9:]/g, "").slice(0, 5);

export function formatTimeEntry(raw: string) {
  const value = timeCharacters(raw);
  if (/^\d{4}$/.test(value)) return value.slice(0, 2) + ":" + value.slice(2);
  if (/^\d:\d{2}$/.test(value)) return "0" + value;
  return value;
}

/** Keep browser edits intact when removing digits or the separator. */
export function readTimeEdit(input: HTMLInputElement, previous: string, event: Event) {
  const raw = input.value;
  const type = (event as InputEvent).inputType;
  if (type?.startsWith("delete") || (!type && raw.length < previous.length)) return raw;

  const next = formatTimeEntry(raw);
  if (next !== raw) {
    // React would otherwise replace the text after onChange and move the caret to the end.
    const start = input.selectionStart ?? raw.length;
    const end = input.selectionEnd ?? start;
    const direction = input.selectionDirection ?? "none";
    const normalized = timeCharacters(raw);
    const offset = (position: number) => {
      const n = timeCharacters(raw.slice(0, position)).length;
      if (next.length === normalized.length) return n;
      return n + Number(normalized.includes(":") ? n > 0 : n > 2);
    };
    input.value = next;
    input.setSelectionRange(offset(start), offset(end), direction);
  }
  return next;
}

/** Keep partial edits visible, but let the form reject an invalid hour or minute. */
export function TimeInput({value,onValueChange,labelledBy, inputRef,onEscape}:{
  value:string; onValueChange:(value:string)=>void; labelledBy:string; inputRef?:Ref<HTMLInputElement>; onEscape?:()=>void;
}) {
  const { english } = useLocale();
  const [partial,setPartial] = useState<string|null>(null);
  return <input type="text" inputMode="numeric" autoComplete="off" spellCheck={false} maxLength={5}
    placeholder="HH:MM" className="eva-time-entry" pattern={timePattern}
    title={english ? "Use 24-hour time" : "请输入 24 小时时间"}
    aria-labelledby={labelledBy} ref={inputRef} value={partial ?? value}
    onChange={event => {
      const next = readTimeEdit(event.currentTarget, partial ?? value, event.nativeEvent);
      if (!next || new RegExp(`^${timePattern}$`).test(next)) {
        setPartial(null);
        onValueChange(next);
      } else {
        setPartial(next);
      }
    }}
    onKeyDown={event => {
      if (event.key !== "Escape" || event.nativeEvent.isComposing) return;
      event.preventDefault();
      event.stopPropagation();
      if (partial !== null) setPartial(null);
      else if (!value) onEscape?.();
    }} />;
}

export function DateTimeField({ label, timeLabel, value, onChange, optionalDate = false, now = currentLocalTime }: {
  label: string;
  timeLabel?: string;
  value: DateTimeDraft;
  onChange: (value: DateTimeDraft) => void;
  optionalDate?: boolean;
  now?: () => string;
}) {
  const { english } = useLocale();
  const [addingTime, setAddingTime] = useState(false);
  const timeCaptionId = useId();
  const timeInput = useRef<HTMLInputElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const showTimeInput = Boolean(value.date && (value.time || addingTime));
  const resolvedTimeLabel = timeLabel ?? (english ? "Time" : "时间");

  function addTime(openEditor: boolean) {
    flushSync(() => {
      setAddingTime(true);
      onChange({ ...value, time: now() });
    });
    if (openEditor) timeInput.current?.focus({ preventScroll: true });
  }

  function clearTime() {
    flushSync(() => {
      setAddingTime(false);
      if (value.time) onChange({ ...value, time: "" });
    });
    addButton.current?.focus({ preventScroll: true });
  }

  return <div className="date-time-field date-time-inline date-time-optional">
    <div className="field date-time-calendar">
      <span>{label}</span>
      <DatePicker label={label} value={value.date} required={!optionalDate} shortcuts onValueChange={date => {
        if (!date) setAddingTime(false);
        onChange({ date, time: date ? value.time : "" });
      }} />
    </div>
    <div className="field date-time-clock">
      <span id={timeCaptionId}>{resolvedTimeLabel}</span>
      {showTimeInput ? <div className="date-time-clock-row">
        <TimeInput value={value.time} inputRef={timeInput} labelledBy={timeCaptionId}
          onEscape={clearTime} onValueChange={time => { setAddingTime(true); onChange({ ...value, time }); }} />
        <button type="button" className="date-time-clear" data-form-change onClick={clearTime}
          aria-label={english ? `Remove ${resolvedTimeLabel.toLowerCase()}` : `移除${resolvedTimeLabel}`}>×</button>
      </div> : <button type="button" ref={addButton} className="date-time-add" data-form-change disabled={!value.date}
        aria-describedby={timeCaptionId} onClick={event => addTime(event.detail === 0)}>{english ? "Add time" : "添加时间"}</button>}
    </div>
  </div>;
}
