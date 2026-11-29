"use client";

import { useId, useState, useRef, useLayoutEffect, type ReactNode, type CSSProperties } from "react";
import { dateRange } from "@/lib/time";
import { homeDurationLabel } from "@/lib/home-day";
import type { FoodLog, TimelineEvent } from "@/lib/types";
import styles from "@/app/home-calendar-timeline.module.css";
import { calendarColorInk, timelineCalendarColor } from "@/lib/calendar-colors";

function calendarColorProps(item: TimelineEvent) {
  const color = timelineCalendarColor(item);
  return { "data-calendar-color": color || undefined, style: color ? { "--calendar-color": color, "--calendar-ink-light": calendarColorInk(color, false), "--calendar-ink-dark": calendarColorInk(color, true) } as CSSProperties : undefined };
}

const minute = 60_000;
const hour = 60 * minute;
const pixelsPerHour = 88;
const labelSpacing = 44;

type Mark = { item: TimelineEvent; start: number; end: number; lane: number };
export type TimelineEntryView = "untimed" | "axis" | "details" | "summary";

function dayMarks(events: TimelineEvent[], date: string) {
  const range = dateRange(date);
  const from = Date.parse(range.from), to = Date.parse(range.to);
  const allDay: TimelineEvent[] = [], dateOnly: TimelineEvent[] = [], marks: Mark[] = [];

  for (const item of events) {
    if (item.sourceType === "calendar" && item.metadata.isAllDay === true) {
      allDay.push(item);
      continue;
    }
    const meal = item.metadata.calendarMeal as FoodLog["calendarMeal"];
    const start = Date.parse(meal?.startAt ?? item.occurredAt);
    const end = Date.parse(meal?.endAt ?? item.endAt ?? "");
    if (!(item.hasExplicitTime || meal) || !Number.isFinite(start)) {
      dateOnly.push(item);
    } else if (end > start && start < to && end > from) {
      marks.push({ item, start: Math.max(start, from), end: Math.min(end, to), lane: 0 });
    } else if (start >= from && start < to) {
      const displayedMinute = from + Math.floor((start - from) / minute) * minute;
      marks.push({ item, start: displayedMinute, end: displayedMinute, lane: -1 });
    } else {
      dateOnly.push(item);
    }
  }

  marks.sort((a, b) => a.start - b.start || b.end - a.end || a.item.id.localeCompare(b.item.id));
  const laneEnds: number[] = [];
  for (const mark of marks) {
    if (mark.lane === -1) continue;
    const available = laneEnds.findIndex(end => end <= mark.start);
    mark.lane = available === -1 ? laneEnds.length : available;
    laneEnds[mark.lane] = mark.end;
  }

  const first = marks[0]?.start ?? from;
  const start = first - 15 * minute;
  const last = Math.max(first, ...marks.map(mark => mark.end));
  const end = Math.min(to, last + 20 * minute);
  const gaps: Array<{ start: number; end: number; occupied: boolean }> = [];
  const eventTimes = [...new Set(marks.flatMap(mark => [mark.start, mark.end]))].sort((a, b) => a - b);
  for (let index = 1; index < eventTimes.length; index++) {
    const start = eventTimes[index - 1], end = eventTimes[index];
    if (end - start > hour) gaps.push({ start, end, occupied: marks.some(mark => mark.start <= start && mark.end >= end) });
  }
  const position = (time: number) => (time - start) / hour * pixelsPerHour - gaps.reduce((removed, gap) => {
    const fraction = Math.max(0, Math.min(1, (time - gap.start) / (gap.end - gap.start)));
    return removed + fraction * ((gap.end - gap.start) / hour * pixelsPerHour - (gap.occupied ? 80 : 62));
  }, 0);
  const labels: Mark[][] = [];
  for (const mark of marks) {
    const current = labels.at(-1);
    // Keep nearby labels readable while leaving their marks at the original times.
    if (current && position(mark.start) - position(current[0].start) < labelSpacing) current.push(mark);
    else labels.push([mark]);
  }
  const intervals = marks.filter(mark => mark.lane >= 0).sort((a, b) => a.lane % 2 - b.lane % 2 || a.lane - b.lane);
  const boundaries = [...new Set(intervals.flatMap(mark => [mark.start, mark.end]))].sort((a, b) => a - b);
  const segments = boundaries.slice(0, -1).map((start, index) => ({
    start,
    end: boundaries[index + 1],
    intervals: intervals.filter(mark => mark.start <= start && mark.end > start).sort((a, b) => (b.end - b.start) - (a.end - a.start)),
  })).filter(segment => segment.intervals.length);

  return { allDay, dateOnly, labels, segments, gaps, end, position };
}

type CardProps = { id:string; title:string; pointTime?:number; items:TimelineEvent[]; full:boolean; side:string; expanded:boolean; english:boolean; motion:boolean; onToggle:(id:string,element:HTMLElement,keyboard:boolean)=>void; renderSummary:()=>ReactNode; renderDetails:(item:TimelineEvent,showTitle:boolean)=>ReactNode; offset?:number };
function TimelineCard({id,title,pointTime,items,full,side,expanded,english,motion,onToggle,renderSummary,renderDetails,offset=0}:CardProps) {
  const ref=useRef<HTMLDivElement>(null), previous=useRef<DOMRect|null>(null);
  const contentId=useId();
  useLayoutEffect(()=>{
    const element=ref.current;if(!element)return;
    const bounds=element.getBoundingClientRect(),before=previous.current;
    element.getAnimations().forEach(animation=>animation.cancel());
    if(before&&motion&&!matchMedia('(prefers-reduced-motion: reduce)').matches&&Math.abs(before.width-bounds.width)>1)element.animate([{transform:`translate(${before.x-bounds.x}px, ${before.y-bounds.y}px) scaleX(${before.width/bounds.width})`},{transform:'none'}],{duration:200,easing:'cubic-bezier(0.23,1,0.32,1)'});
    previous.current=bounds;
    const observer=new ResizeObserver(()=>{previous.current=element.getBoundingClientRect();});observer.observe(element);return()=>observer.disconnect();
  },[expanded,full,motion]);
  const startOf=(item:TimelineEvent)=>Date.parse((item.metadata.calendarMeal as FoodLog['calendarMeal'])?.startAt??(item.sourceType==='calendar'?String(item.metadata.startAt):item.occurredAt));
  const ordered=[...items].sort((a,b)=>startOf(a)-startOf(b));
  return <div ref={ref} className={styles.flowCard} data-timeline-card={id} data-point-time={pointTime} data-side={side} data-full={full||expanded||undefined} data-expanded={expanded||undefined} data-source={items[0].sourceType} {...calendarColorProps(items[0])} style={{...calendarColorProps(items[0]).style,marginTop:expanded?0:offset}}>
    <button type="button" className={styles.timelineEntry} aria-expanded={expanded} aria-controls={contentId} onClick={event=>onToggle(id,ref.current!,event.detail===0)}>
      {expanded?<span className={styles.entryCopy}><strong className="user-content">{items.length>1?(english?`${items.length} events`:`${items.length} 条记录`):title}</strong></span>:renderSummary()}
    </button>
    <div id={contentId} className={styles.inlineReveal} inert={!expanded} aria-hidden={!expanded} data-open={expanded}>
      <div><div className={styles.inlineBody}>{ordered.map((item,index)=>{const prior=ordered.slice(0,index),start=startOf(item);const overlapping=prior.some(previous=>{const meal=previous.metadata.calendarMeal as FoodLog['calendarMeal'];return Date.parse(meal?.endAt??previous.endAt??'')>start;});const simultaneous=prior.some(previous=>startOf(previous)===start);return <section className={styles.inlineEvent} key={item.id}>{(overlapping||simultaneous)&&<p className={styles.detailContext}>{simultaneous?(english?'Same start time':'同一时刻开始'):(english?'Overlaps earlier event':'与前面事件重叠')}</p>}{renderDetails(item,items.length>1)}</section>;})}</div></div>
    </div>
  </div>;
}

export function HomeDayTimeline({ date, events, english, timeLabel, titleFor, renderEntry, renderDetails }: {
  date:string; events:TimelineEvent[]; english:boolean; timeLabel:(value:string)=>string; titleFor:(item:TimelineEvent)=>string;
  renderEntry:(item:TimelineEvent,view:TimelineEntryView,onOpen?:()=>void)=>ReactNode;
  renderDetails:(item:TimelineEvent,showTitle:boolean)=>ReactNode;
}) {
  const [expanded,setExpanded]=useState<string|null>(null),[showUntimed,setShowUntimed]=useState(false);
  const [anchors,setAnchors]=useState<number[]>([]),[pointOffsets,setPointOffsets]=useState<Record<string,number>>({});
  const [motion,setMotion]=useState(true);
  const plot=useRef<HTMLDivElement>(null), reading=useRef<{element:HTMLElement;top:number}|null>(null);
  const untimedId=useId();
  const {allDay,dateOnly,labels,segments,gaps,end,position}=dayMarks(events,date);
  const untimed=[...allDay,...dateOnly];
  const labelAt=(time:number)=>timeLabel(new Date(time).toISOString());
  const groupTime=(items:Mark[])=>[...new Set(items.map(item=>labelAt(item.start)))].join(' / ');
  const groupCount=(count:number)=>english?`${count} events`:`${count} 条记录`;
  function toggle(id:string,element:HTMLElement,keyboard:boolean){
    reading.current={element,top:element.getBoundingClientRect().top};setMotion(!keyboard);setExpanded(current=>current===id?null:id);
  }
  // Keep the clicked card anchored while an earlier card closes and this one grows.
  useLayoutEffect(()=>{
    const anchor=reading.current;if(!anchor)return;
    let frame=0,stopped=false;const started=performance.now();const stop=()=>{stopped=true;cancelAnimationFrame(frame);};const inputs=["wheel","touchstart","pointerdown","keydown"] as const;inputs.forEach(type=>window.addEventListener(type,stop,{passive:true}));
    const retain=()=>{if(stopped||!anchor.element.isConnected)return;const delta=anchor.element.getBoundingClientRect().top-anchor.top;if(Math.abs(delta)>.5)window.scrollBy({top:delta,behavior:'instant'});if(performance.now()-started<320)frame=requestAnimationFrame(retain);};retain();
    return()=>{stop();inputs.forEach(type=>window.removeEventListener(type,stop));};
  },[expanded]);
  const labelKey=labels.map(items=>items.map(mark=>mark.item.id).join(',')).join('|');
  useLayoutEffect(()=>{
    const element=plot.current;if(!element)return;
    const measure=()=>{const next=[...element.querySelectorAll<HTMLElement>('[data-timeline-row]')].map(row=>row.getBoundingClientRect().top-element.getBoundingClientRect().top+22);const dots:Record<string,number>={};[...element.querySelectorAll<HTMLElement>('[data-timeline-row]')].forEach((row,index)=>{for(const card of row.querySelectorAll<HTMLElement>('[data-point-time]:not([data-full])'))dots[index+':'+card.dataset.pointTime]=card.getBoundingClientRect().top-row.getBoundingClientRect().top+22;});setPointOffsets(current=>Object.keys(current).length===Object.keys(dots).length&&Object.entries(dots).every(([key,n])=>Math.abs((current[key]??-1000)-n)<.2)?current:dots);setAnchors(current=>current.length===next.length&&current.every((n,i)=>Math.abs(n-next[i])<.2)?current:next);};
    measure();const observer=new ResizeObserver(measure);for(const row of element.querySelectorAll('[data-timeline-row]'))observer.observe(row);observer.observe(element);return()=>observer.disconnect();
  },[labelKey]);
  const displayed=(time:number)=>{
    const raw=position(time);if(anchors.length!==labels.length||!anchors.length)return raw;
    let index=labels.findIndex(items=>position(items[0].start)>raw);if(index<0)index=labels.length;
    if(index===0)return raw+anchors[0]-position(labels[0][0].start);
    const before=index-1,from=position(labels[before][0].start);
    if(index===labels.length)return raw+anchors[before]-from;
    const to=position(labels[index][0].start),fraction=(raw-from)/(to-from);
    return anchors[before]+fraction*(anchors[index]-anchors[before]);
  };
  const summary=(item:TimelineEvent)=>renderEntry(item,'summary');
  const untimedRow=(item:TimelineEvent)=><li key={item.id} data-open={expanded===item.id}><span className={styles.untimedKind}>{allDay.includes(item)?english?'All day':'全天':english?'Date only':'仅日期'}</span><TimelineCard id={item.id} title={titleFor(item)} items={[item]} full side="left" english={english} expanded={expanded===item.id} motion={motion} onToggle={toggle} renderSummary={()=>summary(item)} renderDetails={renderDetails}/></li>;
  return <div className="home-selected-day-events" onKeyDown={event=>{if(event.key==='Escape'&&expanded){const button=event.currentTarget.querySelector<HTMLButtonElement>('[data-timeline-card] > button[aria-expanded="true"]');if(button){const element=button.closest<HTMLElement>('[data-timeline-card]')!;toggle(expanded,element,true);button.focus({preventScroll:true});}event.stopPropagation();}}}>
    {untimed.length>0&&<div className={styles.untimed}><ul className={styles.untimedList}>{untimed.slice(0,3).map(untimedRow)}</ul>{untimed.length>3&&<><ul id={untimedId} className={styles.untimedList} hidden={!showUntimed}>{untimed.slice(3).map(untimedRow)}</ul><button type="button" className={`section-link ${styles.untimedToggle}`} aria-controls={untimedId} aria-expanded={showUntimed} onClick={()=>{setShowUntimed(!showUntimed);if(showUntimed&&untimed.slice(3).some(item=>item.id===expanded))setExpanded(null);}}>{showUntimed?english?'Show fewer':'收起':english?`Show ${untimed.length-3} more`:`再显示 ${untimed.length-3} 条`}</button></>}</div>}
    {labels.length>0&&<div ref={plot} className={styles.timePlot}>
      <div className={styles.timeRuler} style={{height:displayed(end)}} aria-hidden="true"/>
      {gaps.filter(gap=>!gap.occupied).map(gap=><span key={gap.start} className={styles.timeGap} style={{top:(displayed(gap.start)+displayed(gap.end))/2}}>{homeDurationLabel(Math.round((gap.end-gap.start)/minute),english)}{!gap.occupied&&(english?' gap':' 间隔')}</span>)}
      {segments.map(segment=><div key={segment.start} className={styles.timeSegment} style={{top:displayed(segment.start),height:displayed(segment.end)-displayed(segment.start)}} aria-hidden="true">{segment.intervals.map(({item},index)=><span key={item.id} data-interval={item.id} data-source={item.sourceType} data-overlap={index>0||undefined} className={styles.timeInterval} {...calendarColorProps(item)}/>)}</div>)}
      {labels.map((items,index)=>{
        const first=items[0],second=items[1],next=labels[index+1]?.[0];
        const sameLaneSide=first.lane>=0&&second?.lane>=0&&first.lane%2===second.lane%2;
        const showBoth=items.length===2&&!sameLaneSide&&(!next||position(next.start)-position(second.start)>=labelSpacing||second.start===first.start);
        const lane=first.lane>=0?first.lane:showBoth&&second.lane>=0?second.lane+1:index;
        const side=lane%2?'right':'left';
        const rich=(item:TimelineEvent)=>Boolean(item.association)||titleFor(item).length>48||item.detail.length>100||String(item.metadata.notes??'').length>100;
        const complex=items.length>2||(!showBoth&&items.length>1)||items.some(mark=>mark.lane>=2);
        const previous=labels[index-1],previousOffset=previous?.length===2?Math.max(0,position(previous[1].start)-position(previous[0].start)):0;
        const margin=index===0?Math.max(0,position(first.start)-22):Math.max(0,position(first.start)-position(previous[0].start)-44-previousOffset);
        const card=(marks:Mark[],cardSide:string,full:boolean,offset=0)=>{const id=marks.map(mark=>mark.item.id).join('|');return <TimelineCard key={id} id={id} pointTime={marks.length===1&&marks[0].lane===-1?marks[0].start:undefined} title={titleFor(marks[0].item)} items={marks.map(mark=>mark.item)} full={full} side={cardSide} offset={offset} english={english} motion={motion} expanded={expanded===id} onToggle={toggle} renderSummary={()=>marks.length>1?<span className={styles.entryCopy}><strong className="user-content">{titleFor(marks[0].item)} +{marks.length-1}</strong><small>{groupTime(marks)} · {groupCount(marks.length)}</small></span>:summary(marks[0].item)} renderDetails={renderDetails}/>;};
        const points=new Map<number,TimelineEvent|null>();for(const mark of items)if(mark.lane===-1)points.set(mark.start,points.has(mark.start)?null:mark.item);
        return <div key={first.item.id} data-timeline-row className={styles.flowRow} style={{marginTop:margin}}>
          {[...points].map(([time,item])=><span key={time} className={styles.timeDot} data-source={item?.sourceType??'mixed'} {...(item?calendarColorProps(item):{})} style={{...(item?calendarColorProps(item).style:{}),top:pointOffsets[index+':'+time]??22+position(time)-position(first.start)}} aria-hidden="true"/>)}
          {complex?card(items,side,true):<>{card([first],side,rich(first.item))}{second&&card([second],side==='left'?'right':'left',rich(second.item),position(second.start)-position(first.start))}</>}
        </div>;
      })}
      <div style={{height:Math.max(32,position(end)-position(labels.at(-1)![0].start)-22)}}/>
    </div>}
  </div>;
}
