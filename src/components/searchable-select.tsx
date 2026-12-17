"use client";
import { ErrorNotice } from "@/components/error-notice";
import { PageLoading } from "@/components/page-loading";

import { useId, useRef, useState,type CSSProperties } from "react";
import { useLocale } from "./locale-controller";
import { SelectDropdown } from "./select-dropdown";
import { translateUiCopy } from "@/lib/ui-copy";
import { Icon } from "./icons";
import { usesCapsules } from "@/lib/choice-presentation";

export type SearchOption = { value: string; label: string; detail?: string; keywords?: string; disabled?: boolean; color?:string };

export function matchesSearchOption(option: SearchOption, query: string) {
  return `${option.label} ${option.detail ?? ""} ${option.keywords ?? ""}`.toLocaleLowerCase().includes(query);
}

export function SearchableSelect({ value, options, onValueChange, label, required = false, disabled = false, onSearch, loading = false, error, onRetry, searchable = true, clearable = false, presentation = "auto", verbatimLabels = false, showIndicator = true, placeholder }: {
  placeholder?: string;
  value: string; options: readonly SearchOption[]; onValueChange: (value: string) => void; label: string; required?: boolean; disabled?: boolean;
  onSearch?: (query: string) => void; loading?: boolean; error?: string; onRetry?: () => void;
  searchable?: boolean; clearable?: boolean; verbatimLabels?: boolean; showIndicator?: boolean; presentation?: "auto" | "capsules" | "dropdown";
}) {
  const { english } = useLocale();
  const t=(value:string)=>translateUiCopy(value,english?"en":"zh-CN");
  const id = useId();
  const details = useRef<HTMLDetailsElement>(null);
  const anchor = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const selected = options.find(option => option.value === value);
  const labelFor = (option: SearchOption) => verbatimLabels || (searchable && option.value) ? option.label : t(option.label);
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const matches = options.filter(option => matchesSearchOption(option, normalizedQuery));
  const canClear = clearable || options.some(option => option.value === "");
  const capsuleOptions = options.filter(option => option.value !== "");
  if (presentation !== "dropdown" && (presentation === "capsules" || usesCapsules(capsuleOptions.length, searchable)) && !onSearch && !loading && !error) return <span className="choice-select">
    <span className="choice-capsules" role="group" aria-label={label}>{capsuleOptions.map(option => <button key={option.value} data-option-color={Boolean(option.color)||undefined} style={option.color?{"--option-color":option.color} as CSSProperties:undefined} type="button" data-form-change aria-label={[labelFor(option),option.detail].filter(Boolean).join(" · ")} aria-pressed={option.value === value} disabled={disabled || option.disabled} onClick={() => onValueChange(canClear && option.value === value ? "" : option.value)}>{labelFor(option)}{option.detail && <small>{option.detail}</small>}</button>)}</span>
    {required && <input className="choice-select-native" tabIndex={-1} aria-label={label} value={value} required disabled={disabled} onChange={() => undefined} onInvalid={event => { event.preventDefault(); event.currentTarget.parentElement?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus(); }} />}
  </span>;
  function close(reason?: "outside" | "escape") { setOpen(false); if (details.current) details.current.open = false; if (reason !== "outside") details.current?.querySelector("summary")?.focus({ preventScroll: true }); }
  const results = <span className="eo-select-results" role="group" aria-label={label} aria-busy={loading}>
    {loading && <small className="eo-select-empty"><PageLoading title={label} englishTitle={label} compact /></small>}
    {error && <ErrorNotice inline as="span">{error} {onRetry && <button type="button" onClick={onRetry}>{english ? "Retry" : "重试"}</button>}</ErrorNotice>}
    {matches.map(option => <button key={option.value} data-form-change className={`eo-select-option${searchable && option.value ? " user-content" : ""}`} type="button" aria-label={[labelFor(option),option.detail].filter(Boolean).join(" · ")} aria-pressed={option.value === value} disabled={option.disabled} onClick={() => { onValueChange(option.value); setQuery(""); onSearch?.(""); close(); }}><><span data-option-color={Boolean(option.color)||undefined} style={option.color?{"--option-color":option.color} as CSSProperties:undefined}>{labelFor(option)}{option.detail && <small>{option.detail}</small>}</span><span className="eo-select-check" aria-hidden="true">{option.value === value ? <Icon name="check"/> : null}</span></></button>)}
    {!loading && !error && !matches.length && <small className="eo-select-empty">{english ? "No matches" : "没有匹配项"}</small>}
  </span>;
  return <span className="searchable-select" ref={anchor}>
    <details ref={details} onToggle={event => setOpen(event.currentTarget.open)} onKeyDown={event => { if (event.key === "Escape" && details.current?.open) { event.preventDefault(); event.stopPropagation(); close(); } }}>
      <summary aria-label={label} aria-controls={open ? id : undefined} aria-expanded={open} aria-disabled={disabled} onClick={event => { if (disabled) event.preventDefault(); }}><span data-option-color={Boolean(selected?.color)||undefined} style={selected?.color?{"--option-color":selected.color} as CSSProperties:undefined} className={searchable && value ? "user-content" : undefined}>{(selected?.label && labelFor(selected)) || (value ? `#${value}` : placeholder ?? (english ? "Not selected" : "未选择"))}</span>{showIndicator && <Icon name="chevronDown"/>}</summary>
      {!disabled && open && <SelectDropdown anchor={anchor} onClose={close} id={id} label={label} minWidth={150}>{searchable && <div className="eo-select-search-area"><input className="eo-select-search" type="search" aria-label={`${english ? "Search" : "搜索"} ${label}`} placeholder={english ? "Search…" : "搜索…"} value={query} onChange={event => { setQuery(event.target.value); onSearch?.(event.target.value); }} onKeyDown={event => { if (event.key === "Enter") event.preventDefault(); }} /></div>}{results}</SelectDropdown>}
    </details>
    {required && <input className="searchable-select-validation" tabIndex={-1} aria-label={label} value={value} required disabled={disabled} onChange={() => undefined} onInvalid={() => { if (details.current) details.current.open = true; setOpen(true); requestAnimationFrame(() => (details.current?.querySelector<HTMLInputElement>('input[type="search"]') ?? details.current?.querySelector('summary'))?.focus()); }} />}
  </span>;
}
