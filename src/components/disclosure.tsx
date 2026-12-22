"use client";

import { useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "./icons";

/** Keep title/description/trailing non-interactive; leading is a separate control. */
export function Disclosure({ title, description, leading, trailing, action, children, className = "", defaultOpen = false, open, onOpenChange, id: providedId }: {
  title: ReactNode;
  description?: ReactNode;
  leading?: ReactNode;
  trailing?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  defaultOpen?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  id?: string;
}) {
  const [internalOpen, setInternalOpen] = useState(defaultOpen);
  const expanded = open ?? internalOpen;
  function setExpanded(next: boolean) {
    if (open === undefined) setInternalOpen(next);
    onOpenChange?.(next);
  }
  const id = useId();
  const content = useRef<HTMLDivElement>(null);
  const initialized = useRef(false);
  useLayoutEffect(() => {
    const element = content.current;
    if (!element) return;
    const initial = !initialized.current;
    initialized.current = true;
    delete element.dataset.settledOpen;
    if (!expanded) return;
    const finish = () => { element.dataset.settledOpen = "true"; };
    if (initial || window.matchMedia("(prefers-reduced-motion: reduce)").matches) { finish(); return; }
    const end = (event: TransitionEvent) => {
      if (event.target === element && event.propertyName === "grid-template-rows") finish();
    };
    element.addEventListener("transitionend", end);
    const fallback = window.setTimeout(finish, 260);
    return () => { element.removeEventListener("transitionend", end); window.clearTimeout(fallback); };
  }, [expanded]);
  return <section id={providedId} className={`eo-disclosure ${className}`} data-expanded={expanded} onInvalidCapture={event => {
    if (expanded) return;
    event.preventDefault();
    const field = event.target;
    setExpanded(true);
    requestAnimationFrame(() => {
      if ((field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement || field instanceof HTMLSelectElement) && field.isConnected) {
        field.focus(); field.reportValidity();
      }
    });
  }}>
    <div className="eo-disclosure-header">
      {leading && <div className="eo-disclosure-leading">{leading}</div>}
      <button type="button" id={`${id}-trigger`} className="eo-disclosure-trigger" aria-expanded={expanded} aria-controls={`${id}-content`} onClick={() => setExpanded(!expanded)}>
        <span className="eo-disclosure-copy"><span className="eo-disclosure-title">{title}</span>{description && <span className="eo-disclosure-description">{description}</span>}</span>
        {trailing !== undefined && trailing !== null && <span className="eo-disclosure-trailing">{trailing}</span>}
        <Icon name="chevronDown" />
      </button>
      {action}
    </div>
    <div ref={content} id={`${id}-content`} className="eo-disclosure-content" aria-labelledby={`${id}-trigger`} aria-hidden={!expanded} inert={!expanded}>
      <div className="eo-disclosure-clip"><div className="eo-disclosure-body">{children}</div></div>
    </div>
  </section>;
}
