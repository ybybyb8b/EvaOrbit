"use client";

import { useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";
import { selectDropdownLayout, selectPanelLayout } from "@/lib/select-dropdown-layout";

/** Top layer when supported; inline in older WebKit so focus and dirty scope remain intact. */
export function SelectDropdown({ anchor, onClose, children, id, label, className = "", minWidth, keepClearOfAnchor = true, largePanel = false, closing = false }: {
  anchor: RefObject<HTMLElement | null>; onClose: (reason?: "outside" | "escape") => void; children: ReactNode; id: string; label: string; className?: string; minWidth?: number; keepClearOfAnchor?: boolean; largePanel?: boolean; closing?: boolean;
}) {
  const panel = useRef<HTMLDivElement | HTMLDialogElement>(null);
  const Shell = largePanel && typeof HTMLDialogElement !== "undefined" &&
    typeof HTMLElement.prototype.showPopover !== "function" && typeof HTMLDialogElement.prototype.showModal === "function" ? "dialog" : "div";
  const close = useRef(onClose);
  useLayoutEffect(() => { close.current = onClose; });
  useLayoutEffect(() => {
    const element = panel.current;
    const field = anchor.current;
    if (!element || !field) return;
    const outside = (event: PointerEvent) => {
      if (!element.contains(event.target as Node) && !field.contains(event.target as Node)) close.current("outside");
    };
    document.addEventListener("pointerdown", outside);
    const showInline = () => {
      element.removeAttribute("popover");
      element.dataset.inlineFallback = "true";
      return () => document.removeEventListener("pointerdown", outside);
    };
    const dialog = typeof HTMLDialogElement !== "undefined" && element instanceof HTMLDialogElement ? element : null;
    try {
      if (dialog) dialog.showModal();
      else if (typeof element.showPopover === "function" && typeof element.hidePopover === "function") element.showPopover();
      else return showInline();
    } catch { return showInline(); }
    if (element.dataset) delete element.dataset.inlineFallback;
    const sheetBody = field.closest(".form-sheet-body");
    const sheetLayer = sheetBody?.closest(".form-sheet-layer");
    function position() {
      if (!element || !field) return;
      const rect = field.getBoundingClientRect();
      const viewport = window.visualViewport;
      const left = viewport?.offsetLeft ?? 0;
      const viewportTop = viewport?.offsetTop ?? 0;
      const bodyBounds = sheetBody?.getBoundingClientRect();
      // Keyboard resizing must not let the top-layer menu enter the sheet's safe area.
      const safeTop = sheetLayer
        ? sheetLayer.getBoundingClientRect().top + (parseFloat(getComputedStyle(sheetLayer).paddingTop) || 0)
        : viewportTop;
      const fallbackInsets = largePanel ? getComputedStyle(element) : null;
      const top = Math.max(viewportTop + (parseFloat(fallbackInsets?.getPropertyValue("--picker-safe-top") || "0") || 0), safeTop, largePanel ? viewportTop : bodyBounds?.top ?? viewportTop);
      const bottomInset = parseFloat(fallbackInsets?.getPropertyValue("--picker-safe-bottom") || "0") || 0;
      const bottom = Math.min(viewportTop + (viewport?.height ?? window.innerHeight) - bottomInset, largePanel ? Infinity : bodyBounds?.bottom ?? Infinity);
      const width = viewport?.width ?? window.innerWidth;
      const desiredWidth = Math.max(rect.width, minWidth ?? 0);
      const anchorBounds = { left: rect.right - desiredWidth, top: rect.top, bottom: rect.bottom, width: desiredWidth };
      const bounds = { left, top, width, height: Math.max(0, bottom - top) };
      if (largePanel) {
        const initial = selectPanelLayout(rect, bounds, 0, minWidth ?? 342);
        element.style.width = `${initial.width}px`;
        element.style.maxHeight = `${initial.maxHeight}px`;
        const content = element.querySelector<HTMLElement>("[data-date-panel]");
        const height = content?.getBoundingClientRect().height ?? element.scrollHeight;
        const naturalHeight = Math.max(height, element.scrollHeight) + element.offsetHeight - element.clientHeight;
        const layout = selectPanelLayout(rect, bounds, naturalHeight, minWidth ?? 342);
        const actualHeight = element.getBoundingClientRect().height;
        const y = layout.alignment === "center" ? top + (bottom - top - actualHeight) / 2 :
          layout.alignment === "above" ? rect.top - 8 - actualHeight : layout.top;
        element.dataset.placement = layout.alignment;
        element.style.visibility = layout.maxHeight < 44 ? "hidden" : "visible";
        element.style.left = `${layout.left}px`;
        element.style.top = `${y}px`;
        const actual = element.getBoundingClientRect();
        element.style.left = `${layout.left + (layout.left - actual.left)}px`;
        element.style.top = `${y + (y - actual.top)}px`;
        return;
      }
      const layout = selectDropdownLayout(anchorBounds, bounds, element.scrollHeight, true);
      const search = element.querySelector?.<HTMLElement>(".eo-select-search-area");
      const searchHeight = search?.getBoundingClientRect().height ?? 0;
      // An anchored menu must fit its own search field and at least one complete result.
      // When it cannot, keep the same focus/list in a compact, centered panel. A
      // combobox with an external input instead stays anchored so its field is never covered.
      const minimum = searchHeight + 58;
      const compact = Boolean(search && layout.maxHeight < minimum &&
        bottom - top - 24 >= minimum && (element.contains(document.activeElement) || (rect.bottom > top && rect.top < bottom)));
      const maxHeight = compact ? Math.min(320, bottom - top - 24) : layout.maxHeight;
      element.style.visibility = (!compact && (rect.bottom <= top || rect.top >= bottom)) || maxHeight < 44 ? "hidden" : "visible";
      element.style.width = `${layout.width}px`;
      element.style.left = `${layout.left}px`;
      element.style.maxHeight = `${maxHeight}px`;
      const height = element.getBoundingClientRect().height;
      const positionTop = compact ? top + (bottom - top - height) / 2
        : selectDropdownLayout(anchorBounds, bounds, height, true).top;
      element.style.top = `${positionTop}px`;
      // The visual rect is authoritative: the fixed top layer can be offset
      // differently from its anchor when the iOS keyboard pans the page.
      const placed = element.getBoundingClientRect();
      const dx = layout.left - placed.left, dy = positionTop - placed.top;
      if (Math.abs(dx) > 1) element.style.left = `${layout.left + dx}px`;
      if (Math.abs(dy) > 1) element.style.top = `${positionTop + dy}px`;

      const actual = element.getBoundingClientRect();
      if (actual.top < top - 1 || actual.bottom > bottom + 1 ||
        actual.left < left - 1 || actual.right > left + width + 1 ||
        (!compact && keepClearOfAnchor && !(actual.bottom <= rect.top - 5 || actual.top >= rect.bottom + 5))) {
        element.style.visibility = "hidden";
      }
    }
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
    if (largePanel && element.firstElementChild) resize.observe(element.firstElementChild);
    if (sheetBody) resize.observe(sheetBody);
    window.addEventListener("scroll", schedulePosition, true);
    window.addEventListener("resize", schedulePosition);
    window.visualViewport?.addEventListener("resize", schedulePosition);
    window.visualViewport?.addEventListener("scroll", schedulePosition);
    return () => {
      if (dialog?.open) dialog.close();
      else if (!dialog) element.hidePopover();
      window.cancelAnimationFrame(frame);
      resize.disconnect();
      document.removeEventListener("pointerdown", outside);
      window.removeEventListener("scroll", schedulePosition, true);
      window.removeEventListener("resize", schedulePosition);
      window.visualViewport?.removeEventListener("resize", schedulePosition);
      window.visualViewport?.removeEventListener("scroll", schedulePosition);
    };
  }, [anchor, minWidth, keepClearOfAnchor, largePanel]);
  return <Shell ref={(element: HTMLDivElement | HTMLDialogElement | null)=>{panel.current=element;}} popover={Shell === "div" ? "manual" : undefined} id={id}
    className={`eo-select-dropdown ${className}`} data-large-panel={largePanel || undefined}
    data-picker-closing={closing || undefined} inert={closing || undefined} aria-label={label}
    onCancel={event=>{event.preventDefault();onClose("escape");}}
    onPointerDown={event=>{if(Shell!=="dialog"||event.target!==event.currentTarget)return;const box=event.currentTarget.getBoundingClientRect();if(event.clientX<box.left||event.clientX>box.right||event.clientY<box.top||event.clientY>box.bottom)onClose("outside");}}
    onKeyDown={event => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); const field = anchor.current; const trigger = field?.matches("button,input,summary") ? field : field?.querySelector<HTMLElement>("input,summary,button"); onClose("escape"); trigger?.focus({ preventScroll: true }); }
    if (!largePanel && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
      const options = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('button:not([disabled]),[role="option"][tabindex="0"],input[type="checkbox"]:not([disabled])'));
      if (!options.length) return;
      event.preventDefault();
      const index = options.indexOf(document.activeElement as HTMLButtonElement);
      const next = index < 0 ? (event.key === "ArrowDown" ? 0 : options.length - 1) : (index + (event.key === "ArrowDown" ? 1 : -1) + options.length) % options.length;
      options[next]?.focus({ preventScroll: true });
      options[next]?.scrollIntoView({ block: "nearest" });
    }
  }}>{children}</Shell>;
}
