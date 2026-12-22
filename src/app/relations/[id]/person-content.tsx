"use client";
import {PageTitle,PageNavigationActions} from "@/components/page-navigation-heading";
import {NoteTextarea} from "@/components/note-textarea";
import { Disclosure } from "@/components/disclosure";
import {useRelationsData} from "@/components/relations-data-context";
import {useFormPreview,FormPreviewNotice} from "@/components/form-preview";
import { ErrorNotice } from "@/components/error-notice";
import { useServerDataState, useDataRefresh } from "@/components/use-data-refresh";
import { useUiCopyScope } from "@/components/ui-copy-scope";
import { showActionToast } from "@/components/action-toast";


import { useState,useEffect,useRef,type FormEvent } from "react";
import { currentLocalDate,dateTimePayload,DateTimeField } from "@/components/date-time-field";
import { FormSheet } from "@/components/form-sheet";
import { Icon } from "@/components/icons";
import { useLocale } from "@/components/locale-controller";
import { giftPriceSummary,minorFromDecimal,personOpenAdvances } from "@/lib/relations";
import { relationLabelSuggestions,relationPersonDisplayName } from "@/lib/relation-people-view";
import type { PersonMemoryNote,RelationBalance,RelationEvent,RelationEventFlow,RelationPerson,RelationPersonSummary } from "@/lib/types";
import { RelationEventEditor } from "../relation-event-editor";
import { RelationPersonEditor } from "../relation-person-editor";
import exchangeStyles from "../relation-event-editor.module.css";

type Detail={person:RelationPerson;balance:RelationBalance;latestEvent:RelationEvent|null;lastMetAt:string|null;lastMetHasExplicitTime:boolean|null;events:RelationEvent[];memoryNotes:PersonMemoryNote[]};
const money=(value:number)=>`${value>=0?"+":"−"}¥${(Math.abs(value)/100).toFixed(2)}`;
const moneyPlain=(value:number)=>`¥${(value/100).toFixed(2)}`;
function giftAmountLabel(complete:boolean,multiple:boolean,english:boolean){
  if(multiple)return complete?(english?"Per person":"每人"):(english?"Known per person":"每人已知");
  return complete?(english?"Total":"合计"):(english?"Known amount":"已知金额");
}
const labels:Record<string,string>={expense:"Expense",gift:"Gift",repayment:"Repayment",favor:"Favor",interaction:"Interaction",advance:"advanced for",treat:"treated",repayment_flow:"repaid",favor_flow:"helped",gift_flow:"gave"};
const closenessLabels:Record<number,string>={5:"Very close",4:"Close",3:"Regular",2:"Distant",1:"Very distant"};
function dateLabel(event:RelationEvent){const date=new Date(event.occurredAt);return event.occurredHasExplicitTime?date.toLocaleString():date.toLocaleDateString();}

function SettleEditor({flow,outstanding,onBusy,onSaved}:{flow:RelationEventFlow;outstanding:number;onBusy:(value:boolean)=>void;onSaved:()=>void}){
  const {read}=useRelationsData();const previewOnly=useFormPreview();
  const[amount,setAmount]=useState((outstanding/100).toFixed(2)),[date,setDate]=useState({date:currentLocalDate(),time:""}),[note,setNote]=useState(""),[error,setError]=useState("");
  async function submit(event:FormEvent){event.preventDefault();if(previewOnly)return;onBusy(true);setError("");try{const when=dateTimePayload(date),response=await read(`/api/relations/flows/${flow.id}/settle`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({amountMinor:minorFromDecimal(amount),occurredAt:when.value,occurredHasExplicitTime:when.hasExplicitTime,note:note||null})});if(!response.ok)throw new Error((await response.json()).error);onSaved();}catch(reason){setError(reason instanceof Error?reason.message:"Could not record repayment");}finally{onBusy(false);}}
  return <form onSubmit={submit}>{previewOnly&&<FormPreviewNotice/>}<div className="form-grid"><label className="field"><span>Amount · CNY</span><input required inputMode="decimal" value={amount} onChange={event=>setAmount(event.target.value)}/></label><div className="wide"><DateTimeField label="Date" value={date} onChange={setDate}/></div><label className="field wide"><span>Note</span><NoteTextarea value={note} onChange={event=>setNote(event.target.value)}/></label></div>{error&&<ErrorNotice>{error}</ErrorNotice>}</form>;
}

export function RelationPersonContent({initial,people,navigate,displayPhoto,focusEventId}:{initial:Detail;displayPhoto?:string;people:RelationPersonSummary[];navigate:(path:string)=>void;focusEventId?:number}){
  const {english}=useLocale();
  const {read}=useRelationsData();const previewOnly=useFormPreview();
  useDataRefresh("/relations", () => load());
 const copyScope=useUiCopyScope<HTMLDivElement>();

  const[data,setData]=useServerDataState(initial),[panel,setPanel]=useState<"profile"|"event"|"note"|"settle"|null>(null),[editing,setEditing]=useState<RelationEvent>(),[settling,setSettling]=useState<{flow:RelationEventFlow;outstanding:number}>(),[busy,setBusy]=useState(false),[note,setNote]=useState("");
  const [focusedEvent,setFocusedEvent]=useState<RelationEvent|null>(null),[focusMissing,setFocusMissing]=useState(false),lastFocused=useRef<number|null>(null);
  useEffect(()=>{if(!focusEventId||data.events.some(e=>e.id===focusEventId))return;let active=true;void read("/api/relations/events/"+focusEventId).then(async response=>response.ok?await response.json() as RelationEvent:null).then(event=>{if(!active)return;if(event&&event.parties.some(p=>p.personId===data.person.id)){setFocusedEvent(event);setFocusMissing(false);}else setFocusMissing(true);}).catch(()=>{if(active)setFocusMissing(true);});return()=>{active=false;};},[focusEventId,data.events,data.person.id,read]);
  const visibleEvents=focusedEvent&&focusedEvent.id===focusEventId&&!data.events.some(e=>e.id===focusedEvent.id)?[...data.events,focusedEvent]:data.events;
  useEffect(()=>{if(!focusEventId||lastFocused.current===focusEventId||!visibleEvents.some(e=>e.id===focusEventId))return;let frame=requestAnimationFrame(()=>{const node=document.getElementById("relation-event-"+focusEventId);if(node){lastFocused.current=focusEventId;node.scrollIntoView({block:"center",behavior:"auto"});node.focus({preventScroll:true});}});return()=>cancelAnimationFrame(frame);},[focusEventId,visibleEvents]);
  async function load(){const response=await read(`/api/relations/people/${data.person.id}`);if(response.ok)setData(await response.json());}
  function openEvent(event?:RelationEvent){setEditing(event);setPanel("event");}
  async function removeEvent(id:number){if(previewOnly)return;if(!confirm("Delete this exchange?"))return;const response=await read(`/api/relations/events/${id}`,{method:"DELETE"});if(response.ok){showActionToast("Exchange deleted","deleted");void load();}}
  async function addNote(){if(previewOnly)return;setBusy(true);const response=await read(`/api/relations/people/${data.person.id}/notes`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({content:note})});setBusy(false);if(response.ok){setNote("");setPanel(null);void load();}}
  async function archive(){if(previewOnly)return;if(!confirm(`Archive ${data.person.name}?`))return;const response=await read(`/api/relations/people/${data.person.id}`,{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({archivedAt:new Date().toISOString()})});if(response.ok){showActionToast("Person archived","deleted");navigate("/relations");}}
  const openAdvances=personOpenAdvances(data.events,data.person.id);
  const displayName=relationPersonDisplayName(data.person),relationshipSuggestions=relationLabelSuggestions(people);

  return <div ref={copyScope} className="page relation-detail-page"><header className="relation-profile-head"><div className="relation-profile-title"><span className="relation-avatar large">{data.person.photoPath?<span style={{backgroundImage:`url(${displayPhoto??data.person.photoPath})`}}/>:<strong>{displayName.slice(0,1)}</strong>}</span><div>{data.person.relationLabel&&<span className="relation-profile-label user-content">{data.person.relationLabel}</span>}<PageTitle className="user-content">{displayName}</PageTitle>{data.person.nickname&&<p className="user-content">{data.person.name}</p>}<div className="relation-profile-tags"><span data-status={data.person.relationshipStatus}>{data.person.relationshipStatus==="active"?"Current relationship":"Ended"}</span><span>{data.person.closenessRank?closenessLabels[data.person.closenessRank]:"Closeness not set"}</span></div></div></div><PageNavigationActions><div className="page-actions"><button className="button secondary" onClick={()=>setPanel("profile")}><Icon name="edit"/>Profile</button><button className="button primary" onClick={()=>openEvent()}><Icon name="plus"/>Exchange</button></div></PageNavigationActions></header>
  <section className="relation-summary" data-settlement={data.balance.settlementMinor!==0}><article><span>Social balance</span><strong>{money(data.balance.socialMinor)}</strong><p>Treats, gifts and valued favors. Kept separate from debt.</p></article>{data.balance.settlementMinor!==0&&<article className="relation-settlement-alert"><span>{data.balance.settlementMinor>0?"To collect":"To repay"}</span><strong>{money(data.balance.settlementMinor)}</strong><p>Outstanding advances and repayments that still need attention.</p></article>}</section>
  {openAdvances.length>0&&<section className="relation-open-advances"><span className="eyebrow">OPEN ADVANCES</span>{openAdvances.map(({flow,outstanding})=><article key={flow.id}><span>Outstanding {moneyPlain(outstanding)}</span><button className="button secondary compact" onClick={()=>{setSettling({flow,outstanding});setPanel("settle")}}>Record repayment</button></article>)}</section>}
  <section className="relation-profile-facts">{data.person.birthday&&<div><span>Birthday</span><p>{data.person.birthday}</p></div>}{data.person.likes&&<div><span>Likes</span><p>{data.person.likes}</p></div>}{data.person.avoid&&<div><span>Avoid</span><p>{data.person.avoid}</p></div>}{data.person.note&&<div><span>Notes</span><p>{data.person.note}</p></div>}</section>
  <section className="relation-section"><div className="section-heading"><div><span className="eyebrow">HISTORY</span><h2>Timeline</h2><p>Each group activity appears once.</p></div></div>{focusMissing&&focusEventId&&<ErrorNotice>{english?"This exchange is not available.":"这条往来暂不可用。"}</ErrorNotice>}{visibleEvents.length?<div className="relation-timeline">{visibleEvents.map(event=>{const self=event.parties.find(party=>party.partyType==="self"),person=event.parties.find(party=>party.personId===data.person.id),relevant=event.flows.filter(flow=>self&&person&&((flow.fromPartyId===self.id&&flow.toPartyId===person.id)||(flow.fromPartyId===person.id&&flow.toPartyId===self.id)));const gift=event.giftDirection?giftPriceSummary(event.items):null;return <article key={event.id} id={"relation-event-"+event.id} tabIndex={-1}><div className="relation-time"><time>{dateLabel(event)}</time><span>{event.giftDirection==="out"?(english?"Gift given":"送出礼物"):event.giftDirection==="in"?(english?"Gift received":"收到礼物"):labels[event.eventType]}</span></div><div className="relation-event-card"><div><h3>{event.title}</h3>{event.totalAmountMinor!==null&&<span className="relation-event-total"><small>Total</small><b>{moneyPlain(event.totalAmountMinor)}</b></span>}</div>{event.note&&<p>{event.note}</p>}{gift ? <Disclosure title={english?"Gift items":"礼物明细"} trailing={gift.total!==null?<span>{giftAmountLabel(gift.complete,event.parties.length>2,english)} {moneyPlain(gift.total)}</span>:undefined}>
    <div className={exchangeStyles.giftHistory}><ul>{event.items.map(item=><li key={item.id}><span className="user-content">{item.label}</span><b>{item.amountMinor===null?"—":moneyPlain(item.amountMinor)}</b></li>)}</ul></div>
  </Disclosure> : <Disclosure title={<>Amounts and flows</>}>{event.eventType==="expense"&&<dl>{event.parties.map(party=>{const relatedPerson=people.find(item=>item.id===party.personId);return <div key={party.id}><dt>{party.partyType==="self"?"Me":relatedPerson?relationPersonDisplayName(relatedPerson):`#${party.personId}`}</dt><dd>Share {moneyPlain(party.shareAmountMinor!)} · Paid {moneyPlain(party.paidAmountMinor!)}</dd></div>})}</dl>}{event.items.length>0&&<ul>{event.items.map(item=><li key={item.id}>{item.label}<b>{moneyPlain(item.amountMinor ?? 0)}</b></li>)}</ul>}<ul>{relevant.map(flow=><li key={flow.id}>{flow.fromPartyId===self?.id?"Me":displayName} {labels[flow.flowType]??flow.flowType} {flow.toPartyId===self?.id?"me":displayName}<b>{moneyPlain(flow.amountMinor)}</b></li>)}</ul></Disclosure>}<div className="relation-event-actions"><button onClick={()=>openEvent(event)}><Icon name="edit"/>Edit</button><button className="danger" disabled={previewOnly} onClick={()=>void removeEvent(event.id)} data-delete="inline"><Icon name="trash"/>Delete</button></div></div></article>})}</div>:<p className="project-empty-line">No exchanges yet.</p>}</section>
  <section className="relation-section"><div className="section-heading"><div><span className="eyebrow">MEMORY</span><h2>Notes</h2><p>Small details worth remembering.</p></div><button className="text-button" onClick={()=>setPanel("note")}><Icon name="plus"/>Add note</button></div><div className="relation-note-list">{data.memoryNotes.map(item=><article key={item.id}><p>{item.content}</p><time>{new Date(item.createdAt).toLocaleDateString()}</time></article>)}</div></section>
  <button className="text-button danger relation-archive" disabled={previewOnly} onClick={()=>void archive()}>Archive person</button>
  {panel==="profile"&&<FormSheet title="Edit profile" onClose={()=>setPanel(null)} submitLabel="Save profile" busy={busy} submitDisabled={previewOnly}><RelationPersonEditor editing={data.person} relationshipSuggestions={relationshipSuggestions} onBusy={setBusy} onSaved={()=>{setPanel(null);void load();}}/></FormSheet>}
  {panel==="event"&&<FormSheet title={editing?"Edit exchange":"Record an exchange"} onClose={()=>{setPanel(null);setEditing(undefined)}} submitLabel={editing?"Save changes":"Save exchange"} busy={busy} submitDisabled={previewOnly}><RelationEventEditor people={people} editing={editing} initialPersonId={data.person.id} onBusy={setBusy} onSaved={()=>{setPanel(null);setEditing(undefined);void load();}}/></FormSheet>}
  {panel==="note"&&<FormSheet title="Memory note" onClose={()=>setPanel(null)} submitLabel="Save note" busy={busy} submitDisabled={previewOnly}><form onSubmit={event=>{event.preventDefault();if(previewOnly)return;void addNote()}}>{previewOnly&&<FormPreviewNotice/>}<label className="field"><span>What should you remember?</span><textarea required rows={6} value={note} onChange={event=>setNote(event.target.value)}/></label></form></FormSheet>}
  {panel==="settle"&&settling&&<FormSheet title="Record repayment" onClose={()=>setPanel(null)} submitLabel="Save repayment" busy={busy} submitDisabled={previewOnly}><SettleEditor {...settling} onBusy={setBusy} onSaved={()=>{setPanel(null);setSettling(undefined);void load();}}/></FormSheet>}</div>;
}
