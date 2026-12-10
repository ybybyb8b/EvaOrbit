"use client";
import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from "react";
import { MoreH } from "reicon-react";
import { emptyWidgetStack, initialWidgetStack, parseWidgetStack, type WidgetStackConfig } from "@/lib/personal-widgets";
import { parseStackIds } from "@/lib/home-tracker-stack";
import { useLocale } from "./locale-controller";
import { ErrorNotice } from "./error-notice";
import { WidgetProvider, useWidgetEnvironment, type WidgetEnvironment } from "./widgets/widget-context";
import { WidgetStackEditor } from "./widgets/widget-stack-editor";
import { widgetDefinition } from "./widgets/widget-registry";
import styles from "./personal-widget-stack.module.css";

export function PersonalWidgetStack({ cacheScope, environment }: { cacheScope: string; environment: WidgetEnvironment }) {
  return <WidgetProvider key={cacheScope} cacheScope={cacheScope} environment={environment}><WidgetStack key={cacheScope} cacheScope={cacheScope}/></WidgetProvider>;
}
function WidgetStack({ cacheScope }: { cacheScope: string }) {
  const { english } = useLocale(), environment = useWidgetEnvironment();
  const key = `eo:personal-widget-stack:${cacheScope}`;
  const holdTimer=useRef<ReturnType<typeof setTimeout>|null>(null),holdOrigin=useRef<{x:number;y:number}|null>(null),holdClick=useRef(false);
  const stopHold=useCallback(()=>{if(holdTimer.current!==null)clearTimeout(holdTimer.current);holdTimer.current=null;holdOrigin.current=null;},[]);
  const spectrumHome=(target:Element)=>document.documentElement.dataset.designTheme==="spectrum"&&Boolean(target.closest('.home-page'));
  const holdFace=(target:Element)=>{const control=target.closest('a,button,input,select,textarea,[contenteditable],[role="button"],[role="slider"]');return !control||control.classList.contains(styles.openLink);};
  useEffect(()=>{const visibility=()=>{if(document.hidden)stopHold();};window.addEventListener('blur',stopHold);window.addEventListener('scroll',stopHold,true);document.addEventListener('visibilitychange',visibility);return()=>{stopHold();window.removeEventListener('blur',stopHold);window.removeEventListener('scroll',stopHold,true);document.removeEventListener('visibilitychange',visibility);};},[stopHold]);

  const [config,setConfig] = useState<WidgetStackConfig | null>(null), [editing,setEditing] = useState(false), [error,setError] = useState("");
  const viewport = useRef<HTMLDivElement>(null), railThumb = useRef<HTMLSpanElement>(null), navigating = useRef(false), previous = useRef<string[]>([]);
  const railPointer=useRef(false);
  const wheelBurst=useRef({delta:0,locked:false}),wheelTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
  const resetWheel=useCallback(()=>{if(wheelTimer.current!==null)clearTimeout(wheelTimer.current);wheelTimer.current=null;wheelBurst.current={delta:0,locked:false};},[]);
  const scrollToWidget=useCallback((target:number,animate:boolean)=>{
    const element=viewport.current;if(!element)return;
    element.scrollTo({top:target,behavior:animate&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches?'smooth':'instant'});
  },[]);
  useEffect(()=>resetWheel,[resetWheel]);
  const moveRail = useCallback((position:number,count:number) => {
    const thumb=railThumb.current;
    if(!thumb?.parentElement)return;
    const fraction=count>1 ? Math.max(0,Math.min(1,position/(count-1))) : 0;
    thumb.style.transform=`translateY(${fraction*(thumb.parentElement.clientHeight-thumb.offsetHeight)}px)`;
  },[]);
  const [attempt,setAttempt] = useState(0);
  const [instant,setInstant] = useState(false);
  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const saved = parseWidgetStack(localStorage.getItem(key));
        if (saved) { if(alive){setConfig(saved);setError("");} return; }
        const legacy = localStorage.getItem(`eo:home-tracker-stack:${cacheScope}`);
        const initial = initialWidgetStack(parseStackIds(legacy) !== null ? [] : await environment.trackerList(),legacy);
        if(!alive)return;
        localStorage.setItem(key,JSON.stringify(initial));setConfig(initial);setError("");
      } catch(reason) { if(alive) {setConfig(emptyWidgetStack());setError(reason instanceof Error ? reason.message : String(reason));} }
    })();
    return () => {alive=false;};
  // Data refreshes must not reset the selected widget or a live edit.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[key,cacheScope,attempt]);
  const commit = useCallback((next: WidgetStackConfig) => {
    setConfig(next);
    try {localStorage.setItem(key,JSON.stringify(next));setError("");}
    catch {setError(english ? "Could not save this stack on this device." : "无法在当前设备保存叠放配置。");}
  },[key,english]);
  useEffect(() => {
    const changed = (event:StorageEvent) => {
      if(event.key !== key)return;const next=parseWidgetStack(event.newValue);if(!next)return;
      navigating.current=true;
      const index=Math.max(0,next.widgets.findIndex(widget => widget.id === next.activeId));
      if(viewport.current)viewport.current.scrollTop=index*viewport.current.clientHeight;
      moveRail(index,next.widgets.length);
      setConfig(next);requestAnimationFrame(() => {navigating.current=false;});
    };
    window.addEventListener("storage",changed);return () => window.removeEventListener("storage",changed);
  },[key,moveRail]);
  const widgets = config?.widgets, ids = useMemo(() => widgets?.map(widget => widget.id) ?? [],[widgets]), active = Math.max(0,ids.indexOf(config?.activeId ?? ""));
  const order = ids.join("|"), hasWidgets = Boolean(widgets?.length);
  useLayoutEffect(() => {
    if(!viewport.current || !widgets?.length)return;
    if(previous.current.join("|") !== order) {
      resetWheel();
      navigating.current=true;viewport.current.scrollTop=active * viewport.current.clientHeight;previous.current=ids;
      moveRail(active,ids.length);
      const frame=requestAnimationFrame(() => {navigating.current=false;});return () => cancelAnimationFrame(frame);
    }
  },[order,active,ids,widgets,moveRail,resetWheel]);
  const alignViewport = useEffectEvent(() => {
    const element=viewport.current;
    if(!element?.clientHeight)return;
    navigating.current=true;element.scrollTop=active*element.clientHeight;
    moveRail(active,ids.length);
    requestAnimationFrame(() => {navigating.current=false;});
  });
  useEffect(() => {
    if(!viewport.current)return;
    const element=viewport.current;
    const resize=new ResizeObserver(() => alignViewport());
    resize.observe(element);return () => resize.disconnect();
  },[hasWidgets]);
  function select(index:number, animate:boolean) {
    if(!viewport.current || !widgets?.[index] || !config)return;
    resetWheel();setInstant(!animate);
    if(!animate)moveRail(index,widgets.length);
    scrollToWidget(index*viewport.current.clientHeight,animate);
    if(!animate)commit({...config,activeId:widgets[index].id});
  }
  useEffect(()=>{
    const element=viewport.current;if(!element)return;
    const wheel=(event:WheelEvent)=>{
      if(event.ctrlKey||Math.abs(event.deltaX)>Math.abs(event.deltaY)||!event.deltaY||element.children.length<2)return;
      const nested=event.target instanceof Element?event.target.closest<HTMLElement>(`.${styles.status}`):null;
      if(nested&&nested.scrollHeight>nested.clientHeight&&(event.deltaY<0?nested.scrollTop>0:nested.scrollTop+nested.clientHeight<nested.scrollHeight))return;
      event.preventDefault();
      if(wheelTimer.current!==null)clearTimeout(wheelTimer.current);
      // Treat the inertial wheel tail as part of the same gesture, not more page turns.
      wheelTimer.current=setTimeout(resetWheel,200);
      const burst=wheelBurst.current;if(burst.locked)return;
      burst.delta+=event.deltaY*(event.deltaMode===1?16:event.deltaMode===2?element.clientHeight:1);
      if(Math.abs(burst.delta)<18)return;
      burst.locked=true;
      const index=Math.round(element.scrollTop/element.clientHeight);
      const next=Math.max(0,Math.min(element.children.length-1,index+Math.sign(burst.delta)));
      scrollToWidget(next*element.clientHeight,true);
    };
    element.addEventListener('wheel',wheel,{passive:false});
    return()=>{element.removeEventListener('wheel',wheel);resetWheel();};
  },[hasWidgets,scrollToWidget,resetWheel]);
  return <section className={styles.stack} aria-label={english ? "Personal Widget Stack" : "日常小组件叠放"}>
    {error && <ErrorNotice>{error}<button type="button" className="text-button" onClick={() => setAttempt(value => value+1)}>{english ? "Retry" : "重试"}</button></ErrorNotice>}
    {!config ? <p role="status">{english ? "Loading your widgets…" : "正在读取小组件…"}</p> : widgets?.length ? <div className={styles.deck} data-instant={instant}>
      <div className={styles.viewport} ref={viewport} data-pull-refresh-disabled onPointerDown={event => {resetWheel();setInstant(false);stopHold();holdClick.current=false;if(!event.isPrimary||event.button!==0||!spectrumHome(event.currentTarget)||!holdFace(event.target as Element))return;holdOrigin.current={x:event.clientX,y:event.clientY};holdTimer.current=setTimeout(()=>{holdClick.current=true;stopHold();setEditing(true);},500);}}
      onPointerMove={event=>{if(holdOrigin.current&&Math.hypot(event.clientX-holdOrigin.current.x,event.clientY-holdOrigin.current.y)>8)stopHold();}}
      onWheelCapture={stopHold} onPointerUp={stopHold} onPointerCancel={stopHold} onPointerLeave={stopHold} onLostPointerCapture={stopHold}
      onContextMenu={event=>{if(spectrumHome(event.currentTarget)&&holdFace(event.target as Element))event.preventDefault();}}
      onClickCapture={event=>{if(holdClick.current&&event.detail!==0){holdClick.current=false;event.preventDefault();event.stopPropagation();}}} onTouchStart={() => {resetWheel();setInstant(false);}} onScroll={event => {
        stopHold();
        if(navigating.current || !config)return;
        const position=event.currentTarget.scrollTop/event.currentTarget.clientHeight;
        moveRail(position,widgets.length);
        for(const [index,card] of Array.from(event.currentTarget.children).entries())(card as HTMLElement).style.opacity=String(1-Math.min(.24,Math.abs(index-position)*.24));
        const index=Math.max(0,Math.min(widgets.length-1,Math.round(position)));
        if(widgets[index].id !== config.activeId)commit({...config,activeId:widgets[index].id});
      }} onKeyDown={event => {if(event.target !== event.currentTarget)return;if(event.key === "ArrowDown" || event.key === "ArrowUp"){event.preventDefault();select(Math.max(0,Math.min(widgets.length-1,active+(event.key === "ArrowDown"?1:-1))),false);}}} tabIndex={0} aria-label={english ? "Swipe up or down to change widgets" : "上下滑动切换组件"}>
        {widgets.map((widget,index) => {const Card=widgetDefinition(widget.type).Card;return <article className={styles.card} data-widget-type={widget.type} data-active={index === active} key={widget.id} inert={index !== active} aria-label={`${english ? widgetDefinition(widget.type).en : widgetDefinition(widget.type).zh} ${index+1}/${widgets.length}`}><Card key={JSON.stringify(widget)} widget={widget}/></article>;})}
      </div>
      <button type="button" className={styles.menu} aria-label={english ? "Edit Personal Widget Stack" : "编辑日常小组件叠放"} title={english ? "Edit widgets" : "编辑小组件"} aria-haspopup="dialog" onClick={() => setEditing(true)}><MoreH size={18} weight="Filled" aria-hidden="true"/></button>
      {widgets.length>1 && <div className={styles.pageDots} role="status" aria-label={english?`${active+1} of ${widgets.length}`:`第 ${active+1} 页，共 ${widgets.length} 页`}>{widgets.map((widget,index)=><span key={widget.id} data-active={index===active} aria-hidden="true"/>)}</div>}
      <div className={styles.pagination}>
        <div className={styles.rail}>
          <span className={styles.railTrack} aria-hidden="true"><span ref={railThumb} className={styles.railThumb}/></span>
          <input type="range" className={styles.railInput} min={1} max={widgets.length} step={1} value={active+1} disabled={widgets.length === 1} aria-label={english ? "Choose widget" : "选择小组件"} aria-orientation="vertical" aria-valuetext={english ? `${active+1} of ${widgets.length}` : `第 ${active+1} 个，共 ${widgets.length} 个`} onPointerDown={() => {railPointer.current=true;}} onPointerUp={() => {railPointer.current=false;}} onBlur={() => {railPointer.current=false;}} onChange={event => select(Number(event.target.value)-1,railPointer.current)}/>
        </div>
        <span className={styles.pageCount} aria-hidden="true">{String(active+1).padStart(2,"0")} / {String(widgets.length).padStart(2,"0")}</span>
      </div>
    </div> : <button type="button" className={styles.empty} onClick={() => setEditing(true)}>{english ? "Add a widget. Make this space yours." : "添加小组件，放下你关心的日常。"}</button>}
    {editing && config && <WidgetStackEditor config={config} onChange={commit} onClose={() => setEditing(false)}/>}
  </section>;
}
