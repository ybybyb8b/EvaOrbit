"use client";
import { confirmDestructive } from "@/components/destructive-confirmation";
import {PageTitle,PageNavigationActions,usePageTitleInNavigation} from "@/components/page-navigation-heading";
import {NoteTextarea} from "@/components/note-textarea";
import { Disclosure } from "@/components/disclosure";
import {RelationsLink,useRelationsData} from "@/components/relations-data-context";
import {birthdayDayHref,relationBirthdayLabel} from "@/lib/relation-birthday-days";
import type {RelationsPersonDetail} from "@/lib/relations-readonly";
import {useFormPreview,FormPreviewNotice} from "@/components/form-preview";
import { ErrorNotice } from "@/components/error-notice";
import { useServerDataState, useDataRefresh } from "@/components/use-data-refresh";
import { useUiCopyScope } from "@/components/ui-copy-scope";
import { showActionToast } from "@/components/action-toast";


import { useState,useEffect,useRef,useMemo,type FormEvent } from "react";
import { currentLocalDate,dateTimePayload,DateTimeField } from "@/components/date-time-field";
import { FormSheet } from "@/components/form-sheet";
import { Icon } from "@/components/icons";
import { relationPhotoStyle } from "@/lib/relation-photo-crop";
import { useLocale } from "@/components/locale-controller";
import { giftPriceSummary,minorFromDecimal,personOpenAdvances } from "@/lib/relations";
import { relationLabelSuggestions,relationPersonDisplayName } from "@/lib/relation-people-view";
import type { RelationEvent,RelationEventFlow,RelationPersonSummary } from "@/lib/types";
import { PersonCourtesies } from "../courtesy-items";
import { courtesyText } from "@/lib/relation-courtesies";
import { RelationEventEditor } from "../relation-event-editor";
import { RelationPersonEditor } from "../relation-person-editor";
import exchangeStyles from "../relation-event-editor.module.css";
import styles from "../relations-layout.module.css";


const money=(value:number)=>`${value===0?"":value>0?"+":"−"}¥${(Math.abs(value)/100).toFixed(2)}`;
const moneyPlain=(value:number)=>`¥${(value/100).toFixed(2)}`;
function giftAmountLabel(complete:boolean,multiple:boolean,english:boolean){
  if(multiple)return complete?(english?"Per person":"每人"):(english?"Known per person":"每人已知");
  return complete?(english?"Total":"合计"):(english?"Known amount":"已知金额");
}
const RECENT_HISTORY_COUNT=6;
const OLDER_HISTORY_BATCH=12;
const labels:Record<string,string>={expense:"Expense",gift:"Gift",repayment:"Repayment",favor:"Favor",interaction:"Interaction",advance:"advanced for",treat:"treated",repayment_flow:"repaid",favor_flow:"helped",gift_flow:"gave"};
function giftDirectionLabel(event:RelationEvent,relevant:RelationEventFlow[],selfId:number|undefined,english:boolean){
  const outgoing=relevant.some(flow=>flow.flowType==="gift"&&flow.fromPartyId===selfId);
  const incoming=relevant.some(flow=>flow.flowType==="gift"&&flow.toPartyId===selfId);
  if(event.giftDirection==="out"||(!event.giftDirection&&outgoing&&!incoming))return english?"Gift sent":"送出礼物";
  if(event.giftDirection==="in"||(!event.giftDirection&&incoming&&!outgoing))return english?"Gift received":"收到礼物";
  if(outgoing&&incoming)return english?"Gift exchange":"互赠礼物";
  return english?"Gift":"礼物";
}
function historyTime(event:RelationEvent){
  return Date.parse(event.giftTracked&&event.giftSentOn ? `${event.giftSentOn}T12:00:00` : event.occurredAt);
}
function dateLabel(event:RelationEvent){const date=new Date(event.occurredAt);return event.occurredHasExplicitTime?date.toLocaleString():date.toLocaleDateString();}

function SettleEditor({flow,outstanding,onBusy,onSaved}:{flow:RelationEventFlow;outstanding:number;onBusy:(value:boolean)=>void;onSaved:()=>void}){
  const {read}=useRelationsData();const previewOnly=useFormPreview();
  const[amount,setAmount]=useState((outstanding/100).toFixed(2)),[date,setDate]=useState({date:currentLocalDate(),time:""}),[note,setNote]=useState(""),[error,setError]=useState("");
  async function submit(event:FormEvent){event.preventDefault();if(previewOnly)return;onBusy(true);setError("");try{const when=dateTimePayload(date),response=await read(`/api/relations/flows/${flow.id}/settle`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({amountMinor:minorFromDecimal(amount),occurredAt:when.value,occurredHasExplicitTime:when.hasExplicitTime,note:note||null})});if(!response.ok)throw new Error((await response.json()).error);onSaved();}catch(reason){setError(reason instanceof Error?reason.message:"Could not record repayment");}finally{onBusy(false);}}
  return <form onSubmit={submit}>{previewOnly&&<FormPreviewNotice/>}<div className="form-grid"><label className="field"><span>Amount · CNY</span><input required inputMode="decimal" value={amount} onChange={event=>setAmount(event.target.value)}/></label><div className="wide"><DateTimeField label="Date" value={date} onChange={setDate}/></div><label className="field wide"><span>Note</span><NoteTextarea value={note} onChange={event=>setNote(event.target.value)}/></label></div>{error&&<ErrorNotice>{error}</ErrorNotice>}</form>;
}

export function RelationPersonContent({initial,people,navigate,displayPhoto,focusEventId}:{initial:RelationsPersonDetail;people:RelationPersonSummary[];navigate:(path:string)=>void;displayPhoto?:string;focusEventId?:number}){
  const {english}=useLocale();
  const titleInNavigation=usePageTitleInNavigation();
  const {read}=useRelationsData();const previewOnly=useFormPreview();
  useDataRefresh("/relations", () => load());
 const copyScope=useUiCopyScope<HTMLDivElement>();

  const[data,setData]=useServerDataState(initial),[panel,setPanel]=useState<"profile"|"event"|"note"|"settle"|null>(null),[editing,setEditing]=useState<RelationEvent>(),[settling,setSettling]=useState<{flow:RelationEventFlow;outstanding:number}>(),[busy,setBusy]=useState(false),[note,setNote]=useState("");
  const [focusedEvent,setFocusedEvent]=useState<RelationEvent|null>(null),[missingId,setMissingId]=useState<number|null>(null),lastFocused=useRef<number|null>(null);
  useEffect(()=>{if(!focusEventId||data.events.some(e=>e.id===focusEventId))return;let active=true;void read("/api/relations/events/"+focusEventId).then(async response=>response.ok?await response.json() as RelationEvent:null).then(event=>{if(!active)return;if(event&&event.parties.some(p=>p.personId===data.person.id)){setFocusedEvent(event);setMissingId(null);}else{setFocusedEvent(null);setMissingId(focusEventId);}}).catch(()=>{if(active)setMissingId(focusEventId);});return()=>{active=false;};},[focusEventId,data.events,data.person.id,read]);
  const focusMissing=missingId===focusEventId&&!data.events.some(e=>e.id===focusEventId);
  const visibleEvents=useMemo(()=>{
    if(!focusedEvent||focusedEvent.id!==focusEventId||focusMissing||
      !focusedEvent.parties.some(p=>p.personId===data.person.id)||data.events.some(e=>e.id===focusEventId))return data.events;
    return [...data.events,focusedEvent];
  },[focusedEvent,focusEventId,focusMissing,data.person.id,data.events]);
  useEffect(()=>{if(!focusEventId||lastFocused.current===focusEventId||!visibleEvents.some(e=>e.id===focusEventId))return;const frame=requestAnimationFrame(()=>{const node=document.getElementById("relation-event-"+focusEventId);if(node){lastFocused.current=focusEventId;node.scrollIntoView({block:"center",behavior:"auto"});node.focus({preventScroll:true});}});return()=>cancelAnimationFrame(frame);},[focusEventId,visibleEvents]);
  const loadRevision=useRef(0);
  useEffect(()=>()=>{loadRevision.current++},[data.person.id]);
  async function load(){
    const revision=++loadRevision.current;
    const response=await read(`/api/relations/people/${data.person.id}`);
    if(!response.ok)return;
    const next=await response.json() as RelationsPersonDetail;
    if(revision===loadRevision.current)setData(next);
  }
  function openEvent(event?:RelationEvent){setEditing(event);setPanel("event");}
  async function removeEvent(id:number){if(previewOnly)return;if(!(await confirmDestructive("Delete this exchange?")))return;const response=await read(`/api/relations/events/${id}`,{method:"DELETE"});if(response.ok){if(id===focusEventId)setFocusedEvent(null);showActionToast("Exchange deleted","deleted");void load();}}
  const [noteFailed,setNoteFailed]=useState(false);
  async function addNote(){
    if(previewOnly||busy)return;
    setBusy(true);
    setNoteFailed(false);
    try{
      const response=await read(`/api/relations/people/${data.person.id}/notes`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({content:note})});
      if(!response.ok){setNoteFailed(true);return;}
      setNote("");
      setPanel(null);
      void load();
    }catch{
      setNoteFailed(true);
    }finally{
      setBusy(false);
    }
  }
  async function archive(){if(previewOnly)return;if(!(await confirmDestructive(`Archive ${data.person.name}?`, "archive")))return;const response=await read(`/api/relations/people/${data.person.id}`,{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({archivedAt:new Date().toISOString()})});if(response.ok){showActionToast("Person archived","deleted");navigate("/relations");}}
  const openAdvances=personOpenAdvances(data.events,data.person.id);
  const displayName=relationPersonDisplayName(data.person),relationshipSuggestions=relationLabelSuggestions(people);

  const[historyLimit,setHistoryLimit]=useState(RECENT_HISTORY_COUNT);
  const trackedGifts=visibleEvents.filter(event=>event.giftTracked);
  const history=visibleEvents.filter(event=>!event.giftTracked||event.giftSentOn).sort((a,b)=>historyTime(b)-historyTime(a)||b.id-a.id);
  const focusIndex=history.findIndex(event=>event.id===focusEventId);
  const displayLimit=Math.max(historyLimit,focusIndex+1);
  const linkedBirthday=data.person.birthdayDayId&&data.birthdayDate?relationBirthdayLabel(data.birthdayDate,english):null;
  const birthday=linkedBirthday||data.person.birthday;
  const birthdayLines=birthday?.split(" · ").map(line=><span key={line}>{line}</span>);
  const hasProfileFacts=Boolean(data.person.likes||data.person.avoid||data.person.note);

  const pendingGifts=trackedGifts.filter(gift=>!gift.giftSentOn);
  function trackedGiftRow(gift:RelationEvent) {
      const subtotal=giftPriceSummary(gift.items);
      const actions=<div className="relation-event-actions"><button onClick={()=>openEvent(gift)}><Icon name="edit"/>Edit</button><button className="danger" disabled={previewOnly} onClick={()=>void removeEvent(gift.id)} data-delete="action"><Icon name="trash"/>Delete</button></div>;
      return <article key={gift.id} id={"relation-event-"+gift.id} tabIndex={-1}>
        <div className="relation-time">
          {gift.giftSentOn&&<time dateTime={gift.giftSentOn}>{gift.giftSentOn}</time>}
          <span className={gift.giftSentOn?styles.giftDirection:undefined}>{gift.giftSentOn?(english?"Gift sent":"送出礼物"):(english?"Not sent":"待送出")}</span>
        </div>
        <div className="relation-event-card">
          <div><h3 className="user-content">{gift.title}</h3>{subtotal.total!==null&&<span className="relation-event-total"><small>{giftAmountLabel(subtotal.complete,gift.parties.length>2,english)}</small><b>{moneyPlain(subtotal.total)}</b></span>}</div>
          {(gift.giftPurchasedOn||gift.giftDayId)&&<div className={exchangeStyles.giftFacts}>
            {gift.giftPurchasedOn&&<span>{english?"Purchased":"购买"} · <time dateTime={gift.giftPurchasedOn}>{gift.giftPurchasedOn}</time></span>}
            {gift.giftDayId&&<RelationsLink href={birthdayDayHref(gift.giftDayId)}>{english?"Birthday":"生日"}{gift.giftOccasionOn?` · ${gift.giftOccasionOn}`:""}</RelationsLink>}
          </div>}
          {gift.note&&<p>{gift.note}</p>}
          <Disclosure className={styles.timelineDetail} action={actions} title={english?"Gift items":"礼物明细"}>
            <div className={exchangeStyles.giftHistory}><ul>{gift.items.map(item=><li key={item.id}><span className="user-content">{item.label}</span><b>{item.amountMinor===null?"—":moneyPlain(item.amountMinor)}</b></li>)}</ul></div>
          </Disclosure>
        </div>
      </article>;
  }
  const giftsSection=pendingGifts.length>0&&<section aria-labelledby="pending-gifts-heading" className={`relation-section ${styles.gifts} ${styles.history}`}>
    <div className="section-heading"><h2 id="pending-gifts-heading">{english?"Pending gifts":"待送礼物"}</h2></div>
    <div className="relation-timeline">{pendingGifts.map(trackedGiftRow)}</div>
  </section>;

  return <div ref={copyScope} className={`page relation-detail-page ${styles.profile}`}><header className="relation-profile-head"><div className={styles.profileOverview}><div className="relation-profile-title"><span className="relation-avatar large" aria-hidden="true">{data.person.photoPath?<span style={{backgroundImage:`url(${displayPhoto??data.person.photoPath})`,backgroundPosition:relationPhotoStyle(data.person.photoCrop).objectPosition,transformOrigin:relationPhotoStyle(data.person.photoCrop).transformOrigin,transform:relationPhotoStyle(data.person.photoCrop).transform}}/>:<strong>{displayName.slice(0,1)}</strong>}</span><div>{data.person.relationLabel&&<span className="relation-profile-label user-content">{data.person.relationLabel}</span>}<PageTitle className="user-content">{displayName}</PageTitle>
    {titleInNavigation&&<p className={`${styles.profileName} user-content`} aria-hidden="true">{displayName}</p>}
    {data.person.nickname&&<p className="user-content">{data.person.name}</p>}
    {data.person.relationshipStatus==="ended"&&<div className="relation-profile-tags"><span data-status="ended">{english?"Ended":"已结束"}</span></div>}</div></div>
    {birthday&&<div className={styles.profileBirthday}><span>{english?"Birthday":"生日"}</span><p>{linkedBirthday&&data.person.birthdayDayId?<RelationsLink aria-label={birthday} href={birthdayDayHref(data.person.birthdayDayId)}>{birthdayLines}</RelationsLink>:birthdayLines}</p></div>}
  </div><PageNavigationActions><div className="page-actions"><button className="button secondary" onClick={()=>setPanel("profile")}><Icon name="edit"/>Profile</button><button className="button primary" onClick={()=>openEvent()}><Icon name="plus"/>Exchange</button></div></PageNavigationActions>
  {hasProfileFacts&&<div className="relation-profile-facts">
    {data.person.likes&&<div><span>Likes</span><p className="user-content">{data.person.likes}</p></div>}
    {data.person.avoid&&<div><span>Avoid</span><p className="user-content">{data.person.avoid}</p></div>}
    {data.person.note&&<div className={styles.profileMemo}><span>Notes</span><p className="user-content">{data.person.note}</p></div>}
  </div>}
  </header>
  <section className="relation-summary" data-settlement={data.balance.settlementMinor!==0}><article><span>Social balance</span><strong>{money(data.balance.socialMinor)}</strong> </article>{data.balance.settlementMinor!==0&&<article className="relation-settlement-alert"><span>{data.balance.settlementMinor>0?"To collect":"To repay"}</span><strong>{moneyPlain(Math.abs(data.balance.settlementMinor))}</strong> </article>}</section>
  <PersonCourtesies events={data.events} personId={data.person.id} name={displayName} english={english}/>
  {openAdvances.length>0&&<Disclosure className={styles.advances} title={english?"Open advances":"未结清垫款"} trailing={openAdvances.length}>
    <div className="relation-open-advances">{openAdvances.map(({flow,outstanding})=><article key={flow.id}><span>Outstanding {moneyPlain(outstanding)}</span><button className="button secondary compact" onClick={()=>{setSettling({flow,outstanding});setPanel("settle")}}>Record repayment</button></article>)}</div>
  </Disclosure>}
  {giftsSection}
  <section className={`relation-section ${styles.history}`}><div className="section-heading"><div><h2>Timeline</h2></div></div>{focusMissing&&focusEventId&&<ErrorNotice>{english?"This exchange is not available.":"这条往来暂不可用。"}</ErrorNotice>}{history.length?<><div className="relation-timeline" id="person-timeline">{history.slice(0,displayLimit).map(event=>{if(event.giftTracked)return trackedGiftRow(event);const self=event.parties.find(party=>party.partyType==="self"),person=event.parties.find(party=>party.personId===data.person.id),relevant=event.flows.filter(flow=>self&&person&&((flow.fromPartyId===self.id&&flow.toPartyId===person.id)||(flow.fromPartyId===person.id&&flow.toPartyId===self.id)));const gift=event.giftDirection?giftPriceSummary(event.items):null;const total=gift?.total??event.totalAmountMinor;const actions=<div className="relation-event-actions"><button onClick={()=>openEvent(event)}><Icon name="edit"/>Edit</button><button className="danger" disabled={previewOnly} onClick={()=>void removeEvent(event.id)} data-delete="action"><Icon name="trash"/>Delete</button></div>;return <article key={event.id} id={"relation-event-"+event.id} tabIndex={-1}><div className="relation-time"><time>{dateLabel(event)}</time><span className={event.eventType==="gift"?styles.giftDirection:undefined}>{event.eventType==="gift"?giftDirectionLabel(event,relevant,self?.id,english):event.eventType==="interaction"&&event.isInPerson?(english?"Meetup":"见面"):labels[event.eventType]}</span></div><div className="relation-event-card"><div><h3 className="user-content">{event.title}</h3>{total!==null&&<span className="relation-event-total"><small>{gift&&gift.total!==null?giftAmountLabel(gift.complete,event.parties.length>2,english):(english?"Total":"合计")}</small><b>{moneyPlain(total)}</b></span>}</div>{event.isInPerson&&event.parties.length>2&&<p className="user-content">{event.parties.flatMap(party=>{const p=people.find(item=>item.id===party.personId);return p?[relationPersonDisplayName(p)]:[]}).join(english?", ":"、")}</p>}{event.courtesies?.filter(row=>row.personId===data.person.id).map((row,i)=><p className="user-content" key={i}>{courtesyText(row,displayName,english)}</p>)}{event.note&&<p>{event.note}</p>}{gift ? <Disclosure className={styles.timelineDetail} action={actions} title={english?"Gift items":"礼物明细"}>
    <div className={exchangeStyles.giftHistory}><ul>{event.items.map(item=><li key={item.id}><span className="user-content">{item.label}</span><b>{item.amountMinor===null?"—":moneyPlain(item.amountMinor)}</b></li>)}</ul></div>
  </Disclosure> : event.eventType==="interaction" ? actions : <Disclosure className={styles.timelineDetail} action={actions} title={english?"Amounts and flows":"金额和往来"}>{event.eventType==="expense"&&<dl>{event.parties.map(party=>{const relatedPerson=people.find(item=>item.id===party.personId);return <div key={party.id}><dt>{party.partyType==="self"?"Me":relatedPerson?relationPersonDisplayName(relatedPerson):`#${party.personId}`}</dt><dd>Share {moneyPlain(party.shareAmountMinor!)} · Paid {moneyPlain(party.paidAmountMinor!)}</dd></div>})}</dl>}{event.items.length>0&&<ul>{event.items.map(item=><li key={item.id}>{item.label}<b>{moneyPlain(item.amountMinor ?? 0)}</b></li>)}</ul>}<ul>{relevant.map(flow=><li key={flow.id}>{flow.fromPartyId===self?.id?"Me":displayName} {labels[flow.flowType]??flow.flowType} {flow.toPartyId===self?.id?"me":displayName}<b>{moneyPlain(flow.amountMinor)}</b></li>)}</ul></Disclosure>}</div></article>})}</div>{history.length>RECENT_HISTORY_COUNT&&<button type="button" className={`text-button ${styles.historyMore}`} aria-controls="person-timeline" onClick={()=>setHistoryLimit(current=>current<history.length?current+OLDER_HISTORY_BATCH:RECENT_HISTORY_COUNT)}>{historyLimit<history.length?(english?"Show older exchanges":"查看更早往来"):(english?"Show recent only":"只看最近 6 条")}</button>}</>:<p className="project-empty-line">No exchanges yet.</p>}</section>
  <section className="relation-section"><div className="section-heading"><div><h2>Notes</h2></div><button className="text-button" onClick={()=>{setNoteFailed(false);setPanel("note")}}><Icon name="plus"/>Add note</button></div><div className="relation-note-list">{!data.memoryNotes.length&&<p className="project-empty-line">{english?"No notes yet.":"还没有笔记。"}</p>}{data.memoryNotes.map(item=><article key={item.id}><p>{item.content}</p><time>{new Date(item.createdAt).toLocaleDateString()}</time></article>)}</div></section>
  <button className="text-button danger relation-archive" disabled={previewOnly} onClick={()=>void archive()}>Archive person</button>
  {panel==="profile"&&<FormSheet title="Edit profile" onClose={()=>setPanel(null)} submitLabel="Save profile" busy={busy} submitDisabled={previewOnly}><RelationPersonEditor editing={data.person} relationshipSuggestions={relationshipSuggestions} onBusy={setBusy} onSaved={()=>{setPanel(null);void load();}}/></FormSheet>}
  {panel==="event"&&<FormSheet title={editing?"Edit exchange":"Record an exchange"} onClose={()=>{setPanel(null);setEditing(undefined)}} submitLabel={editing?"Save changes":"Save exchange"} busy={busy} submitDisabled={previewOnly}><RelationEventEditor people={people} editing={editing} initialPersonId={data.person.id} onBusy={setBusy} onSaved={()=>{setPanel(null);setEditing(undefined);void load();}}/></FormSheet>}
  {panel==="note"&&<FormSheet title="Memory note" onClose={()=>setPanel(null)} submitLabel="Save note" busy={busy} submitDisabled={previewOnly}><form onSubmit={event=>{event.preventDefault();if(previewOnly)return;void addNote()}}>{previewOnly&&<FormPreviewNotice/>}<label className="field"><span>What should you remember?</span><textarea required rows={6} value={note} onChange={event=>setNote(event.target.value)}/></label>{noteFailed&&<ErrorNotice>{english?"Could not save note. Please try again.":"笔记保存失败，请重试。"}</ErrorNotice>}</form></FormSheet>}
  {panel==="settle"&&settling&&<FormSheet title="Record repayment" onClose={()=>setPanel(null)} submitLabel="Save repayment" busy={busy} submitDisabled={previewOnly}><SettleEditor {...settling} onBusy={setBusy} onSaved={()=>{setPanel(null);setSettling(undefined);void load();}}/></FormSheet>}</div>;
}
