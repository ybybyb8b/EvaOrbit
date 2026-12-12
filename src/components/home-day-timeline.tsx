"use client";

import { useId, useState, useRef, useLayoutEffect, type ReactNode, type CSSProperties } from "react";
import { dateRange } from "@/lib/time";
import { homeDurationLabel } from "@/lib/home-day";
import { calendarColor, calendarColorInk, timelineCalendarColor } from "@/lib/calendar-colors";
import type { FoodLog, TimelineEvent } from "@/lib/types";
import styles from "@/app/home-calendar-timeline.module.css";
import { timelineOverlapGroups, timelineOverlaps } from "@/lib/timeline-overlaps";

const minute = 60_000, hour = 60 * minute;
type Mark = { item: TimelineEvent; start: number; end: number };
export type TimelineEntryView = "untimed" | "list";
export type DisplayedRange = Pick<Mark, "start" | "end">;

function dayRecords(events: TimelineEvent[], date: string) {
  const range = dateRange(date), from = Date.parse(range.from), to = Date.parse(range.to);
  const allDay: TimelineEvent[] = [], dateOnly: TimelineEvent[] = [], timed: Mark[] = [];
  for (const item of events) {
    if (item.sourceType === "calendar" && item.metadata.isAllDay === true) { allDay.push(item); continue; }
    const meal = item.metadata.calendarMeal as FoodLog["calendarMeal"];
    const start = Date.parse(meal?.startAt ?? item.occurredAt), end = Date.parse(meal?.endAt ?? item.endAt ?? "");
    if (!(item.hasExplicitTime || meal) || !Number.isFinite(start)) dateOnly.push(item);
    else if (end > start && start < to && end > from) timed.push({ item, start: Math.max(start, from), end: Math.min(end, to) });
    else if (start >= from && start < to) timed.push({ item, start, end: start });
    else dateOnly.push(item);
  }
  timed.sort((a, b) => b.start - a.start || a.item.id.localeCompare(b.item.id));
  return { untimed: [...allDay, ...dateOnly], timed, overlaps: timelineOverlaps(timed) };
}

function hasCalendarContext(item: TimelineEvent) {
  return item.sourceType === "calendar" || Boolean(item.association?.calendar || item.metadata.calendarMeal || item.metadata.calendarEvent);
}

function TimelineRecord({ item, expanded, onToggle, renderSummary, renderDetails, overlapDetails, standalone, displayedRange }: {
  item: TimelineEvent; expanded: boolean; standalone: boolean; displayedRange?: DisplayedRange; onToggle: (id: string, element: HTMLElement) => void;
  renderSummary: () => ReactNode; overlapDetails?: ReactNode; renderDetails: (item: TimelineEvent, showTitle: boolean, displayedRange?: DisplayedRange) => ReactNode;
}) {
  const contentId = useId(), ref = useRef<HTMLDivElement>(null);
  return <div ref={ref} className={styles.listRecord} data-timeline-card={item.id} data-feature-surface={standalone && !hasCalendarContext(item) ? item.sourceType : undefined} data-expanded={expanded || undefined}>
    <button type="button" className={styles.listEntry} aria-expanded={expanded} aria-controls={contentId} onClick={() => onToggle(item.id, ref.current!)}>{renderSummary()}</button>
    <div id={contentId} className={styles.inlineReveal} inert={!expanded} aria-hidden={!expanded} data-open={expanded}>
      <div><div className={styles.listDetails}>{renderDetails(item, false, displayedRange)}{overlapDetails}</div></div>
    </div>
  </div>;
}

export function HomeDayTimeline({ date, events, english, timeLabel, renderEntry, renderDetails, compactOverlaps = false }: {
  date: string; events: TimelineEvent[]; english: boolean; timeLabel: (value: string) => string;
  compactOverlaps?: boolean;
  renderEntry: (item: TimelineEvent, view: TimelineEntryView, displayedRange?: DisplayedRange) => ReactNode;
  renderDetails: (item: TimelineEvent, showTitle: boolean, displayedRange?: DisplayedRange) => ReactNode;
}) {
  const [expanded, setExpanded] = useState<string | null>(null), [showUntimed, setShowUntimed] = useState(false);
  const reading = useRef<{ element: HTMLElement; top: number } | null>(null), untimedId = useId();
  const { untimed, timed, overlaps } = dayRecords(events, date);
  const overlapLayout = compactOverlaps ? timelineOverlapGroups(timed) : null;
  // Keep point-in-time records in chronological order if they sit between members of a duration group.
  const groupStarts = new Map(overlapLayout?.groups.map(group => [group[0], group]));
  const groupedRows = new Set(overlapLayout?.groups.flat());
  const plot = useRef<HTMLDivElement>(null);
  const [anchors, setAnchors] = useState<Array<{ time: number; y: number }>>([]);
  const latestOverlap = Math.max(timed[0]?.start ?? 0, ...overlaps.map(range => range.end));
  const extendTop = Boolean(!compactOverlaps && timed.length && latestOverlap > timed[0].start);
  const layoutKey = timed.map(mark => `${mark.item.id}:${mark.start}:${mark.end}`).join("|");
  useLayoutEffect(() => {
    const element = plot.current;
    if (!element || compactOverlaps) return;
    const measure = () => {
      const top = element.getBoundingClientRect().top;
      const times = new Map<number, number[]>();
      for (const row of element.querySelectorAll<HTMLElement>("[data-timeline-row]")) {
        const dot = row.querySelector<HTMLElement>("[data-timeline-dot]")!;
        const bounds = dot.getBoundingClientRect();
        const time = Number(row.dataset.time);
        times.set(time, [...(times.get(time) ?? []), bounds.top + bounds.height / 2 - top]);
      }
      const next = [...times].map(([time, positions]) => ({ time, y: positions.reduce((sum, y) => sum + y, 0) / positions.length }));
      if (extendTop) next.unshift({ time: latestOverlap, y: 8 });
      setAnchors(current => JSON.stringify(current) === JSON.stringify(next) ? current : next);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    for (const row of element.querySelectorAll("[data-timeline-row]")) observer.observe(row);
    return () => observer.disconnect();
  }, [layoutKey, extendTop, latestOverlap, compactOverlaps]);
  const position = (time: number) => {
    const next = anchors.findIndex(anchor => anchor.time <= time);
    if (next < 0) return anchors.at(-1)?.y ?? 0;
    if (next === 0) return anchors[0].y;
    const before = anchors[next - 1], after = anchors[next];
    return before.y + (before.time - time) / (before.time - after.time) * (after.y - before.y);
  };
  function toggle(id: string, element: HTMLElement) {
    reading.current = { element, top: element.getBoundingClientRect().top };
    setExpanded(current => current === id ? null : id);
  }
  useLayoutEffect(() => {
    const anchor = reading.current;
    if (!anchor) return;
    let frame = 0, stopped = false;
    const started = performance.now(), stop = () => { stopped = true; cancelAnimationFrame(frame); };
    const inputs = ["wheel", "touchstart", "pointerdown", "keydown"] as const;
    inputs.forEach(type => window.addEventListener(type, stop, { passive: true }));
    const retain = () => {
      if (stopped || !anchor.element.isConnected) return;
      const delta = anchor.element.getBoundingClientRect().top - anchor.top;
      if (Math.abs(delta) > .5) window.scrollBy({ top: delta, behavior: "instant" });
      if (performance.now() - started < 320) frame = requestAnimationFrame(retain);
    };
    retain();
    return () => { stop(); inputs.forEach(type => window.removeEventListener(type, stop)); };
  }, [expanded]);
  const record = (item: TimelineEvent, untimed = false, displayedRange?: DisplayedRange, overlapDetails?: ReactNode) => <TimelineRecord key={item.id} item={item} standalone={untimed} displayedRange={displayedRange} expanded={expanded === item.id} onToggle={toggle} renderSummary={() => renderEntry(item, untimed ? "untimed" : "list", displayedRange)} renderDetails={renderDetails} overlapDetails={overlapDetails} />;
  const dateOnlyCaption = english ? "Date only" : "仅日期";
  const visibleUntimed = showUntimed ? untimed : untimed.slice(0, 3);
  const isAllDay = (item: TimelineEvent) => item.sourceType === "calendar" && item.metadata.isAllDay === true;
  const visibleAllDay = visibleUntimed.filter(isAllDay);
  const visibleDateOnly = visibleUntimed.filter(item => !isAllDay(item));
  function toggleUntimed() {
    setShowUntimed(!showUntimed);
    if (showUntimed && untimed.slice(3).some(item => item.id === expanded)) setExpanded(null);
  }
  const untimedMore = untimed.length > 3 && <button type="button" className={`section-link ${styles.untimedToggle}`} aria-controls={untimedId} aria-expanded={showUntimed} onClick={toggleUntimed}>{showUntimed ? english ? "Show fewer" : "收起" : english ? `Show ${untimed.length - 3} more` : `再显示 ${untimed.length - 3} 条`}</button>;
  const untimedRow = (item: TimelineEvent, index: number) => {
    const showKind = !compactOverlaps || index === 0;
    return <li key={item.id}>
      <span className={styles.untimedKind} data-untimed-kind={showKind || undefined}>{showKind && (isAllDay(item) ? english ? "All day" : "全天" : dateOnlyCaption)}</span>{record(item, true)}
    </li>;
  };
  const clock = (dateTime: string, className?: string) => {
    const text = timeLabel(dateTime);
    return <time className={className} dateTime={dateTime}>{/^\d{2}:\d{2}$/.test(text)
      ? <span className={styles.clockDigits}>{Array.from(text, (character, index) => <span key={index}>{character}</span>)}</span>
      : text}</time>;
  };
  const renderRow = (mark: Mark, index: number, inGroup = false) => {
  const next = timed[index + 1];
  const olderEnd = Math.max(...timed.slice(index + 1).map(item => item.end));
  const gap = next ? mark.start - olderEnd : 0;
  // Keep nearby records close; cap long spans so overnight records stay compact.
  const spacing = next ? gap > hour ? 36 : Math.min(36, 6 + (mark.start - next.start) / minute * .3) : 0;
  const cellEnd = timed[index - 1]?.start ?? latestOverlap;
  const besideBand = !compactOverlaps && overlaps.some(range => range.start <= cellEnd && range.end >= (next?.start ?? mark.start));
  const matches = expanded === mark.item.id ? overlapLayout?.matches[index] : undefined;
  const overlapDetails = matches?.length ? <section data-overlap-details>
    <h4>{english ? "Overlaps with" : "重叠事项"}</h4>
    <ul className={styles.overlapDetails}>{matches.map(({ index: other, ms }) => {
      const item = timed[other].item;
      return <li key={item.id}><bdi>{item.title}</bdi> · {ms < minute ? english ? "<1m" : "不足 1 分钟" : homeDurationLabel(Math.round(ms / minute), english)}</li>;
    })}</ul>
  </section> : undefined;
  const linkedToCalendar = hasCalendarContext(mark.item);
  const color = timelineCalendarColor(mark.item);
  const surfaceColor = linkedToCalendar ? color ?? calendarColor(mark.item.association?.calendar.calendarSource?.color) : undefined;
  const dotStyle = color ? { "--dot-light": calendarColorInk(color, false), "--dot-dark": calendarColorInk(color, true) } as CSSProperties : undefined;
  const start = new Date(mark.start).toISOString();
  const end = mark.end > mark.start ? new Date(mark.end).toISOString() : null;
  return <div key={mark.item.id} className={styles.chronologyBlock} data-overlap-row={inGroup ? (groupedRows.has(index) ? "member" : "interleaved") : undefined} style={{ paddingBottom: spacing }}>
    <div className={styles.chronologyRow} data-timeline-row data-time={mark.start} data-beside-overlap={besideBand || undefined}>
      {compactOverlaps ? <div className={styles.rowTime}>{clock(start)}{end && clock(end, styles.rowEnd)}</div> : clock(start, styles.rowTime)}
      <span className={styles.rowDot} data-timeline-dot data-calendar-color={color} style={dotStyle} aria-hidden="true" />
      <div className={styles.rowRecords} data-calendar-surface={surfaceColor ? true : undefined} data-linked-calendar={linkedToCalendar && mark.item.sourceType !== "calendar" ? true : undefined} data-feature-surface={!linkedToCalendar ? mark.item.sourceType : undefined} style={surfaceColor ? {"--calendar-surface-color":surfaceColor} as CSSProperties : undefined}>{record(mark.item, false, compactOverlaps ? mark : undefined, overlapDetails)}</div>
    </div>
    {next && gap > hour && <p className={styles.gapNote} data-time-gap>{english ? `Gap ${Math.round(gap / minute)} min` : `间隔 ${Math.round(gap / minute)} 分钟`}</p>}
  </div>;
  };
  let groupThrough = -1;
  return <div className="home-selected-day-events" onKeyDown={event => {
    if (event.key !== "Escape" || !expanded) return;
    const button = event.currentTarget.querySelector<HTMLButtonElement>('[data-expanded="true"] > button');
    if (button) { toggle(expanded, button.parentElement!); button.focus({ preventScroll: true }); }
    event.stopPropagation();
  }}>
    {untimed.length > 0 && (compactOverlaps ? <div className={styles.untimedSections}>
      <div id={untimedId} className={styles.untimedSections}>
        {visibleAllDay.length > 0 && <div className={styles.untimed}><ul className={styles.untimedList}>{visibleAllDay.map(untimedRow)}</ul></div>}
        {visibleDateOnly.length > 0 && <div className={styles.dateOnlyGroup} data-date-only-group>
          <span id={untimedId+"-date-only"} className={styles.dateOnlyLabel} data-untimed-kind>{dateOnlyCaption}</span>
          <ul className={`${styles.untimed} ${styles.dateOnlyList}`} aria-labelledby={untimedId+"-date-only"}>{visibleDateOnly.map(item => <li key={item.id}>{record(item,true)}</li>)}</ul>
        </div>}
      </div>
      {untimedMore}
    </div> : <div className={styles.untimed}>
      <ul className={styles.untimedList}>{untimed.slice(0, 3).map(untimedRow)}</ul>
      {untimed.length > 3 && <ul id={untimedId} className={styles.untimedList} hidden={!showUntimed}>{untimed.slice(3).map((item, index) => untimedRow(item, index + 3))}</ul>}
      {untimedMore}
    </div>)}
    <div ref={plot} className={styles.chronology} style={{ "--plot-top": extendTop ? "52px" : "0px" } as CSSProperties}>
      {timed.map((mark, index) => {
        if (index <= groupThrough) return null;
        const group = groupStarts.get(index);
        if (!group) return renderRow(mark, index);
        groupThrough = group[group.length - 1];
        const caption = english ? "Overlapping events" : "重叠时段";
        return <section key={mark.item.id} className={styles.overlapGroup} aria-label={caption} data-timeline-overlap-group>
          <div className={styles.overlapGroupHeading}><strong>{caption}</strong><span>{english ? group.length : group.length + " 条"}</span></div>
          {timed.slice(index, groupThrough + 1).map((row, offset) => renderRow(row, index + offset, true))}
        </section>;
      })}
      {!compactOverlaps && anchors.length > 0 && overlaps.map(range => {
        const duration = homeDurationLabel(Math.round((range.end - range.start) / minute), english);
        const label = english ? `Overlap ${duration}` : `重叠 ${duration.replaceAll(" ", "")}`;
        const title = `${timeLabel(new Date(range.start).toISOString())}–${timeLabel(new Date(range.end).toISOString())} · ${label}`;
        return <div key={range.start} className={styles.overlapBand} data-overlap-band data-overlap-start={range.start} data-overlap-end={range.end} role="img" aria-label={title} title={title} style={{ top: position(range.end), height: position(range.start) - position(range.end) }}>
          <span className={styles.overlapLabel}>{label}</span>
        </div>;
      })}
    </div>
  </div>;
}
