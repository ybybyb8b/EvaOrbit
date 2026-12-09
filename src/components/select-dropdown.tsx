"use client";

import { useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";
import { selectDropdownLayout } from "@/lib/select-dropdown-layout";

/** Native popovers escape sheet clipping while remaining inside its focus/dirty scope. */
export function SelectDropdown({ anchor, onClose, children, id, label, className = "", minWidth, keepClearOfAnchor = false }: {
  anchor: RefObject<HTMLElement | null>; onClose: () => void; children: ReactNode; id: string; label: string; className?: string; minWidth?: number; keepClearOfAnchor?: boolean;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useLayoutEffect(() => { close.current = onClose; });
  useLayoutEffect(() => {
    const element = panel.current;
    const field = anchor.current;
    if (!element || !field) return;
    const sheetBody = field.closest(".form-sheet-body");
    function position() {
      if (!element || !field) return;
      const rect = field.getBoundingClientRect();
      const viewport = window.visualViewport;
      const left = viewport?.offsetLeft ?? 0;
      const viewportTop = viewport?.offsetTop ?? 0;
      const bodyBounds = sheetBody?.getBoundingClientRect();
      const top = Math.max(viewportTop, bodyBounds?.top ?? viewportTop);
      const bottom = Math.min(viewportTop + (viewport?.height ?? window.innerHeight), bodyBounds?.bottom ?? Infinity);
      const width = viewport?.width ?? window.innerWidth;
      const desiredWidth = Math.max(rect.width, minWidth ?? 0);
      const anchorBounds = { left: rect.right - desiredWidth, top: rect.top, bottom: rect.bottom, width: desiredWidth };
      const bounds = { left, top, width, height: Math.max(0, bottom - top) };
      const layout = selectDropdownLayout(anchorBounds, bounds, element.scrollHeight, keepClearOfAnchor);
      element.style.visibility = rect.bottom <= top || rect.top >= bottom || layout.maxHeight < 44 ? "hidden" : "visible";
      element.style.width = `${layout.width}px`;
      element.style.left = `${layout.left}px`;
      element.style.maxHeight = `${layout.maxHeight}px`;
      // The actual border-box height can change after sizing, especially when options wrap.
      const positionTop = keepClearOfAnchor
        ? selectDropdownLayout(anchorBounds, bounds, element.getBoundingClientRect().height, true).top
        : layout.top;
      element.style.top = `${positionTop}px`;
    }
    element.showPopover();
    position();
    let frame = 0;
    // Sheet layout can settle after the keyboard's visualViewport event.
    const schedulePosition = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(position);
    };
    const resize = new ResizeObserver(schedulePosition);
    resize.observe(field);
    resize.observe(element);
    if (sheetBody) resize.observe(sheetBody);
    const outside = (event: PointerEvent) => {
      if (!element.contains(event.target as Node) && !field.contains(event.target as Node)) close.current();
    };
    document.addEventListener("pointerdown", outside);
    window.addEventListener("scroll", schedulePosition, true);
    window.addEventListener("resize", schedulePosition);
    window.visualViewport?.addEventListener("resize", schedulePosition);
    window.visualViewport?.addEventListener("scroll", schedulePosition);
    return () => {
      element.hidePopover();
      window.cancelAnimationFrame(frame);
      resize.disconnect();
      document.removeEventListener("pointerdown", outside);
      window.removeEventListener("scroll", schedulePosition, true);
      window.removeEventListener("resize", schedulePosition);
      window.visualViewport?.removeEventListener("resize", schedulePosition);
      window.visualViewport?.removeEventListener("scroll", schedulePosition);
    };
  }, [anchor, minWidth, keepClearOfAnchor]);
  return <div ref={panel} popover="manual" id={id} className={`eo-select-dropdown ${className}`} aria-label={label} onKeyDown={event => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); onClose(); anchor.current?.querySelector<HTMLElement>("input,summary")?.focus({ preventScroll: true }); }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const options = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>("button:not([disabled])"));
      const index = options.indexOf(document.activeElement as HTMLButtonElement);
      const next = index < 0 ? (event.key === "ArrowDown" ? 0 : options.length - 1) : (index + (event.key === "ArrowDown" ? 1 : -1) + options.length) % options.length;
      options[next]?.focus({ preventScroll: true });
      options[next]?.scrollIntoView({ block: "nearest" });
    }
  }}>{children}</div>;
}
