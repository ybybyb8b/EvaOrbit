"use client";
import { Disclosure } from "@/components/disclosure";
import { ErrorNotice } from "@/components/error-notice";
import { useUiCopyScope } from "@/components/ui-copy-scope";
import { ChoiceSelect } from "@/components/choice-select";
import { SearchableSelect } from "@/components/searchable-select";
import { ToastNotice } from "@/components/action-toast";
import { calendarColorPresets } from "@/lib/calendar-colors";
import colorStyles from "./source-colors.module.css";

import { useCallback,useEffect,useRef,useState,useSyncExternalStore } from "react";
import {getEventKitSyncProgress,subscribeEventKitSyncProgress,eventKitSyncProgressText} from "@/lib/eventkit-sync-progress";
import { eventKitSupported,getNativeHostInfo,hostSupports,nativeCall } from "@/lib/native-bridge";
import { eventKitSyncDiagnosticText,synchronizeEventKitScopes,type EventKitModes,type EventKitReminderDomain,type EventKitReminderRoutes,type EventKitSource,type EventKitStatus,type EventKitSyncMode,type EventKitSyncScope } from "@/lib/eventkit-sync";
import { eventKitLastSyncKey as lastKey,eventKitConfigChanged,eventKitSyncFinished,loadEventKitAccountPreferences,saveEventKitAccountPreferences,eventKitPreferenceNotice } from "@/lib/eventkit-auto-sync";

const domains:Array<[EventKitReminderDomain,string]>=[["tasks","Tasks"],["cats","Cats"],["cat_household","Cats · Household"],["trackers","Trackers"],["health","Health"],["subscriptions","Subscriptions"]];
type Kind="calendar"|"reminder";
type SyncFeedback={error?:string;diagnostic?:string;lastSync?:string};
export function AppleIntegrationSection({readOnly=false}:{readOnly?:boolean}={}){
 const copyScope=useUiCopyScope<HTMLElement>();const[status,setStatus]=useState<EventKitStatus|null>(null),[modes,setModes]=useState<EventKitModes>({}),[routes,setRoutes]=useState<EventKitReminderRoutes>({}),[busy,setBusy]=useState(false),[message,setMessage]=useState(""),[error,setError]=useState(""),[lastSync,setLastSync]=useState<string|null>(null),[diagnostic,setDiagnostic]=useState(""),[preferenceNotice,setPreferenceNotice]=useState("");
 const syncingRef=useRef(false),[syncing,setSyncing]=useState<EventKitSyncScope|null>(null),[feedback,setFeedback]=useState<Partial<Record<Kind,SyncFeedback>>>({});
 const [colors,setColors]=useState<Record<string,string>>({});
 const [preferenceError,setPreferenceError]=useState("");
 const progress=useSyncExternalStore(subscribeEventKitSyncProgress,getEventKitSyncProgress,()=>null);
  const refresh=useCallback(async()=>{try{const info=await getNativeHostInfo();if(!(readOnly?hostSupports(info,"eventkit.getStatus"):eventKitSupported(info))){setStatus(null);return;}const nextStatus=await nativeCall<EventKitStatus>("eventkit.getStatus");setStatus(nextStatus);if(readOnly)return;const restored=await loadEventKitAccountPreferences(nextStatus);setModes(restored.modes);setRoutes(restored.routes);setColors(restored.colors??{});setPreferenceNotice(eventKitPreferenceNotice());setLastSync(localStorage.getItem(lastKey));}catch(cause){setError(cause instanceof Error?cause.message:"同步偏好读取失败");}},[readOnly]);
  const sync=useCallback(async(scope:EventKitSyncScope)=>{
    if(!status||readOnly||syncingRef.current)return;
    syncingRef.current=true;setBusy(true);setSyncing(scope);setError("");setMessage("");setDiagnostic("");
    try{
      const restored=await loadEventKitAccountPreferences(status);
      const result=await synchronizeEventKitScopes(status,restored.modes,restored.routes,false,scope,(kind,outcome)=>{
        setFeedback(previous=>({...previous,[kind]:{error:outcome?.error??outcome?.result?.recoveryErrors?.join("；"),diagnostic:outcome?.result?eventKitSyncDiagnosticText(outcome.result):"",lastSync:outcome?.result?.lastSync??previous[kind]?.lastSync}}));
      },setSyncing);
      if(scope==="all"&&Object.keys(result.scopeOutcomes??{}).length&&Object.values(result.scopeOutcomes??{}).every(outcome=>outcome.state==="complete")){localStorage.setItem(lastKey,result.lastSync);setLastSync(result.lastSync);}
    }catch(cause){setError(cause instanceof Error?cause.message:"同步失败");
    }finally{syncingRef.current=false;setSyncing(null);setBusy(false);}
  },[status,readOnly]);
  useEffect(()=>{const initial=window.setTimeout(()=>void refresh(),0),ready=()=>{if(document.visibilityState!=="hidden")void refresh();},finished=(event:Event)=>{const detail=(event as CustomEvent).detail;if(detail?.error)setError(detail.error);else{setError("");if(detail?.result){setDiagnostic(eventKitSyncDiagnosticText(detail.result));if(detail.result.scopeOutcomes)setFeedback(previous=>({...previous,...Object.fromEntries(Object.entries(detail.result.scopeOutcomes as NonNullable<import("@/lib/eventkit-sync").EventKitSyncResult["scopeOutcomes"]>).map(([kind,outcome])=>[kind,{error:outcome.error??outcome.result?.recoveryErrors?.join("；"),diagnostic:outcome.result?eventKitSyncDiagnosticText(outcome.result):"",lastSync:outcome.result?.lastSync??previous[kind as Kind]?.lastSync}]))}));}setLastSync(localStorage.getItem(lastKey));}};window.addEventListener("evaorbit:native-ready",ready);window.addEventListener("evaorbit:native-active",ready);document.addEventListener("visibilitychange",ready);window.addEventListener(eventKitSyncFinished,finished);return()=>{window.clearTimeout(initial);window.removeEventListener("evaorbit:native-ready",ready);window.removeEventListener("evaorbit:native-active",ready);document.removeEventListener("visibilitychange",ready);window.removeEventListener(eventKitSyncFinished,finished);};},[refresh]);
  useEffect(()=>{if(!readOnly)window.dispatchEvent(new Event(eventKitConfigChanged));},[modes,routes,status,readOnly]);
  async function save(nextModes:EventKitModes,nextRoutes:EventKitReminderRoutes,changedSources:string[]=[],nextColors:Record<string,string|null>={}){if(!status||readOnly)return;setBusy(true);setPreferenceError("");try{const saved=await saveEventKitAccountPreferences(status,nextModes,nextRoutes,changedSources,nextColors);setModes(saved.modes);setRoutes(saved.routes);setColors(saved.colors??{});setPreferenceNotice(eventKitPreferenceNotice());}catch(cause){setPreferenceError(cause instanceof Error?cause.message:"同步偏好保存失败");}finally{setBusy(false);}}
  function setMode(kind:"calendar"|"reminder",source:EventKitSource,mode:EventKitSyncMode){const value=kind==="calendar"?mode==="off"?"off":"import":source.allowsContentModifications?mode:mode==="two_way"?"import":mode,next={...modes,[source.identifier]:value},nextRoutes=value==="two_way"?routes:Object.fromEntries(Object.entries(routes).filter(([,identifier])=>identifier!==source.identifier)) as EventKitReminderRoutes;void save(next,nextRoutes,[source.identifier]);}
  function setRoute(domain:EventKitReminderDomain,identifier:string){const nextRoutes={...routes,[domain]:identifier},nextModes={...modes},previous=routes[domain];if(previous&&!Object.values(nextRoutes).includes(previous)&&nextModes[previous]==="two_way")nextModes[previous]="off";if(identifier)nextModes[identifier]="two_way";void save(nextModes,nextRoutes,[previous,identifier].filter((id):id is string=>Boolean(id)));}
  async function request(kind:"calendar"|"reminder"){if(readOnly)return;setBusy(true);setError("");try{await nativeCall<EventKitStatus>("eventkit.requestAccess",{kind});await refresh();}catch(cause){setError(cause instanceof Error?cause.message:"权限请求失败");}finally{setBusy(false);}}
  if(!status)return <section ref={copyScope} className="apple-health-section"><h2>Apple 连接</h2><p className="apple-health-fallback">请在支持 EventKit 的 EvaOrbit iOS Host 中打开此页，以查看权限并选择同步来源。</p>{error && <><ErrorNotice>{error}</ErrorNotice><button className="button secondary" onClick={()=>void refresh()}>重试</button></>}</section>;
  if(readOnly)return <section ref={copyScope} className="apple-health-section eventkit-section"><div className="apple-health-heading"><h2>Apple Integration</h2><span className="status-pill">Native Host</span></div>{([ ["Calendar",status.calendarPermission,status.calendars], ["Reminders",status.reminderPermission,status.reminderLists] ] as const).map(([title,permission,sources])=><Disclosure key={title} className="settings-help" title={title} description={"Permission: " + permission.replaceAll("_"," ")} trailing={sources.length}><div className="apple-health-metrics eventkit-sources">{sources.map(source=><div className="eventkit-source" key={source.identifier}><div className="eventkit-source-copy"><strong>{source.title}</strong><span>{source.sourceTitle}</span></div></div>)}</div></Disclosure>)}</section>;
  return <section ref={copyScope} className="apple-health-section eventkit-section"><div className="apple-health-heading"><div><h2>Apple Integration</h2></div><span className="status-pill">Native Host</span></div>

    {preferenceError&&<ErrorNotice>{preferenceError}</ErrorNotice>}
    {progress&&eventKitSyncProgressText(progress)&&<p className="apple-health-fallback" role="status" aria-live="polite">{syncing&&progress.scope!==syncing?"Waiting for the current sync to finish. ":""}{eventKitSyncProgressText(progress)}</p>}
    {(["calendar","reminder"] as const).map(kind=>{
      const title=kind==="calendar"?"Calendar":"Reminders",items=kind==="calendar"?status.calendars:status.reminderLists,permission=kind==="calendar"?status.calendarPermission:status.reminderPermission;
      const selected=items.filter(source=>modes[source.identifier]&&modes[source.identifier]!=="off"),routeCount=kind==="reminder"?Object.values(routes).filter(Boolean).length:0,granted=["authorized","full_access"].includes(permission),current=feedback[kind];
      return <div className="eventkit-sync-group" key={kind}>
        <Permission title={title} permission={permission} disabled={busy} onRequest={()=>void request(kind)}/>
        <div className="apple-health-actions"><button className="button secondary" disabled={busy||!granted||(!selected.length&&!routeCount)} onClick={()=>void sync(kind)}>{syncing===kind?"Syncing…":`Sync ${title}`}</button><small>{current?.lastSync?`Last round ${new Date(current.lastSync).toLocaleString()}`:!selected.length&&!routeCount?"Choose sync sources to begin":"Ready to sync"}</small></div>
        {current?.error&&<ErrorNotice inline>{`${title}：${current.error}`}</ErrorNotice>}{current?.diagnostic&&<p className="apple-health-fallback" role="status">{current.diagnostic}</p>}
        <Disclosure className="eventkit-preferences" title={`${title} sync settings`} description={`${selected.length ? selected.map(source=>source.title).join(" · ") : "No sources selected"}${routeCount ? ` · ${routeCount} EO routes` : ""}`}>
          <Sources disabled={busy} kind={kind} items={items} modes={modes} colors={colors} onColor={(source,color)=>void save(modes,routes,[],{[source.identifier]:color||null})} onMode={(source,mode)=>setMode(kind,source,mode)}/>{kind==="reminder"&&<DomainRoutes disabled={busy} items={status.reminderLists} routes={routes} onRoute={setRoute}/>}
        </Disclosure>
      </div>;
    })}
    <Disclosure className="settings-help" title="同步规则与后台更新"><p>Off 只暂停同步并保留两侧数据。Calendar 从 2026-10-01 起只读 Apple 数据，EO 不会写入、修改或删除 Apple Event；Reminder routes 只把 EO domain 写入指定 List，不导入其中无 EO 关联的私人提醒。带明确时间的 Due 会创建普通到点通知。</p>    <p className="apple-health-fallback">已选来源会在启动、回到前台和 Apple 数据变化时自动同步；前台在线在每轮结束后等待 60 秒再补偿同步，无需停留在此页。标题包含“续火花”的 Reminder 不参与同步，已有数据保留。App 不运行时不保证即时同步。</p></Disclosure>
    {preferenceNotice&&<p className="apple-health-fallback" role="status">{preferenceNotice}</p>}{diagnostic&&<p className="apple-health-fallback" role="status">{diagnostic}</p>}{error&&<ErrorNotice>{error}</ErrorNotice>}{message&&<ToastNotice message={message} onShown={() => setMessage("")} />}<div className="apple-health-actions"><button className="button primary" disabled={busy} onClick={()=>void sync("all")}>{syncing?"Syncing…":"Sync all"}</button><small>{lastSync?`Last sync round ${new Date(lastSync).toLocaleString()}`:"No sync result yet"}</small></div>
  </section>;}
function Permission({title,permission,disabled,onRequest}:{title:string;permission:string;disabled:boolean;onRequest:()=>void}){const granted=["authorized","full_access"].includes(permission);return <div className="apple-health-heading"><div><h3>{title}</h3><p>Permission: {permission.replaceAll("_"," ")}</p></div>{!granted&&<button className="button secondary" disabled={disabled||permission==="denied"||permission==="restricted"} onClick={onRequest}>Request access</button>}</div>;}
function Sources({disabled,kind,items,modes,colors,onColor,onMode}:{
  disabled:boolean;kind:"calendar"|"reminder";items:EventKitSource[];modes:EventKitModes;
  colors:Record<string,string>;onColor:(source:EventKitSource,color:string)=>void;onMode:(source:EventKitSource,mode:EventKitSyncMode)=>void;
}) {
  return <div className="apple-health-metrics eventkit-sources">{items.map(source=><div className="eventkit-source" key={source.identifier}>
    <div className="eventkit-source-copy"><strong>{source.title}</strong><span>{source.sourceTitle} · {kind==="calendar"||!source.allowsContentModifications?"Read only":"Read/write"}</span></div>
    <div className={colorStyles.controls}>
      <ChoiceSelect disabled={disabled} aria-label={source.title+" sync mode"} value={modes[source.identifier]??"off"} onChange={event=>onMode(source,event.target.value as EventKitSyncMode)}>
        <option value="off">Off</option><option value="import">{kind==="reminder"?"Import all":"Import only"}</option>
        {kind==="reminder"&&source.allowsContentModifications&&<option value="two_way">EO route enabled</option>}
      </ChoiceSelect>
      {kind==="calendar"&&<label className={colorStyles.colorChoice}><span className={colorStyles.swatch} style={{backgroundColor:colors[source.identifier]??source.color??"#728a9a"}} aria-hidden="true"/>
        <ChoiceSelect size={1} disabled={disabled} aria-label={source.title+" timeline color"} value={colors[source.identifier]??""} onChange={event=>onColor(source,event.target.value)}>
          <option value="">Follow Apple color</option>
          {calendarColorPresets.map(preset=><option key={preset.value} value={preset.value}>{preset.label}</option>)}
          {colors[source.identifier]&&!calendarColorPresets.some(preset=>preset.value===colors[source.identifier])&&<option value={colors[source.identifier]}>Custom color</option>}
        </ChoiceSelect>
      </label>}
    </div>
  </div>)}</div>;
}
function DomainRoutes({disabled,items,routes,onRoute}:{disabled:boolean;items:EventKitSource[];routes:EventKitReminderRoutes;onRoute:(domain:EventKitReminderDomain,identifier:string)=>void}){const writable=items.filter(item=>item.allowsContentModifications);return <><div className="apple-health-heading"><div><h3>EO → Reminder List</h3><p>每个 EO domain 可独立选择目标 List；未选择则不写入 Apple。</p></div></div><div className="apple-health-metrics eventkit-sources">{domains.map(([domain,label])=><div className="eventkit-source" key={domain}><span className="eventkit-source-copy"><strong>{label}</strong><span>Timed Due · standard Apple alert</span></span>{writable.length > 10 ? <SearchableSelect disabled={disabled} label={`${label} Apple Reminder List`} value={routes[domain]??""} onValueChange={identifier=>onRoute(domain,identifier)} options={[{value:"",label:"Not routed"},...writable.map(source=>({value:source.identifier,label:source.title,detail:source.sourceTitle}))]} /> : <ChoiceSelect disabled={disabled} aria-label={`${label} Apple Reminder List`} value={routes[domain]??""} onChange={event=>onRoute(domain,event.target.value)}><option value="">Not routed</option>{writable.map(source=><option value={source.identifier} key={source.identifier}>{source.title} · {source.sourceTitle}</option>)}</ChoiceSelect>}</div>)}</div></>}
