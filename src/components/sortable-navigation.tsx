"use client";
import { useEffect, useId, useRef, useState, type ReactNode, type ComponentType } from "react";
import { Menu4 } from "reicon-react";
import { useLocale } from "./locale-controller";
import { useNavigationOrder } from "./navigation-order-provider";
import { reorderVisibleNavigation } from "@/lib/navigation-order";
import type { NavigationLinkProps } from "./app-navigation";
import styles from "./navigation-order.module.css";

type Entry = { href: string; label: string; active: boolean; content: ReactNode };
export function SortableNavigation({ entries, LinkComponent: Link, onNavigate }: {
  entries: Entry[]; LinkComponent: ComponentType<NavigationLinkProps>; onNavigate?: () => void;
}) {
  const { english } = useLocale(), preferences = useNavigationOrder(), instructions = useId();
  const [draft, setDraft] = useState<string[] | null>(null), [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(""), [dragging, setDragging] = useState<string | null>(null);
  const list = useRef<HTMLElement>(null), timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const press = useRef<{ x: number; y: number } | null>(null), suppressClick = useRef(false);
  const drag = useRef<{ id: string; pointer: number } | null>(null);
  const ordered = (draft ?? preferences.order).map(id => entries.find(entry => entry.href === id)).filter((entry): entry is Entry => Boolean(entry));
  const stopPress = () => { if (timer.current) clearTimeout(timer.current); timer.current = null; press.current = null; };
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const begin = () => {
    if (busy || draft) return;
    if (!preferences.ready) {
      setMessage(english ? "Connect to load your account order, then hold an item again." : "请联网读取账号顺序，再长按项目排序。");
      void preferences.refresh();
      return;
    }
    setDraft([...preferences.order]);
    setMessage(english ? "Drag a handle, or focus it and use ↑ / ↓. Save when finished." : "拖动手柄，或聚焦手柄后按 ↑ / ↓。完成后保存。");
    void preferences.refresh();
  };
  const cancel = () => {
    if (busy) return;
    stopPress(); drag.current = null; setDragging(null); setDraft(null);
    setMessage(english ? "Order changes discarded." : "已取消排序。");
  };
  const move = (id: string, target: string) => {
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
      await preferences.save(draft);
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
      onKeyDown={event => {
        if (event.key === "Escape" && draft) { event.preventDefault(); event.stopPropagation(); cancel(); }
      }}>
      {ordered.map(entry => <div key={entry.href} data-navigation-item={entry.href} className={styles.row} data-dragging={dragging === entry.href ? "true" : undefined}>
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
            if (event.button !== 0 || busy) return;
            event.preventDefault(); drag.current = { id: entry.href, pointer: event.pointerId }; setDragging(entry.href);
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={event => {
            if (drag.current?.pointer !== event.pointerId) return;
            const container = list.current, rect = container?.getBoundingClientRect();
            if (container && rect) {
              if (event.clientY < rect.top + 36) container.scrollTop -= 18;
              if (event.clientY > rect.bottom - 36) container.scrollTop += 18;
            }
            const target = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-navigation-item]")?.dataset.navigationItem;
            if (target && list.current?.querySelector(`[data-navigation-item="${target}"]`)) move(drag.current.id, target);
          }}
          onPointerUp={event => { if (drag.current?.pointer === event.pointerId) { drag.current = null; setDragging(null); } }}
          onPointerCancel={() => { drag.current = null; setDragging(null); }}
          onLostPointerCapture={() => { drag.current = null; setDragging(null); }}>
          <Menu4 size={18} weight="Outline" aria-hidden="true" />
        </button>}
      </div>)}
    </section>
    {draft && <div className={styles.actions}>
      <button type="button" className="text-button" disabled={busy} onClick={cancel}>{english ? "Cancel" : "取消"}</button>
      <button type="button" className="text-button" disabled={busy || !preferences.ready} onClick={() => void save()}>{busy ? (english ? "Saving…" : "保存中…") : (english ? "Save order" : "保存顺序")}</button>
      {!preferences.ready && <button type="button" className="text-button" onClick={() => void preferences.refresh()}>{english ? "Reconnect" : "重试连接"}</button>}
    </div>}
    <p className={styles.feedback} role="status" aria-live="polite">{draft && !preferences.ready ? (english ? "Connect to load your account order before saving." : "请联网读取账号顺序后再保存。") : message}</p>
  </div>;
}
