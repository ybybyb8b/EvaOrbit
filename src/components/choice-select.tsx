"use client";

import { Children, isValidElement, useEffect, useLayoutEffect, useRef, useState, type OptionHTMLAttributes, type ReactElement, type ReactNode, type SelectHTMLAttributes } from "react";
import { SearchableSelect } from "./searchable-select";
import { useLocale } from "./locale-controller";
import "./choice-select.css";

function optionText(children: ReactNode): string {
  return Children.toArray(children).map(child =>
    typeof child === "string" || typeof child === "number" ? String(child) :
    isValidElement<{ children?: ReactNode }>(child) ? optionText(child.props.children) : ""
  ).join("");
}

type ChoiceSelectProps = SelectHTMLAttributes<HTMLSelectElement> & {
  presentation?: "auto" | "capsules" | "dropdown";
  searchable?: boolean;
  "data-selected"?: boolean;
  "data-active"?: boolean;
};

/** Shared visible choice UI; a hidden control preserves browser form submission and validation. */
export function ChoiceSelect({ presentation = "auto", searchable, ...props }: ChoiceSelectProps) {
  const select = useRef<HTMLSelectElement>(null);
  const root = useRef<HTMLSpanElement>(null);
  const { english } = useLocale();
  const { children, "aria-label": ariaLabel, "aria-labelledby": labelledBy } = props;
  const options = Children.toArray(children)
    .filter((child): child is ReactElement<OptionHTMLAttributes<HTMLOptionElement>> => isValidElement(child) && child.type === "option")
    .map(({ props: option }) => {
      const label = optionText(option.children);
      return { label, value: String(option.value ?? label), disabled: option.disabled };
    });
  const initial = props.defaultValue ?? options.find(option => !option.disabled)?.value ?? "";
  const [uncontrolledValue, setUncontrolledValue] = useState(String(initial));
  const controlled = props.value !== undefined;
  const value = controlled ? String(props.value) : uncontrolledValue;
  const [label, setLabel] = useState(ariaLabel ?? (english ? "Choose an option" : "选择选项"));
  const focusChoice = () => root.current?.querySelector<HTMLElement>("summary, button:not(:disabled)")?.focus({ preventScroll: true });
  useLayoutEffect(() => {
    const field = select.current;
    if (!field) return;
    const resolved = ariaLabel ?? (
      labelledBy?.split(/\s+/).map(id => document.getElementById(id)?.textContent?.trim()).filter(Boolean).join(" ") ||
      (field.labels?.[0]??field.closest("label,.field"))?.querySelector(":scope > span:not(.choice-select)")?.textContent?.trim() ||
      (english ? "Choose an option" : "选择选项")
    );
    setLabel(resolved);
    if (!controlled) setUncontrolledValue(field.value);
  }, [controlled, english, children, ariaLabel, labelledBy]);
  useEffect(() => {
    if (props.autoFocus && !props.disabled) focusChoice();
  }, [props.autoFocus, props.disabled]);
  useEffect(() => {
    const field = select.current;
    if (!field?.form || controlled) return;
    const form = field.form;
    let frame = 0;
    const reset = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setUncontrolledValue(field.value));
    };
    form.addEventListener("reset", reset);
    return () => { cancelAnimationFrame(frame); form.removeEventListener("reset", reset); };
  }, [controlled]);
  return <span ref={root} data-selected={props["data-selected"]} data-active={props["data-active"]} className={`choice-select choice-select-control${props.className ? ` ${props.className}` : ""}`}>
    <SearchableSelect label={label} options={options} value={value} disabled={props.disabled}
      presentation={presentation} searchable={searchable ?? options.length > 20} verbatimLabels
      onValueChange={next => {
        const field = select.current;
        if (!field || next === field.value) return;
        field.value = next;
        field.dispatchEvent(new Event("change", { bubbles: true }));
      }} />
    <select {...props} ref={select} hidden autoFocus={false} className="choice-select-native" tabIndex={-1} aria-hidden="true"
      onChange={event => {
        if (!controlled) setUncontrolledValue(event.currentTarget.value);
        props.onChange?.(event);
      }}
      onInvalid={event => {
        props.onInvalid?.(event);
        event.preventDefault();
        const trigger = root.current?.querySelector<HTMLElement>("summary");
        focusChoice();
        if (trigger && !trigger.closest("details")?.open) trigger.click();
      }} />
  </span>;
}
