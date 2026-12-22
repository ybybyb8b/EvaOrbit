"use client";
import { DateTimeInput } from "@/components/date-time-input";
import {NoteTextarea} from "@/components/note-textarea";
import {dateInEvaOrbit} from "@/lib/time";
import { SubscriptionFormFields, type SubscriptionDraft } from "../subscription-form-fields";
import {useBusinessRequest} from "@/components/business-request-context";
import {useFormPreview,FormPreviewNotice} from "@/components/form-preview";
import {useSubscriptionsData} from "@/components/subscriptions-data-context";
import { ErrorNotice } from "@/components/error-notice";
import { responseError } from "@/lib/response-error";
import { useServerDataState, useDataRefresh } from "@/components/use-data-refresh";
import { BottomLogScope, PageLogAction } from "@/components/bottom-log-core";
import { SuggestedInput } from "@/components/suggested-input";
import {FormEvent,useRef,useState} from "react";
import {FormSheet} from "@/components/form-sheet";
import {Icon} from "@/components/icons";
import {PageHeading as PageHeader} from "@/components/page-heading";
import {useLocale} from "@/components/locale-controller";
import { SubscriptionIconField, saveIconSelection } from "../subscription-icon-field";
import { subscriptionIconSource } from "@/lib/subscription-icon";
import {AUTO_RENEWAL_PAYMENT_NOTE} from "@/lib/subscriptions";
import {PaymentDateSheet} from "../payment-date-sheet";
import {PurchaseSheet} from "../purchase-sheet";
import {isManualSubscription,membershipState,subscriptionDate} from "@/lib/subscriptions";
import {RenewalDateSheet} from "../renewal-date-sheet";
import type {SubscriptionDetail,SubscriptionPayment} from "@/lib/types";

const today=()=>dateInEvaOrbit(),money=(minor:number,currency:string)=>{try{return new Intl.NumberFormat(undefined,{style:"currency",currency}).format(minor/100);}catch{return `${currency} ${(minor/100).toFixed(2)}`;}},amount=(minor:number)=>(minor/100).toFixed(2),date=(value:string,english:boolean)=>new Intl.DateTimeFormat(english?"en":"zh-CN",{month:"short",day:"numeric",year:"numeric",timeZone:"UTC"}).format(new Date(`${value}T12:00:00Z`));
const spend=(item:SubscriptionDetail,english:boolean)=>Object.entries(item.spendByCurrency).map(([currency,total])=>money(total,currency)).join(" / ")||(english?"Not recorded":"尚未记录");
const cycle=(item:SubscriptionDetail,english:boolean)=>english?`${item.billingIntervalValue} ${item.billingIntervalUnit}${item.billingIntervalValue===1?"":"s"}`:`每${item.billingIntervalValue===1?"":item.billingIntervalValue}${({day:"天",week:"周",month:"个月",year:"年"}[item.billingIntervalUnit])}`;

export function SubscriptionDetailView({initial}:{initial:SubscriptionDetail}){
  const businessFetch=useBusinessRequest();
  const previewOnly=useFormPreview();const {read,local,iconSources}=useSubscriptionsData();
  useDataRefresh("/subscriptions", () => reload());const{english}=useLocale();const[item,setItem]=useServerDataState(initial),[panel,setPanel]=useState<"edit"|"payment"|"resume"|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState("");
  const writeInFlight=useRef(false);
  const [iconFile, setIconFile] = useState<File | null>(null), [removeIcon, setRemoveIcon] = useState(false);
  const [editingPaymentDate,setEditingPaymentDate]=useState<SubscriptionPayment|null>(null);
  const [editingPurchase,setEditingPurchase]=useState<SubscriptionPayment|null>(null);
  const [adjustingDate,setAdjustingDate]=useState(false),[purchasing,setPurchasing]=useState(false);
  const manual=isManualSubscription(item),expiry=subscriptionDate(item),displayState=membershipState(item,today());
  const recent=item.latestPayment??item.payments[0];
  const[edit,setEdit]=useState<SubscriptionDraft>(()=>({mode:item.mode??"recurring",expiresOn:item.expiresOn??"",name:item.name,amount:amount(item.currentAmountMinor),currency:item.currency,billingIntervalValue:String(item.billingIntervalValue),billingIntervalUnit:item.billingIntervalUnit,startedOn:item.startedOn,nextRenewalOn:item.nextRenewalOn,autoRenew:item.autoRenew,reminderEnabled:item.reminderEnabled,reminderDaysBefore:String(item.reminderDaysBefore),reminderTime:item.reminderTime??"09:00",notes:item.notes}));
  const[payment,setPayment]=useState(()=>({scheduledFor:item.nextRenewalOn,paidOn:today(),amount:amount(item.currentAmountMinor),currency:item.currency,note:"",updateCurrentPrice:false})),[resumeDate,setResumeDate]=useState(item.nextRenewalOn<today()?today():item.nextRenewalOn);
  async function reload(afterWrite=false){
    if(afterWrite&&local&&!navigator.onLine)throw new Error("Subscription details are offline");
    const response=await (afterWrite?businessFetch:read)(`/api/subscriptions/${item.id}`,{
      cache:"no-store",signal:afterWrite?AbortSignal.timeout(20000):undefined,
    });
    if(response.ok)setItem(await response.json() as SubscriptionDetail);
    else if(afterWrite)throw new Error("Couldn’t refresh subscription details");
  }
  async function submitEdit(event:FormEvent){
    event.preventDefault(); if(previewOnly||busy)return; setBusy(true);setError("");
    try {
      const response=await businessFetch(`/api/subscriptions/${item.id}`,{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({...edit, autoRenew: edit.mode === "recurring" && edit.autoRenew, expiresOn:edit.mode==="manual"?edit.expiresOn:undefined,billingIntervalValue:Number(edit.billingIntervalValue),reminderDaysBefore:Number(edit.reminderDaysBefore)})});
      if(!response.ok){setError(await responseError(response,"Request failed."));return;}
      try { await saveIconSelection(item.id,iconFile,removeIcon,businessFetch); }
      catch { setError(english?"Changes saved, but the icon could not be saved. Please retry.":"订阅修改已保存，但图标未能保存，请重试。");await reload();return; }
      setIconFile(null);setRemoveIcon(false);setPanel(null);await reload();
    } catch { setError(english?"Couldn’t save. Please try again.":"保存失败，请重试。"); }
    finally {setBusy(false);}
  }
  async function submitChange(action:"payments"|"status",body:typeof payment|{status:"active"|"paused"|"ended";nextRenewalOn?:string}){
    if(previewOnly||busy||writeInFlight.current)return;
    writeInFlight.current=true;
    setBusy(true);setError("");
    let acknowledged=false;
    try {
      const response=await businessFetch(`/api/subscriptions/${item.id}/${action}`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
      if(!response.ok){setError(await responseError(response,english?"Request failed.":"请求失败。"));return;}
      acknowledged=true;
      setPanel(null);
      await reload(true);
    }catch{
      if(acknowledged)setError(english?"Saved. Details couldn’t refresh. Refresh the page before making another change.":"已保存，但详情刷新失败。请刷新页面后再操作。");
      else setError(action==="payments"
        ?(english?"Couldn’t confirm the payment. Refresh and check payment history before submitting again.":"暂时无法确认扣款结果。请刷新并检查付款历史后再提交。")
        :(english?"Couldn’t confirm the change. Refresh and check the subscription status before submitting again.":"暂时无法确认状态是否已更新。请刷新并检查订阅状态后再提交。"));
    }finally{
      writeInFlight.current=false;
      setBusy(false);
    }
  }
  function submitPayment(event:FormEvent){event.preventDefault();return submitChange("payments",payment);}
  function status(next:"active"|"paused"|"ended",nextRenewalOn?:string){return submitChange("status",{status:next,nextRenewalOn});}
  function openEdit(){setIconFile(null);setRemoveIcon(false);setEdit({mode:item.mode??"recurring",expiresOn:item.expiresOn??"",name:item.name,amount:amount(item.currentAmountMinor),currency:item.currency,billingIntervalValue:String(item.billingIntervalValue),billingIntervalUnit:item.billingIntervalUnit,startedOn:item.startedOn,nextRenewalOn:item.nextRenewalOn,autoRenew:item.autoRenew,reminderEnabled:item.reminderEnabled,reminderDaysBefore:String(item.reminderDaysBefore),reminderTime:item.reminderTime??"09:00",notes:item.notes});setError("");setPanel("edit");}
  const stateLabel=english?({active:"Active",paused:"Paused",ended:"Ended",expired:"Expired"}[displayState]):({active:"有效中",paused:"已暂停",ended:"已结束",expired:"已到期"}[displayState]);
  return <div className="page subscription-detail-page"><PageHeader eyebrow="" title={item.name} description={[stateLabel,manual?`${english?"Manual renewal · valid until":"手动续期 · 有效期至"} ${date(expiry,english)}`:`${money(item.currentAmountMinor,item.currency)} · ${english?"next renewal":"下次续费"} ${date(item.nextRenewalOn,english)}`].join(" · ")} action={<button className="button secondary" onClick={openEdit}><Icon name="edit"/>{english?"Edit":"编辑"}</button>}/>
    {item.status!=="active"&&!manual&&<BottomLogScope label={english?"Record payment":"记录扣款"} disabled />}{error&&!panel&&<ErrorNotice>{error}</ErrorNotice>}<section className="subscription-detail-stats"><article><small>{english?"TOTAL SPEND":"累计花费"}</small><strong>{spend(item,english)}</strong><span>{item.paymentCount} {english?"payments":"笔扣款"}</span></article><article><small>{manual?(english?"LAST PURCHASE":"最近购买"):(english?"CURRENT PRICE":"当前金额")}</small><strong>{manual?(recent?money(recent.amountMinor,recent.currency):"—"):money(item.currentAmountMinor,item.currency)}</strong><span>{manual?(recent?date(recent.paidOn,english):(english?"No purchase recorded":"尚未记录购买")):cycle(item,english)}</span></article><article><small>{manual?(english?"VALID UNTIL":"会员有效期"):(english?"NEXT RENEWAL":"下次续费")}</small><strong>{date(expiry,english)}</strong><span>{item.reminderEnabled&&item.reminderTime?`${item.reminderDaysBefore}d · ${item.reminderTime}`:(english?"Reminder off":"提醒关闭")}</span></article></section>
    <div className="subscription-actions">{manual&&<PageLogAction label={english?"Record purchase":"记录购买"} disabled={busy} onClick={()=>setPurchasing(true)}>{english?"Record purchase":"记录购买"}</PageLogAction>}{item.status==="active"&&<button className="button secondary" disabled={busy} onClick={()=>setAdjustingDate(true)}>{manual?(english?"Adjust expiry":"调整有效期"):(english?"Adjust renewal date":"调整续费日期")}</button>}{item.status==="active"&&!manual&&<><PageLogAction label={english?"Record payment":"记录扣款"} disabled={busy} onClick={()=>{setError("");setPayment({scheduledFor:item.nextRenewalOn,paidOn:today(),amount:amount(item.currentAmountMinor),currency:item.currency,note:"",updateCurrentPrice:false});setPanel("payment")}}>{english?"Record payment":"记录扣款"}</PageLogAction><button className="button secondary" disabled={previewOnly||busy} onClick={()=>void status("paused")}>{english?"Pause":"暂停订阅"}</button><button className="text-button danger" disabled={previewOnly||busy} onClick={()=>void status("ended")}>{english?"End subscription":"结束订阅"}</button></>}{manual&&item.status==="active"&&<><button className="button secondary" disabled={previewOnly||busy} onClick={()=>void status("paused")}>{english?"Pause":"暂停会员"}</button><button className="text-button danger" disabled={previewOnly||busy} onClick={()=>void status("ended")}>{english?"End membership":"结束会员"}</button></>}{item.status==="paused"&&<><button className="button primary" onClick={()=>manual?void status("active"):previewOnly||item.nextRenewalOn<today()?setPanel("resume"):void status("active")}>{english?"Resume":"恢复订阅"}</button><button className="text-button danger" disabled={previewOnly||busy} onClick={()=>void status("ended")}>{english?"End subscription":"结束订阅"}</button></>}{item.status==="ended"&&<button className="button secondary" onClick={()=>manual?void status("active"):setPanel("resume")}>{english?"Restore":"恢复订阅"}</button>}</div>
    {editingPaymentDate&&<PaymentDateSheet payment={editingPaymentDate} onClose={()=>setEditingPaymentDate(null)} onSaved={reload}/>}
    {editingPurchase&&<PurchaseSheet item={item} purchase={editingPurchase} onClose={()=>setEditingPurchase(null)} onSaved={reload}/>}
    {purchasing&&<PurchaseSheet item={item} onClose={()=>setPurchasing(false)} onSaved={reload}/>}
    {adjustingDate&&<RenewalDateSheet item={item} onClose={()=>setAdjustingDate(false)} onSaved={updated=>setItem(current=>({...current,...updated}))}/>}
    {panel==="payment"&&<FormSheet title={english?"Record payment":"记录扣款"} onClose={()=>setPanel(null)} formId="subscription-payment-form" submitLabel={english?"Record payment":"确认扣款"} busy={busy} submitDisabled={previewOnly}><form id="subscription-payment-form" className="editor-card" onSubmit={submitPayment}>{previewOnly&&<FormPreviewNotice/>}<div className="form-grid"><label className="field"><span>{english?"Billing date":"账期日期"}</span><DateTimeInput required type="date" value={payment.scheduledFor} onChange={e=>setPayment({...payment,scheduledFor:e.target.value})}/></label><label className="field"><span>{english?"Paid on":"实际扣款日"}</span><DateTimeInput required type="date" value={payment.paidOn} onChange={e=>setPayment({...payment,paidOn:e.target.value})}/></label><label className="field"><span>{english?"Actual amount":"实际金额"}</span><input required inputMode="decimal" value={payment.amount} onChange={e=>setPayment({...payment,amount:e.target.value})}/></label><div className="field"><span>{english?"Currency":"币种"}</span><SuggestedInput suggestionLabel="币种" suggestions={["CNY", "USD", "EUR", "HKD", "JPY", "GBP"]} required maxLength={3} value={payment.currency} onValueChange={nextValue =>setPayment({...payment,currency:nextValue.toUpperCase()})}/></div><label className="check-row wide"><input type="checkbox" checked={payment.updateCurrentPrice} onChange={e=>setPayment({...payment,updateCurrentPrice:e.target.checked})}/><span><strong>{english?"Use this amount for future renewals":"将本次金额用于之后续费"}</strong></span></label><label className="field wide"><span>{english?"Note":"备注"}</span><NoteTextarea value={payment.note} onChange={e=>setPayment({...payment,note:e.target.value})}/></label></div>{error&&<ErrorNotice>{error}</ErrorNotice>}</form></FormSheet>}
    {panel==="resume"&&<FormSheet title={english?"Resume subscription":"恢复订阅"} onClose={()=>setPanel(null)} formId="subscription-resume-form" submitLabel={english?"Resume":"恢复"} busy={busy} submitDisabled={previewOnly}><form id="subscription-resume-form" className="editor-card" onSubmit={e=>{e.preventDefault();if(!previewOnly)void status("active",manual?undefined:resumeDate)}}>{previewOnly&&<FormPreviewNotice/>}<label className="field"><span>{english?"Next renewal":"新的续费日期"}</span><DateTimeInput required type="date" value={resumeDate} onChange={e=>setResumeDate(e.target.value)}/></label>{error&&<ErrorNotice>{error}</ErrorNotice>}</form></FormSheet>}
    {panel==="edit"&&<FormSheet title={english?"Edit subscription":"编辑订阅"} onClose={()=>setPanel(null)} formId="subscription-edit-form" submitLabel={english?"Save changes":"保存修改"} busy={busy} submitDisabled={previewOnly}><form id="subscription-edit-form" className="editor-card" onSubmit={submitEdit}>{previewOnly&&<FormPreviewNotice/>}<SubscriptionFormFields draft={edit} setDraft={setEdit} editing icon={<SubscriptionIconField name={edit.name} source={local?iconSources?.[item.id]:subscriptionIconSource(item)} file={iconFile} remove={removeIcon} disabled={previewOnly||busy} onChange={(next,remove)=>{setIconFile(next);setRemoveIcon(remove);}} />} />{error&&<ErrorNotice>{error}</ErrorNotice>}</form></FormSheet>}
    <div className={`subscription-history-grid${manual&&!item.priceChanges.length?" subscription-history-single":""}`}><section><div className="section-heading compact"><div><h2>{manual?(english?"Purchase history":"购买历史"):(english?"Payment history":"付款历史")}</h2></div></div>{item.payments.length?<div className="subscription-history-list">{item.payments.map(entry=><article key={entry.id}><span><strong>{money(entry.amountMinor,entry.currency)}</strong><small>{entry.note===AUTO_RENEWAL_PAYMENT_NOTE?(english?"Automatic entry":"自动记账"):(entry.note||`${english?"Billing date":"账期"} ${date(entry.scheduledFor,english)}`)}</small></span><div className="subscription-history-actions"><time dateTime={entry.paidOn}>{date(entry.paidOn,english)}</time>{(!entry.purchaseKey||!manual)&&<button type="button" className="text-button" disabled={busy} aria-label={`${english?"Correct payment date":"修正付款日期"} · ${date(entry.paidOn,english)}`} onClick={()=>setEditingPaymentDate(entry)}>{english?"Edit date":"修改日期"}</button>}{manual&&entry.purchaseKey&&<button type="button" className="text-button" disabled={busy} aria-label={`${english?"Edit purchase":"修改购买记录"} · ${date(entry.paidOn,english)} · ${money(entry.amountMinor,entry.currency)}`} onClick={()=>setEditingPurchase(entry)}>{english?"Edit":"修改"}</button>}</div>{entry.purchaseKey&&<div className="subscription-purchase-entitlement"><small>{english?"Valid until":"购买后有效期"} {entry.validUntil?date(entry.validUntil,english):"—"}</small>{(entry.purchasedValue||entry.bonusValue)&&<small>{entry.purchasedValue?`${english?"Purchased":"购买"} ${entry.purchasedValue} ${english?entry.purchasedUnit:({day:"天",week:"周",month:"个月",year:"年"}[entry.purchasedUnit!])}`:""}{entry.bonusValue?` · ${english?"Bonus":"赠送"} ${entry.bonusValue} ${english?entry.bonusUnit:({day:"天",week:"周",month:"个月",year:"年"}[entry.bonusUnit!])}`:""}</small>}</div>}</article>)}</div>:<p className="subscription-empty-note">{english?"No payments recorded yet.":"尚未记录扣款。"}</p>}</section>{(!manual||item.priceChanges.length>0)&&<section><div className="section-heading compact"><div><h2>{english?"Price changes":"金额变动"}</h2></div></div>{item.priceChanges.length?<div className="subscription-history-list">{item.priceChanges.map(change=><article key={change.id}><span><strong>{money(change.oldAmountMinor,change.oldCurrency)} → {money(change.newAmountMinor,change.newCurrency)}</strong><small>{english?"Effective":"生效于"} {date(change.effectiveOn,english)}</small></span></article>)}</div>:<p className="subscription-empty-note">{english?"No price changes yet.":"金额尚未发生变化。"}</p>}</section>}</div>
  </div>}
