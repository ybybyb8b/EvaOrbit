"use client";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode, type ComponentType } from "react";
import { createPortal } from "react-dom";
import { Menu4 } from "reicon-react";
import { useLocale } from "./locale-controller";
import { useNavigationOrder } from "./navigation-order-provider";
import { reorderVisibleNavigation } from "@/lib/navigation-order";
import type { NavigationLinkProps } from "./app-navigation";
import styles from "./navigation-order.module.css";

type DragPreview = { id:string; left:number; top:number; width:number; height:number; font:string; color:string; padding:string; gap:string; iconSize:number };
type Entry = { href: string; label: string; active: boolean; content: ReactNode };
export function SortableNavigation({ entries, LinkComponent: Link, onNavigate, visibleOrder, onSaved }: {
  entries: Entry[]; LinkComponent: ComponentType<NavigationLinkProps>; onNavigate?: () => void; visibleOrder?: string[]; onSaved?: (order: string[]) => void;
}) {
  const { english } = useLocale(), preferences = useNavigationOrder(), instructions = useId();
  const [draft, setDraft] = useState<string[] | null>(null), [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(""), [dragging, setDragging] = useState<DragPreview | null>(null);
  const list = useRef<HTMLElement>(null), timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const press = useRef<{ x: number; y: number } | null>(null), suppressClick = useRef(false);
  const drag = useRef<{ id:string; pointer:number; y:number; grab:number; before:string[]; over:string|null } | null>(null);
  const preview = useRef<HTMLDivElement>(null), frame = useRef<number | null>(null);
  const previous = useRef(new Map<string, number>());
  const measure = () => {
    previous.current = new Map(Array.from(list.current?.querySelectorAll<HTMLElement>("[data-navigation-item]") ?? []).map(node => [node.dataset.navigationItem!, node.getBoundingClientRect().top]));
  };
  const finishDrag = useCallback((cancelled:boolean) => {
    const current = drag.current;
    if (!current) return;
    drag.current = null;
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null;
    if (cancelled) setDraft(current.before);
    setDragging(null);
    if (list.current?.hasPointerCapture(current.pointer)) list.current.releasePointerCapture(current.pointer);
  }, []);
  useEffect(() => {
    const cancel = () => finishDrag(true);
    window.addEventListener("blur", cancel);
    return () => { window.removeEventListener("blur", cancel); if (frame.current !== null) cancelAnimationFrame(frame.current); };
  }, [finishDrag]);
  const currentOrder = visibleOrder ?? preferences.order;
  const ordered = (draft ?? currentOrder).map(id => entries.find(entry => entry.href === id)).filter((entry): entry is Entry => Boolean(entry));
  const orderKey = ordered.map(entry => entry.href).join("|");
  useLayoutEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    for (const node of list.current?.querySelectorAll<HTMLElement>("[data-navigation-item]") ?? []) {
      const old = previous.current.get(node.dataset.navigationItem!);
      node.getAnimations().forEach(animation => animation.cancel());
      const delta = old === undefined ? 0 : old - node.getBoundingClientRect().top;
      if (!reduced && Math.abs(delta) > 1 && node.dataset.navigationItem !== drag.current?.id) {
        node.animate([{ transform:"translateY(" + delta + "px)" }, { transform:"translateY(0)" }], { duration:180, easing:"cubic-bezier(.2,.8,.2,1)" });
      }
    }
    previous.current.clear();
  }, [orderKey]);
  const stopPress = () => { if (timer.current) clearTimeout(timer.current); timer.current = null; press.current = null; };
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const begin = () => {
    if (busy || draft) return;
    if (!preferences.ready) {
      setMessage(english ? "Connect to load your account order, then hold an item again." : "请联网读取账号顺序，再长按项目排序。");
      void preferences.refresh();
      return;
    }
    setDraft([...currentOrder]);
    setMessage(english ? "Drag a handle, or focus it and use ↑ / ↓. Save when finished." : "拖动手柄，或聚焦手柄后按 ↑ / ↓。完成后保存。");
    void preferences.refresh();
  };
  const cancel = () => {
    if (busy) return;
    stopPress(); finishDrag(true); setDraft(null);
    setMessage(english ? "Order changes discarded." : "已取消排序。");
  };
  const move = (id: string, target: string) => {
    measure();
    setDraft(current => {
      if (!current || id === target) return current;
      const visible = current.filter(path => entries.some(entry => entry.href === path));
      const from = visible.indexOf(id), to = visible.indexOf(target);
      if (from < 0 || to < 0) return current;
      visible.splice(from, 1); visible.splice(to, 0, id);
      return reorderVisibleNavigation(current, visible);
    });
  };
  const moveBy = (id: string, step: number) => {
    const index = ordered.findIndex(entry => entry.href === id), target = ordered[index + step];
    if (target) { move(id, target.href); setMessage(english ? `Moved to position ${index + step + 1}.` : `已移至第 ${index + step + 1} 位。`); }
  };
  async function save() {
    if (!draft || busy) return;
    setBusy(true);
    try {
      const confirmed = await preferences.save(draft);
      onSaved?.(confirmed);
      setDraft(null); setMessage(english ? "Order saved to your account." : "顺序已保存到账号。");
    } catch {
      setMessage(english ? "Could not save. Check your connection and try Save again." : "未能保存，请检查网络后再次点保存。");
      void preferences.refresh();
    } finally { setBusy(false); }
  }
  return <div className={styles.editor} data-reordering={draft ? "true" : undefined}>
    <p id={instructions} className={styles.hint}>{english ? "Hold an item to reorder · Keyboard: Shift+F10" : "长按项目排序 · 键盘 Shift+F10"}</p>
    <section ref={list} className={styles.list} aria-label={english ? "Navigation items" : "导航项目"}
      onScroll={stopPress}
      onPointerMove={event => { if (drag.current?.pointer === event.pointerId) drag.current.y = event.clientY; }}
      onPointerUp={event => { if (drag.current?.pointer === event.pointerId) finishDrag(false); }}
      onPointerCancel={event => { if (drag.current?.pointer === event.pointerId) finishDrag(true); }}
      onLostPointerCapture={event => { if (drag.current?.pointer === event.pointerId) finishDrag(true); }}
      onKeyDown={event => {
        if (event.key === "Escape" && draft) { event.preventDefault(); event.stopPropagation(); cancel(); }
      }}>
      {ordered.map(entry => <div key={entry.href} data-navigation-item={entry.href} className={styles.row} data-dragging={dragging?.id === entry.href ? "true" : undefined}>
        <Link href={entry.href} className={entry.active ? "active" : ""} aria-current={entry.active ? "page" : undefined} aria-label={entry.label} aria-describedby={instructions}
          draggable={false}
          onContextMenu={event => { event.preventDefault(); begin(); }}
          onPointerDown={event => {
            suppressClick.current = false;
            if (event.button !== 0 || draft) return;
            stopPress(); press.current = { x: event.clientX, y: event.clientY };
            timer.current = setTimeout(() => { suppressClick.current = true; stopPress(); begin(); }, 500);
          }}
          onPointerMove={event => { if (press.current && Math.hypot(event.clientX - press.current.x, event.clientY - press.current.y) > 8) stopPress(); }}
          onPointerUp={stopPress} onPointerCancel={stopPress} onPointerLeave={stopPress}
          onKeyDown={event => {
            if (event.key === "F10" && event.shiftKey) { event.preventDefault(); begin(); }
            if (draft && !busy && (event.key === "ArrowUp" || event.key === "ArrowDown")) { event.preventDefault(); moveBy(entry.href, event.key === "ArrowUp" ? -1 : 1); }
          }}
          onClick={event => {
            if (draft || suppressClick.current) { event.preventDefault(); suppressClick.current = false; return; }
            stopPress(); onNavigate?.();
          }}>{entry.content}</Link>
        {draft && <button type="button" className={styles.handle} disabled={busy}
          aria-label={english ? `Move ${entry.label}, position ${ordered.indexOf(entry) + 1} of ${ordered.length}` : `移动${entry.label}，第 ${ordered.indexOf(entry) + 1} 项，共 ${ordered.length} 项`}
          aria-describedby={instructions}
          onKeyDown={event => {
            if (event.key === "ArrowUp" || event.key === "ArrowDown") { event.preventDefault(); moveBy(entry.href, event.key === "ArrowUp" ? -1 : 1); }
          }}
          onPointerDown={event => {
            if (event.button !== 0 || busy || !draft || !list.current) return;
            event.preventDefault();
            const row = event.currentTarget.closest<HTMLElement>("[data-navigation-item]")!;
            const rect = row.getBoundingClientRect(), anchor = row.querySelector("a")!;
            const style = getComputedStyle(anchor), icon = anchor.querySelector("svg")?.getBoundingClientRect();
            drag.current = { id:entry.href, pointer:event.pointerId, y:event.clientY, grab:event.clientY-rect.top, before:[...draft], over:null };
            setDragging({ id:entry.href, left:rect.left, top:rect.top, width:rect.width, height:rect.height, font:style.font, color:style.color, padding:style.padding, gap:style.gap, iconSize:icon?.width ?? 20 });
            list.current.setPointerCapture(event.pointerId);
            const tick = () => {
              const current = drag.current, container = list.current;
              if (!current || !container) return;
              const bounds = container.getBoundingClientRect();
              const edge = 36;
              const speed = current.y < bounds.top+edge ? -Math.min(12,(bounds.top+edge-current.y)/3) : current.y > bounds.bottom-edge ? Math.min(12,(current.y-bounds.bottom+edge)/3) : 0;
              if (speed) container.scrollTop += speed;
              const top = Math.max(bounds.top+2, Math.min(bounds.bottom-rect.height-2, current.y-current.grab));
              if (preview.current) preview.current.style.transform = "translate3d(0,"+(top-rect.top)+"px,0)";
              const rows = Array.from(container.querySelectorAll<HTMLElement>("[data-navigation-item]"));
              // Logical layout positions avoid hit-testing animated neighbours or the floating preview.
              const target = rows.reduce<HTMLElement|null>((best,node) => {
                const middle = bounds.top + node.offsetTop - container.scrollTop + node.offsetHeight/2;
                const bestMiddle = best ? bounds.top + best.offsetTop - container.scrollTop + best.offsetHeight/2 : Infinity;
                return Math.abs(middle-current.y)<Math.abs(bestMiddle-current.y) ? node : best;
              },null)?.dataset.navigationItem;
              if (target && target !== current.id && target !== current.over) {
                current.over = target;
                move(current.id,target);
              } else if (target === current.id) current.over = null;
              frame.current = requestAnimationFrame(tick);
            };
            frame.current = requestAnimationFrame(tick);
          }}>
          <Menu4 size={18} weight="Outline" aria-hidden="true" />
        </button>}
      </div>)}
    </section>
    {draft && <div className={styles.actions}>
      <button type="button" className="text-button" disabled={busy} onClick={cancel}>{english ? "Cancel" : "取消"}</button>
      <button type="button" className="text-button" disabled={busy || !preferences.ready} onClick={() => void save()}>{busy ? (english ? "Saving…" : "保存中…") : (english ? "Save order" : "保存顺序")}</button>
      {!preferences.ready && <button type="button" className="text-button" onClick={() => void preferences.refresh()}>{english ? "Reconnect" : "重试连接"}</button>}
    </div>}
    {dragging && createPortal(<div ref={preview} className={styles.dragPreview} data-navigation-drag-overlay aria-hidden="true" style={{left:dragging.left,top:dragging.top,width:dragging.width,height:dragging.height,color:dragging.color}}>
      <div className={styles.previewContent} style={{font:dragging.font,padding:dragging.padding,gap:dragging.gap,"--navigation-icon-size":dragging.iconSize+"px"} as React.CSSProperties}>{entries.find(entry=>entry.href===dragging.id)?.content}</div>
      <span className={styles.previewHandle}><Menu4 size={18} weight="Outline"/></span>
    </div>,document.body)}
    <p className={styles.feedback} role="status" aria-live="polite">{draft && !preferences.ready ? (english ? "Connect to load your account order before saving." : "请联网读取账号顺序后再保存。") : message}</p>
  </div>;
}
