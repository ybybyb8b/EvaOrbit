"use client";
import {DateTimeInput} from "@/components/date-time-input";
import {useState,useEffect,useRef,useCallback,useLayoutEffect,useId,type FormEvent,type ChangeEvent} from "react";
import {useBusinessRequest} from "@/components/business-request-context";
import {clientDataChanged,journalClientRevision} from "@/lib/client-data-cache";
import {journalListUrl,journalReadDenied,readJournalResource} from "./journal-reader";
import {Music,Image as ImageGlyph,SmileCircle,MapPoint,Keyboard,Bold,Italic,QuoteDown,UnorderedList,Checklist} from "reicon-react";
import {flushSync,createPortal} from "react-dom";
import {zonedDateParts,dateRange} from "@/lib/time";
import {PageTitle,PageNavigationActions,PageNavigationBackAction} from "@/components/page-navigation-heading";
import {BottomLogScope,PageLogAction} from "@/components/bottom-log-core";
import {useLocale} from "@/components/locale-controller";
import {Icon,type IconName} from "@/components/icons";
import {FormSheet} from "@/components/form-sheet";
import {currentLocalDate} from "@/components/date-time-field";
import {ErrorNotice} from "@/components/error-notice";
import {MarkdownMessage} from "@/components/markdown-message";
import {flushPendingJournalMood} from "@/lib/healthkit-journal-mood";
import {captureNativeSessionGuard,nativeCall} from "@/lib/native-bridge";
import {JournalMoodEditor} from "./journal-mood-editor";
import {moodEnergyLabel,moodCardTone,type MoodTone,type JournalMoodEnergy} from "@/lib/journal-mood";
import {responseError} from "@/lib/response-error";
import {requestFailure,requestOperation} from "@/lib/request-diagnostics";
import {showActionToast} from "@/components/action-toast";
import {JOURNAL_WRITE_BYTE_LIMIT,journalMarkdown,parseJournalDraft,type JournalDraft,type JournalEntry,type JournalBlock} from "@/lib/journal";
import {prepareMemoryPhoto} from "@/app/days/memory-photo";
import {uploadJournalPhoto,viewJournalPhoto} from "./journal-photo";
import {parseDayAsset} from "@/lib/day-r2-ref";
import {keepJournalInsertionVisible} from "./journal-insert-scroll";
import {useJournalArtwork} from "./journal-artwork";
import type {DayPhoto} from "@/lib/day-memory";
import type {TrainingLog,RelationEvent,RelationPerson} from "@/lib/types";
import styles from "./journal.module.css";

type Kind=Exclude<JournalBlock["kind"],"text">;
type MoodBlock=Extract<JournalBlock,{kind:"mood"}>;
const hasMirroredMood=(blocks:readonly JournalBlock[])=>blocks.some(block=>block.kind==="mood"&&Boolean(block.healthKitMirrorId));
function importedMoodIds(blocks:readonly JournalBlock[]){return blocks.flatMap(block=>block.kind==="mood"&&block.healthKitSampleId?[block.healthKitSampleId]:[]);}
const icons:Record<Kind,IconName>={photo:"media",music:"media",mood:"spark",workout:"health",relation:"people",location:"calendar"};
const names:Record<Kind,[string,string]>={photo:["Photo","照片"],music:["Music","音乐"],mood:["Mood","情绪"],workout:["Workout","训练"],relation:["Relations","来往"],location:["Location","地点"]};
const blank=()=>({...zonedDateParts(new Date()),endDate:null,title:"",blocks:[{kind:"text",markdown:""}]} as JournalDraft);
const editorDate=(date:string)=>date.replaceAll("-","/");
function editorDateLabel(draft:JournalDraft){return editorDate(draft.date)+(draft.endDate?" – "+editorDate(draft.endDate.startsWith(draft.date.slice(0,4))?draft.endDate.slice(5):draft.endDate):"");}
function caption(item:JournalDraft,english:boolean){const value=item.endDate?item.date+" – "+item.endDate:item.date;return value+(item.time?" · "+item.time:"");}
function groupJournalEntries(items:JournalEntry[]){
 const months:{month:string;days:{date:string;items:JournalEntry[]}[]}[]=[];
 for(const item of items){
  const month=item.date.slice(0,7);
  let group=months.at(-1);
  if(!group||group.month!==month){group={month,days:[]};months.push(group);}
  let day=group.days.at(-1);
  if(!day||day.date!==item.date){day={date:item.date,items:[]};group.days.push(day);}
  day.items.push(item);
 }
 return months;
}
function journalDayLabel(date:string,endDate:string|null,english:boolean){
 const locale=english?"en":"zh-CN",start=new Date(date+"T12:00:00Z"),end=endDate&&endDate!==date?new Date(endDate+"T12:00:00Z"):null;
 const weekday=(d:Date)=>new Intl.DateTimeFormat(locale,{weekday:"long",timeZone:"UTC"}).format(d);
 const day=(d:Date)=>new Intl.DateTimeFormat(locale,{day:"numeric",timeZone:"UTC"}).format(d);
 const rangeEnd=end&&endDate?.slice(0,7)!==date.slice(0,7)?new Intl.DateTimeFormat(locale,{month:"short",day:"numeric",year:endDate?.slice(0,4)!==date.slice(0,4)?"numeric":undefined,timeZone:"UTC"}).format(end):end?day(end):"";
 return {day:day(start)+(end?" – "+rangeEnd:""),weekday:weekday(start)+(end?" – "+weekday(end):"")};
}
function titleText(entry:JournalEntry){return entry.title.trim()||"";}
function promptName(kind:Kind,e:boolean){return names[kind][e?0:1];}
function openExternal(url:string){if(!/^https:\/\//i.test(url))return;if(window.EvaOrbitNative){void nativeCall("navigation.openExternal",{url}).catch(()=>window.open(url,"_blank","noopener,noreferrer"));}else window.open(url,"_blank","noopener,noreferrer");}
function Flower({score,energy}:{score:number|null;energy?:JournalMoodEnergy}){const tone=moodCardTone(score,energy);const colors:Record<MoodTone,[string,string,string]>={green:["#b6c39d","#91a67b","#f2f4e9"],blue:["#a4afd9","#7887b9","#eff1fa"],orange:["#e5b69a","#c89072","#fcf1e8"],rose:["#dda5b1","#c27d91","#fceef1"],low:["#7e80a6","#465579","#f2eef9"],neutral:["#aea4cd","#796b9f","#f2eef9"]};const [outer,inner,center]=colors[tone];return <svg className={styles.flower} viewBox="0 0 64 64" aria-hidden="true">
  {Array.from({length:8},(_,n)=><ellipse key={n} cx="32" cy="16" rx="10" ry="16" transform={"rotate("+(n*45)+" 32 32)"} fill={outer} opacity=".78"/>)}
  {Array.from({length:8},(_,n)=><ellipse key={n} cx="32" cy="23" rx="6.5" ry="10.5" transform={"rotate("+(n*45+22)+" 32 32)"} fill={inner} opacity=".82"/>)}<circle cx="32" cy="32" r="5" fill={center}/>
 </svg>;}
function Card({block,english,onPhoto,onNavigate}:{block:JournalBlock;english:boolean;onPhoto?:()=>void;onNavigate:(path:string)=>void}){
 const {artwork,anchor,onImageError}=useJournalArtwork(block.kind==="music"?block.artwork:undefined);
 if(block.kind==="text")return <div className={styles.markdown} data-no-translate><MarkdownMessage content={block.markdown} preserveJournalLineBreaks/></div>;
 if(block.kind==="photo")return <figure className={styles.photo} data-preview-orientation={block.previewAspect&&block.previewAspect>1?"wide":undefined} style={block.previewAspect&&block.previewAspect>1?{maxWidth:Math.round(220*block.previewAspect)+"px"}:undefined}><button type="button" aria-label={english?"View photo":"查看照片"} onClick={event=>{event.stopPropagation();onPhoto?.()}} disabled={!onPhoto}>{parseDayAsset(block.photo.image)?<span className={styles.photoUnavailable}><Icon name="media"/>{english?"Preview unavailable":"缩略图暂不可用"}</span>:<img src={block.photo.image} alt={block.caption??""} loading="lazy"/>}</button>{block.caption&&<figcaption className="user-content">{block.caption}</figcaption>}</figure>;
 let title="",subtitle="",symbol:React.ReactNode=null,action:(()=>void)|undefined;
 if(block.kind==="music"){title=block.title;subtitle=[block.artist,block.url.includes("spotify.com")?"Spotify":"Apple Music"].filter(Boolean).join(" · ");symbol=artwork?<img src={artwork} alt="" onError={onImageError}/>:<Music weight="Outline" className="icon"/>;action=()=>openExternal(block.url);}
 else if(block.kind==="mood"){title=block.label;subtitle=[block.associations,moodEnergyLabel(block.energy,false),block.time].filter(Boolean).join(" · ");symbol=<Flower score={block.score} energy={block.energy}/>;}
 else if(block.kind==="workout"){title=block.title;subtitle=block.detail;symbol=<Icon name="health"/>;action=()=>onNavigate("/health?training="+block.referenceId);}
 else if(block.kind==="relation"){title=block.title;subtitle=block.detail;symbol=<Icon name="people"/>;action=()=>onNavigate(block.personId?"/relations/"+block.personId+"?event="+block.referenceId:"/relations");}
 else {title=block.title;subtitle=block.detail;symbol=<MapPoint weight="Outline"/>;action=()=>openExternal("https://maps.apple.com/?q="+encodeURIComponent([block.title,block.detail].filter(Boolean).join(" ")));}
 return <button ref={anchor} type="button" className={styles.card} data-kind={block.kind} data-mood-tone={block.kind==="mood"?moodCardTone(block.score,block.energy):undefined} data-valence={block.kind==="mood"?(block.score!==null&&block.score<-.3?"low":block.score!==null&&block.score>.3?"high":"neutral"):undefined} onClick={event=>{event.stopPropagation();action?.()}} aria-label={title}>
   {block.kind==="music"&&artwork&&<span className={styles.artGlow} style={{backgroundImage:"url("+JSON.stringify(artwork)+")"}}/>}
   <span className={styles.cardIcon}>{symbol}</span><span className={styles.cardCopy}><strong className="user-content">{title}</strong>{subtitle&&<small className="user-content">{subtitle}</small>}</span>{action&&<Icon name="chevronDown"/>}
 </button>;
}

/** A list card is a summary, not the full journal layout. Keep the reading page unchanged. */
function EntryPreviewBlocks({blocks,english,onNavigate}:{blocks:JournalBlock[];english:boolean;onNavigate:(path:string)=>void}){
 const visible=blocks.slice(0,5),photos=visible.filter(b=>b.kind==="photo"),texts=visible.filter(b=>b.kind==="text");
 const card=(block:JournalBlock,index:number)=><Card key={index} block={block} english={english} onNavigate={onNavigate}/>;
 if(photos.length===1&&photos[0].previewAspect!==undefined&&photos[0].previewAspect<1&&texts.length>0&&photos.length+texts.length===visible.length){
  return <div className={styles.photoTextPreview}><div className={styles.previewText}>{texts.map(card)}</div>{card(photos[0],visible.indexOf(photos[0]))}</div>;
 }
 const result:React.ReactNode[]=[];
 for(let i=0;i<visible.length;){
  if(visible[i].kind!=="photo"){result.push(card(visible[i],i));i++;continue;}
  let end=i+1;while(end<visible.length&&visible[end].kind==="photo")end++;
  result.push(<div className={styles.photoPreviewRow} key={i} data-multiple={end-i>1?"true":undefined}>{visible.slice(i,end).map((block,j)=>card(block,i+j))}</div>);i=end;
 }
 return <>{result}</>;
}
function JournalActionsPopup({anchor,id,english,confirming,busy,onClose,onCopy,onConfirm,onCancel,onDelete}:{anchor:React.RefObject<HTMLButtonElement|null>;id:string;english:boolean;confirming:boolean;busy:boolean;onClose:()=>void;onCopy:()=>void;onConfirm:()=>void;onCancel:()=>void;onDelete:()=>void}){
 const panel=useRef<HTMLDivElement>(null),close=useRef(onClose),locked=useRef(busy);
 useLayoutEffect(()=>{close.current=onClose;locked.current=busy;});
 useLayoutEffect(()=>{
  const el=panel.current;if(!el)return;let frame=0;
  function position(){const button=anchor.current;if(!el||!button||!button.isConnected){close.current();return;}const r=button.getBoundingClientRect(),v=window.visualViewport,left=v?.offsetLeft??0,top=v?.offsetTop??0,w=v?.width??window.innerWidth,h=v?.height??window.innerHeight,width=Math.min(236,w-24);el.style.width=width+"px";el.style.left=Math.max(left+12,Math.min(r.right-width,left+w-width-12))+"px";const height=el.offsetHeight,below=r.bottom+8,above=r.top-height-8;el.style.top=Math.max(top+12,Math.min(below+height<=top+h-12?below:above,top+h-height-12))+"px";el.style.visibility="visible";}
  function schedule(){cancelAnimationFrame(frame);frame=requestAnimationFrame(position);}
  function outside(e:PointerEvent){if(!locked.current&&!el?.contains(e.target as Node)&&!anchor.current?.contains(e.target as Node))close.current();}
  function keyboard(e:KeyboardEvent){if(e.key==="Escape"&&!locked.current){e.preventDefault();close.current();anchor.current?.focus({preventScroll:true});}}
  position();const ro=new ResizeObserver(schedule);ro.observe(el);if(anchor.current)ro.observe(anchor.current);document.addEventListener("pointerdown",outside);document.addEventListener("keydown",keyboard);window.addEventListener("resize",schedule);window.addEventListener("scroll",schedule,true);window.visualViewport?.addEventListener("resize",schedule);window.visualViewport?.addEventListener("scroll",schedule);
  return()=>{cancelAnimationFrame(frame);ro.disconnect();document.removeEventListener("pointerdown",outside);document.removeEventListener("keydown",keyboard);window.removeEventListener("resize",schedule);window.removeEventListener("scroll",schedule,true);window.visualViewport?.removeEventListener("resize",schedule);window.visualViewport?.removeEventListener("scroll",schedule);};
 },[anchor]);
 useLayoutEffect(()=>{panel.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus({preventScroll:true});},[confirming]);
 return createPortal(<div ref={panel} id={id} role="dialog" aria-label={confirming?(english?"Delete entry?":"删除这篇日记？"):(english?"More":"更多")} className={styles.actionPopup}>
  {confirming?<><p className={styles.popupQuestion}>{english?"Delete this entry?":"删除这篇日记？"}</p><div className={styles.confirmActions}><button type="button" className="button secondary" disabled={busy} onClick={onCancel}>{english?"Cancel":"取消"}</button><button type="button" className="button danger" data-delete="confirm" disabled={busy} onClick={onDelete}>{english?"Delete":"删除"}</button></div></>:<div className={styles.menuActions}><button type="button" className="button secondary" onClick={onCopy}>{english?"Copy Markdown":"复制 Markdown"}</button><button type="button" className="button danger" data-delete="action" onClick={onConfirm}><Icon name="trash"/>{english?"Delete":"删除"}</button></div>}
 </div>,document.body);
}
export function JournalView({initialId,initialWrite=false,onNavigate}:{initialId?:number|null;initialWrite?:boolean;onNavigate?:(path:string)=>void}){
 const request=useBusinessRequest(),{english}=useLocale(),t=(en:string,zh:string)=>english?en:zh;
 const [id,setId]=useState(initialId??null),[items,setItems]=useState<JournalEntry[]>([]),[entry,setEntry]=useState<JournalEntry|null>(null),[next,setNext]=useState<number|null>(null);
 const [query,setQuery]=useState(""),[day,setDay]=useState(""),[sort,setSort]=useState<"asc"|"desc">("desc"),[loading,setLoading]=useState(false),[error,setError]=useState(""),[revision,setRevision]=useState(0);
 const [editMoodIndex,setEditMoodIndex]=useState<number|null>(null);
 const [submitting,setSubmitting]=useState(false),[saveResultUnclear,setSaveResultUnclear]=useState(false);
 const saving=useRef(false),listEpoch=useRef(0),pagination=useRef<number|null>(null);
 const [draft,setDraft]=useState<JournalDraft|null>(()=>initialWrite?blank():null),[editingId,setEditingId]=useState<number|null>(null),[busy,setBusy]=useState(false),[dirty,setDirty]=useState(false),[activeText,setActiveText]=useState<number|null>(null),[selectedBlock,setSelectedBlock]=useState<number|null>(null),[showTitle,setShowTitle]=useState(false),[metaPanel,setMetaPanel]=useState<"date"|"time"|null>(null),[editorTools,setEditorTools]=useState<"format"|"block"|null>(null),[keyboardOffset,setKeyboardOffset]=useState(0),[discard,setDiscard]=useState(false),[remove,setRemove]=useState(false),[menu,setMenu]=useState(false);
 const [insertedRange,setInsertedRange]=useState<{first:number;last:number}|null>(null);
 const [insert,setInsert]=useState<{index:number;offset?:number}|null>(null),[kind,setKind]=useState<Kind|null>(null);
 const originals=useRef(new WeakMap<DayPhoto,File>()),uploadedPhotos=useRef(new WeakMap<DayPhoto,DayPhoto>()),cursor=useRef<{index:number;offset:number;end?:number}|null>(null);
 const photoInput=useRef<HTMLInputElement>(null),editorRef=useRef<HTMLFormElement>(null),moreAnchor=useRef<HTMLButtonElement>(null);const moreId=useId();
 const [full,setFull]=useState<{url:string|null;caption?:string;index:number;entryId:number;failed?:boolean;originalUrl?:string;originalLoaded?:boolean}|null>(null);
 const navigate=useCallback((path:string)=>{if(onNavigate){onNavigate(path);return;}window.location.assign(path);},[onNavigate]);
 function go(id:number|null){setMenu(false);setRemove(false);setDraft(null);setDirty(false);setError("");setEntry(null);setId(id);if(onNavigate)onNavigate(id?"/journal/"+id:"/journal");else window.history.pushState({},"",id?"/journal/"+id:"/journal");}
 useEffect(()=>{if(initialId!==undefined)setId(initialId??null);},[initialId]);
 useLayoutEffect(()=>{listEpoch.current++;return()=>{listEpoch.current++;};},[id,day,query,sort,revision,request]);
 useEffect(()=>{
  let token=journalClientRevision();
  const changed=()=>{
   const nextToken=journalClientRevision();if(nextToken===token)return;token=nextToken;
   if(saving.current)return;
   listEpoch.current++;setEntry(null);setItems([]);setNext(null);setRevision(value=>value+1);
  };
  const reconnect=()=>{if(!saving.current)setRevision(value=>value+1);};
  window.addEventListener(clientDataChanged,changed);window.addEventListener("online",reconnect);
  return()=>{window.removeEventListener(clientDataChanged,changed);window.removeEventListener("online",reconnect);};
 },[]);
 useEffect(()=>{
  const controller=new AbortController(),{signal}=controller,epoch=listEpoch.current;
  const current=()=>!signal.aborted&&listEpoch.current===epoch;
  const pop=()=>{if(saving.current)return;const value=Number(window.location.pathname.split("/")[2]);setId(value||null);setDraft(null);setDirty(false);};
  if(!onNavigate)window.addEventListener("popstate",pop);
  setLoading(true);setError("");
  if(id)setEntry(old=>old?.id===id?old:null);
  else {setItems([]);setNext(null);}
  const path=id?"/api/journal?id="+id:journalListUrl(sort,query,day);
  const publish=(data:JournalEntry|{items:JournalEntry[];next:number|null})=>{
   if(!current())return;
   if("items" in data){setItems(data.items);setNext(data.next);}
   else if(data.id===id)setEntry(data);
  };
  const timer=setTimeout(()=>{
   void readJournalResource(request,path,signal,publish).then(async response=>{
    if(!response.ok){
     if(current()&&[401,403,404].includes(response.status)){setEntry(null);setItems([]);setNext(null);}
     throw Error(await responseError(response,"Could not load journal"));
    }
    publish(await response.json());
   }).catch(reason=>{
    if(!current())return;
    if(journalReadDenied(reason)){setEntry(null);setItems([]);setNext(null);}
    setError(String(reason instanceof Error?reason.message:reason));
   }).finally(()=>{if(current())setLoading(false);});
  },query&&!id?200:0);
  return()=>{controller.abort();clearTimeout(timer);if(!onNavigate)window.removeEventListener("popstate",pop);};
 },[id,day,query,sort,revision,request,onNavigate]);
 function change(patch:Partial<JournalDraft>){if(saving.current)return;setDraft(current=>current?{...current,...patch}:null);setDirty(true);}
 function edit(value?:JournalEntry){setInsertedRange(null);setEditMoodIndex(null);setMenu(false);setRemove(false);setDraft(value?{date:value.date,endDate:value.endDate,time:value.time,title:value.title,blocks:[...value.blocks]}:blank());setEditingId(value?.id??null);setDirty(false);setActiveText(null);setSelectedBlock(null);setShowTitle(Boolean(value?.title));setMetaPanel(null);setEditorTools(null);setError("");cursor.current=null;}
 function closeEdit(){if(saving.current)return;if(dirty)setDiscard(true);else{setDraft(null);if(initialWrite){if(onNavigate)onNavigate("/journal");else window.history.replaceState({},"","/journal");}}}
 function blocksChange(next:JournalBlock[]){change({blocks:next});}
 function selectText(index:number,start?:number,end?:number){flushSync(()=>{setSelectedBlock(index);setActiveText(index);});const area=editorRef.current?.querySelector<HTMLTextAreaElement>('textarea[data-journal-index="'+index+'"]');if(area){area.focus({preventScroll:true});const at=start??area.value.length;area.setSelectionRange(at,end??at);cursor.current={index,offset:at,end:end??at};}}
 function rememberCursor(area:HTMLTextAreaElement,index:number){cursor.current={index,offset:area.selectionStart,end:area.selectionEnd};setSelectedBlock(index);}
 function insertText(){if(!draft)return;const index=selectedBlock===null?draft.blocks.length:selectedBlock+1;const blocks=[...draft.blocks];blocks.splice(index,0,{kind:"text",markdown:""});flushSync(()=>{blocksChange(blocks);setEditorTools(null);});selectText(index,0);}
 function formatText(prefix:string,suffix="",line=false){if(!draft)return;let index=cursor.current?.index??selectedBlock??draft.blocks.findIndex(b=>b.kind==="text");let blocks=[...draft.blocks];if(index<0||blocks[index]?.kind!=="text"){index=selectedBlock===null?blocks.length:selectedBlock+1;blocks.splice(index,0,{kind:"text",markdown:""});}const block=blocks[index] as Extract<JournalBlock,{kind:"text"}>,saved=cursor.current?.index===index?cursor.current:null;let start=saved?.offset??block.markdown.length,end=saved?.end??start;if(line)start=block.markdown.lastIndexOf("\n",Math.max(-1,start-1))+1;const chosen=block.markdown.slice(start,end);blocks[index]={kind:"text",markdown:block.markdown.slice(0,start)+prefix+chosen+suffix+block.markdown.slice(end)};flushSync(()=>{blocksChange(blocks);});selectText(index,start+prefix.length+chosen.length,start+prefix.length+chosen.length);}
 function removeBlock(){if(!draft||selectedBlock===null)return;blocksChange(draft.blocks.filter((_,i)=>i!==selectedBlock));setSelectedBlock(null);setActiveText(null);cursor.current=null;setEditorTools(null);}
 function replaceBlock(index:number,block:JournalBlock){if(draft)blocksChange(draft.blocks.map((b,i)=>i===index?block:b));}
 function swap(index:number,delta:number){if(!draft||index+delta<0||index+delta>=draft.blocks.length)return;const blocks=[...draft.blocks];[blocks[index],blocks[index+delta]]=[blocks[index+delta],blocks[index]];blocksChange(blocks);setSelectedBlock(index+delta);setActiveText(null);cursor.current=null;setEditorTools(null);}
 function openInsert(index?:number,choose?:Kind){if(!draft||saving.current)return;setInsertedRange(null);setActiveText(null);const last=draft.blocks.at(-1),trailing=last?.kind==="text"&&!last.markdown.trim();setInsert(index===undefined?(cursor.current?{index:cursor.current.index,offset:cursor.current.offset}:selectedBlock===null&&trailing?{index:draft.blocks.length-1,offset:0}:{index:selectedBlock===null?draft.blocks.length:selectedBlock+1}):{index});setKind(choose??null);if(choose==="photo"){if(photoInput.current){photoInput.current.value="";photoInput.current.click();}}}
 function addBlocks(added:JournalBlock[]){if(!draft||!insert)return;const blocks=[...draft.blocks],anchor=blocks[insert.index];let first=insert.index;if(anchor?.kind==="text"&&insert.offset!==undefined){const before=anchor.markdown.slice(0,insert.offset),after=anchor.markdown.slice(insert.offset);if(before)first++;blocks.splice(insert.index,1,...(before?[{kind:"text" as const,markdown:before}]:[]),...added,{kind:"text",markdown:after});}else blocks.splice(insert.index,0,...added);blocksChange(blocks);setInsertedRange({first,last:first+added.length-1});setInsert(null);setKind(null);setSelectedBlock(null);setActiveText(null);cursor.current=null;}
 function addBlock(block:JournalBlock){addBlocks([block]);}
 async function addPhoto(event:ChangeEvent<HTMLInputElement>){const files=Array.from(event.target.files??[]);event.target.value="";if(!files.length){setInsert(null);setKind(null);return;}setBusy(true);setError("");try{const added:JournalBlock[]=[];for(const file of files){const photo=await prepareMemoryPhoto(file);originals.current.set(photo,file);added.push({kind:"photo",photo});}addBlocks(added);}catch{setError(t("Could not read photo","无法读取照片"));}finally{setBusy(false);}}
 function showSavedWithMoodSync(message:string, affected:boolean){
   if(!affected){showActionToast(message);return;}
   const stillCurrent=captureNativeSessionGuard();
   void flushPendingJournalMood().then(result=>{
     stillCurrent();
     if(result?.status==="needsAccess")showActionToast(message+" · "+t("Update Health Access to sync moods","在设置中更新健康权限后同步心情"));
     else if(result?.pending||result?.status==="running"||!result)showActionToast(message+" · "+t("Apple Health sync pending","Apple 健康待同步"));
     else showActionToast(message);
   }).catch(()=>{try{stillCurrent();showActionToast(message+" · "+t("Apple Health sync pending","Apple 健康待同步"));}catch{/* Account changed. */}});
 }
 async function save(event:FormEvent){event.preventDefault();if(!draft||busy||saving.current)return;const stillCurrent=captureNativeSessionGuard();saving.current=true;setSubmitting(true);setSaveResultUnclear(false);setBusy(true);setError("");try{
  const parsed=parseJournalDraft(draft),blocks:JournalBlock[]=[];
  const pending=draft.blocks.filter(block=>block.kind!=="text"||block.markdown.trim());
  for(let i=0;i<pending.length;i+=2){
   const batch=await Promise.allSettled(pending.slice(i,i+2).map(async block=>{
    if(block.kind!=="photo")return block;
    const file=originals.current.get(block.photo),already=uploadedPhotos.current.get(block.photo);
    const photo=already??(file?await uploadJournalPhoto(request,file,block.photo):block.photo);
    if(file&&photo.asset)uploadedPhotos.current.set(block.photo,photo);
    return photo.asset?{...block,photo:{image:photo.asset,taken:photo.taken,asset:photo.asset}}:{...block,photo};
   }));
   for(const result of batch){if(result.status==="rejected")throw result.reason;blocks.push(result.value);}
  }
  const method=editingId?"PATCH":"POST",path="/api/journal"+(editingId?"?id="+editingId:""),body=JSON.stringify({...parsed,blocks});
  if(new TextEncoder().encode(body).length>JOURNAL_WRITE_BYTE_LIMIT)throw Error(t("The note and inline photos are too large to save. Reduce the photos or use R2 original storage. Your draft is still here.","日记和内嵌照片超过提交上限。可以减少照片或使用 R2 原图存储，草稿还在。"));
  const uncertain=(error:unknown)=>{
   const failure=requestFailure(error,requestOperation(path,method),true);
   if(!/\[EO:(?:network_offline|session_expired|account_changed|account_mismatch|access_denied)\]/i.test(failure.message))setSaveResultUnclear(true);
   return failure;
  };
  const response=await request(path,{method,headers:{"Content-Type":"application/json"},body}).catch(error=>{throw uncertain(error);});
  if(!response.ok){const cause=Error(await responseError(response,"Could not save journal"));if([408,502,504].includes(response.status))setSaveResultUnclear(true);throw cause;}
  const saved=await response.json().catch(error=>{throw uncertain(error);}) as JournalEntry;stillCurrent();setDirty(false);setDraft(null);setEntry(saved);setId(saved.id);setRevision(v=>v+1);if(onNavigate&&initialWrite)onNavigate("/journal/"+saved.id);else if(!onNavigate)window.history.replaceState({},"","/journal/"+saved.id);showSavedWithMoodSync(t("Saved","已保存"),hasMirroredMood(saved.blocks)||Boolean(editingId&&entry&&hasMirroredMood(entry.blocks)));
 }catch(e){setError(String(e instanceof Error?e.message:e));}finally{saving.current=false;setSubmitting(false);setBusy(false);}}
 async function loadMore(){
  const epoch=listEpoch.current;
  if(next===null||loading||pagination.current===epoch)return;
  pagination.current=epoch;setLoading(true);
  try{
   const offset=next, controller=new AbortController();
   const publish=(data:{items:JournalEntry[];next:number|null})=>{
    if(listEpoch.current!==epoch)return;
    setItems(old=>[...old.slice(0,offset),...data.items]);setNext(data.next);
   };
   const response=await readJournalResource(request,journalListUrl(sort,query,day,offset),controller.signal,publish);
   if(!response.ok){
    if(listEpoch.current===epoch&&[401,403].includes(response.status)){setItems([]);setNext(null);}
    throw Error(await responseError(response,"Could not load more"));
   }
   publish(await response.json());
  }catch(e){if(listEpoch.current===epoch){if(journalReadDenied(e)){setItems([]);setNext(null);}setError(String(e));}}
  finally{if(pagination.current===epoch)pagination.current=null;if(listEpoch.current===epoch)setLoading(false);}
 }
 async function showPhoto(block:Extract<JournalBlock,{kind:"photo"}>,index:number,value:JournalEntry){
  const reference=parseDayAsset(block.photo.image);
  const preview={url:reference?null:block.photo.image,caption:block.caption,index,entryId:value.id};
  setFull(preview);
  if(block.photo.asset||reference){
   try{const url=await viewJournalPhoto(request,value.id,index);setFull(current=>current===preview?{...preview,originalUrl:url}:current);}
   catch{setFull(current=>current===preview?{...preview,failed:true}:current);}
  }
 }
 async function deleteEntry(){if(!entry||busy)return;const stillCurrent=captureNativeSessionGuard();setBusy(true);try{const response=await request("/api/journal?id="+entry.id,{method:"DELETE"});if(!response.ok)throw Error("Could not delete entry");stillCurrent();setRemove(false);setRevision(v=>v+1);go(null);showSavedWithMoodSync(t("Deleted","已删除"),hasMirroredMood(entry.blocks));}catch(e){setError(String(e));}finally{setBusy(false);}}
 function copyMarkdown(){if(entry)void navigator.clipboard.writeText(journalMarkdown(entry)).then(()=>showActionToast(t("Markdown copied","Markdown 已复制"))).catch(()=>setError(t("Could not copy","复制失败")));}
 useEffect(()=>{if(!draft)return;const vv=window.visualViewport;if(!vv)return;const update=()=>setKeyboardOffset(Math.max(0,window.innerHeight-vv.height-vv.offsetTop));update();vv.addEventListener("resize",update);vv.addEventListener("scroll",update);return()=>{vv.removeEventListener("resize",update);vv.removeEventListener("scroll",update);};},[Boolean(draft)]);
 useEffect(()=>{const input=photoInput.current;if(!input)return;const cancel=()=>{setInsert(null);setKind(null);};input.addEventListener("cancel",cancel);return()=>input.removeEventListener("cancel",cancel);},[Boolean(draft)]);
 useLayoutEffect(()=>{if(!draft||!insertedRange||!editorRef.current)return;const editor=editorRef.current;return keepJournalInsertionVisible(editor,insertedRange.first,insertedRange.last,editor.querySelector<HTMLElement>("[data-journal-writing-toolbar]"));},[Boolean(draft),insertedRange]);
 const months=groupJournalEntries(items);
 const editingMood=editMoodIndex===null?null:draft?.blocks[editMoodIndex];
 const canEditSelectedMood=selectedBlock!==null&&draft?.blocks[selectedBlock]?.kind==="mood"&&
   (draft.blocks[selectedBlock] as MoodBlock).source==="manual";
 return <div className={"page "+styles.journal+(draft?" "+styles.writing:"")} data-journal-editing={draft?"true":undefined}>
  <PageNavigationBackAction onBack={draft?closeEdit:id?()=>go(null):null}/>
  {(draft||id)&&<BottomLogScope label={t("Write","写日记")} onClick={()=>edit()} disabled={Boolean(draft)}/>}
  <PageTitle>{draft?<span className={styles.metaHeading}><button type="button" aria-label={t("Edit date","编辑日期")} disabled={submitting} onClick={()=>setMetaPanel("date")}>{editorDateLabel(draft)}<Icon name="chevronDown"/></button><button type="button" aria-label={t("Edit time","编辑时间")} disabled={submitting} onClick={()=>setMetaPanel("time")}>{draft.time??t("Add time","添加时间")}<Icon name="chevronDown"/></button></span>:t("Journal","日记")}</PageTitle>
  <PageNavigationActions><div className={styles.actions}>{draft?null:id&&entry?<><button ref={moreAnchor} className={styles.headerIcon} type="button" aria-label={t("More","更多")} title={t("More","更多")} aria-haspopup="dialog" aria-expanded={menu} aria-controls={menu?moreId:undefined} onClick={()=>{setRemove(false);setMenu(open=>!open);}}><Icon name="more"/></button><button key="journal-edit" className={styles.headerIcon} type="button" aria-label={t("Edit","编辑")} title={t("Edit","编辑")} onClick={event=>{event.preventDefault();edit(entry);}}><Icon name="edit"/></button></>:!id?<PageLogAction label={t("Write","写日记")} onClick={()=>edit()}><Icon name="plus"/>{t("Write","写日记")}</PageLogAction>:null}</div></PageNavigationActions>
  {error&&(draft&&saveResultUnclear?<ErrorNotice details={error}>{t("Could not confirm the save. Your draft is still here. Check for the entry in Journal in another window before trying again.","暂时无法确认是否保存成功，草稿还在。先在另一个窗口检查 Journal 里有没有这条，再决定是否重试。")}</ErrorNotice>:<ErrorNotice>{error}</ErrorNotice>)}
  {draft?<form ref={editorRef} id="journal-editor" className={styles.writer} inert={submitting} aria-busy={submitting} onSubmit={save}><input ref={photoInput} type="file" accept="image/*" multiple hidden aria-label={t("Choose photos","选择照片")} onChange={addPhoto}/>
    {showTitle&&<input className={styles.titleInput} value={draft.title} placeholder={t("Title","标题")} maxLength={180} onChange={e=>change({title:e.target.value})} aria-label={t("Title","标题")}/>}
    {draft.blocks.map((block,index)=><div className={styles.editorBlock} data-journal-block={index} data-selected={selectedBlock===index?"true":undefined} key={index}>
     {block.kind==="text"?(activeText===index||!block.markdown?<textarea data-journal-index={index} aria-label={t("Markdown text","Markdown 正文")} ref={el=>{if(el){el.style.height="auto";el.style.height=Math.max(40,el.scrollHeight+2)+"px";}}} className={styles.textarea} value={block.markdown} placeholder={t("Write…","写点什么…")} onChange={e=>{rememberCursor(e.currentTarget,index);replaceBlock(index,{kind:"text",markdown:e.target.value});}} onSelect={e=>rememberCursor(e.currentTarget,index)} onFocus={e=>{setActiveText(index);rememberCursor(e.currentTarget,index);}} onBlur={e=>{rememberCursor(e.currentTarget,index);setActiveText(current=>current===index?null:current);}}/>:<div role="button" tabIndex={0} className={styles.editableMarkdown} aria-label={t("Edit text","编辑正文")} onClick={e=>{e.preventDefault();selectText(index);}} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();selectText(index);}}}><Card block={block} english={english} onNavigate={()=>{}}/></div>):<div role="button" tabIndex={0} className={styles.editableCard} aria-label={t("Select card","选择卡片")} onClickCapture={e=>{e.preventDefault();e.stopPropagation();setSelectedBlock(index);setActiveText(null);cursor.current=null;}} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();setSelectedBlock(index);setActiveText(null);cursor.current=null;}}}><Card block={block} english={english} onNavigate={()=>{}}/></div>}
    </div>)}
    <div className={styles.writingToolbar} data-journal-writing-toolbar style={{bottom:keyboardOffset?keyboardOffset+"px":undefined}}><div className={styles.writingTools} onPointerDown={e=>{const el=document.activeElement;if(el instanceof HTMLTextAreaElement&&el.dataset.journalIndex!==undefined){rememberCursor(el,Number(el.dataset.journalIndex));if((e.target as HTMLElement).closest("[data-format-tool]"))e.preventDefault();}}}>{editorTools==="format"?<><button type="button" data-format-tool aria-label={t("Close formatting","退出格式工具")} title={t("Close formatting","退出格式工具")} aria-pressed="true" onClick={()=>setEditorTools(null)}><span className={styles.formatHeading}>Aa</span></button><button type="button" data-format-tool aria-label={t("Bold","粗体")} title={t("Bold","粗体")} onClick={()=>formatText("**","**")}><Bold weight="Outline"/></button><button type="button" data-format-tool aria-label={t("Italic","斜体")} title={t("Italic","斜体")} onClick={()=>formatText("*","*")}><Italic weight="Outline"/></button><button type="button" data-format-tool aria-label={t("Heading","小标题")} title={t("Heading","小标题")} onClick={()=>formatText("## ","",true)}><span className={styles.formatHeading}>H₂</span></button><button type="button" data-format-tool aria-label={t("Quote","引用")} title={t("Quote","引用")} onClick={()=>formatText("> ","",true)}><QuoteDown weight="Outline"/></button><button type="button" data-format-tool aria-label={t("List","列表")} title={t("List","列表")} onClick={()=>formatText("- ","",true)}><UnorderedList weight="Outline"/></button><button type="button" data-format-tool aria-label={t("Checklist","待办列表")} title={t("Checklist","待办列表")} onClick={()=>formatText("- [ ] ","",true)}><Checklist weight="Outline"/></button><button type="button" data-format-tool aria-label={t("Title","标题")} title={t("Title","标题")} onClick={()=>{setShowTitle(true);setEditorTools(null);}}><span className={styles.formatHeading}>T</span></button></>:<><button type="button" aria-label={t("Finish typing","收起键盘")} title={t("Finish typing","收起键盘")} onClick={()=>{if(document.activeElement instanceof HTMLElement)document.activeElement.blur();setActiveText(null);}}><Keyboard weight="Outline"/></button>
      <button type="button" aria-label={t("Format text","文字格式")} title={t("Format text","文字格式")} data-format-tool onClick={()=>setEditorTools("format")}><span className={styles.formatHeading}>Aa</span></button>
      <button type="button" aria-label={t("Insert photo","插入照片")} title={t("Insert photo","插入照片")} onClick={()=>openInsert(undefined,"photo")}><ImageGlyph weight="Outline"/></button>
      <button type="button" aria-label={t("Insert music","插入音乐")} title={t("Insert music","插入音乐")} onClick={()=>openInsert(undefined,"music")}><Music weight="Outline"/></button>
      <button type="button" aria-label={t("Insert mood","插入心情")} title={t("Insert mood","插入心情")} onClick={()=>openInsert(undefined,"mood")}><SmileCircle weight="Outline"/></button>
      <button type="button" aria-label={t("Insert workout","插入训练")} title={t("Insert workout","插入训练")} onClick={()=>openInsert(undefined,"workout")}><Icon name="health"/></button>
      <button type="button" aria-label={t("Insert relations","插入来往")} title={t("Insert relations","插入来往")} onClick={()=>openInsert(undefined,"relation")}><Icon name="people"/></button>
      <button type="button" aria-label={t("Insert location","插入地点")} title={t("Insert location","插入地点")} onClick={()=>openInsert(undefined,"location")}><MapPoint weight="Outline"/></button>
      <button type="button" aria-label={t("More tools","更多工具")} title={t("More tools","更多工具")} onClick={()=>setEditorTools("block")}><Icon name="more"/></button></>}
      </div><button className={styles.saveWriting} type="submit" aria-label={t("Save","保存")} title={t("Save","保存")} disabled={busy||(!draft.title.trim()&&!draft.blocks.some(b=>b.kind!=="text"||b.markdown.trim()))}><Icon name="check"/></button></div>
  </form>:id?<>{loading&&!entry?<div className="page-loading"/>:entry?<><article className={styles.paper} data-no-translate><div className={styles.meta}>{caption(entry,english)}</div>{titleText(entry)&&<h2 className={styles.readTitle}>{entry.title}</h2>}{entry.blocks.map((block,index)=><Card key={index} block={block} english={english} onPhoto={block.kind==="photo"?()=>void showPhoto(block,index,entry):undefined} onNavigate={navigate}/>)}</article></>:null}</>:<>
    <div className={styles.filters}><label className={styles.search}><Icon name="search"/><input placeholder={t("Search","搜索")} aria-label={t("Search journal","搜索日记")} value={query} onChange={e=>setQuery(e.target.value)}/></label><div className={styles.dateFilter} data-date-selected={day?"true":undefined}><DateTimeInput type="date" aria-label={day?t("Filter date: ","按日期筛选：")+day:t("Filter date","按日期筛选")} value={day} onChange={e=>setDay(e.target.value)}/><span className={styles.dateFilterFace} aria-hidden="true"><Icon name="calendar"/>{day&&<small>{day.slice(5).replace("-","/")}</small>}</span></div><button className={styles.sortFilter} type="button" onClick={()=>setSort(s=>s==="asc"?"desc":"asc")}>{sort==="desc"?t("Newest","最新"):t("Oldest","最早")}</button></div>
    {months.map(({month,days})=><section className={styles.monthGroup} key={month}>
      <h2 className={styles.month}>{new Intl.DateTimeFormat(english?"en":"zh-CN",{year:"numeric",month:"long",timeZone:"UTC"}).format(new Date(month+"-01T12:00:00Z"))}</h2>
      {days.map(({date,items:entries})=>{
       const firstEnd=entries[0].endDate===date?null:entries[0].endDate;
       const commonEnd=entries.every(item=>(item.endDate===date?null:item.endDate)===firstEnd)?firstEnd:null;
       const label=journalDayLabel(date,commonEnd,english);
       return <section key={date} className={styles.dayGroup}>
        <h3 className={styles.dayHeading}><span>{label.day}</span><small>{label.weekday}</small></h3>
        {entries.map(item=><article key={item.id} className={styles.entry}><a className={styles.entryLink} href={"/journal/"+item.id} aria-label={[item.title,caption(item,english)].filter(Boolean).join(" · ")} onClick={e=>{if(e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;e.preventDefault();go(item.id);}}/><div className={styles.entryPreview} inert>
         {(item.time||item.endDate&&item.endDate!==date&&item.endDate!==commonEnd)&&<div className={styles.meta}>{[item.endDate&&item.endDate!==date&&item.endDate!==commonEnd?(english?"Through ":"至 ")+item.endDate:null,item.time].filter(Boolean).join(" · ")}</div>}
         {item.title&&<h2>{item.title}</h2>}<EntryPreviewBlocks blocks={item.blocks} english={english} onNavigate={navigate}/></div></article>)}
       </section>;
      })}
    </section>)}
    {!items.length&&!loading&&<div className={styles.empty}><Icon name="chronicle"/><span>{t("No journal entries","暂无日记")}</span></div>}
    {next!==null&&<button className="button secondary" disabled={loading} type="button" onClick={()=>void loadMore()}>{t("Load more","加载更多")}</button>}
  </>}
  {metaPanel&&draft&&<FormSheet title={metaPanel==="date"?t("Date","日期"):t("Time","时间")} onClose={()=>setMetaPanel(null)}><div className={styles.metaEditor}>{metaPanel==="date"?<><label className="field">{t("Date","日期")}<DateTimeInput type="date" value={draft.date} onChange={e=>{const date=e.target.value;if(date)change({date,endDate:draft.endDate&&draft.endDate<date?date:draft.endDate});}}/></label>{draft.endDate!==null?<><label className="field">{t("End date","结束日期")}<DateTimeInput type="date" min={draft.date} value={draft.endDate} onChange={e=>change({endDate:e.target.value||null})}/></label><button type="button" className="button secondary" onClick={()=>change({endDate:null})}>{t("Single day","仅一天")}</button></>:<button type="button" className="button secondary" onClick={()=>change({endDate:draft.date})}>{t("Date range","日期范围")}</button>}</>:<><label className="field">{t("Time","时间")}<DateTimeInput type="time" value={draft.time??""} onChange={e=>change({time:e.target.value||null})}/></label><button type="button" className="button secondary" onClick={()=>{change({time:null});setMetaPanel(null);}}>{t("No specific time","不指定时间")}</button></>}<button type="button" className="button primary" onClick={()=>setMetaPanel(null)}>{t("Done","完成")}</button></div></FormSheet>}
  {editorTools==="block"&&draft&&<FormSheet title={t("Tools","工具")} onClose={()=>setEditorTools(null)}><div className={styles.editorToolGrid}><><button type="button" className="button secondary" onClick={insertText}>{t("Add text","添加文字")}</button><button type="button" className="button secondary" onClick={()=>{setEditorTools(null);openInsert();}}>{t("Insert card","插入卡片")}</button>{selectedBlock!==null&&<>{canEditSelectedMood&&<button type="button" className="button secondary" onClick={()=>{setEditorTools(null);setEditMoodIndex(selectedBlock);}}>{t("Edit mood","编辑心情")}</button>}<button type="button" className="button secondary" disabled={selectedBlock===0} onClick={()=>swap(selectedBlock,-1)}>{t("Move up","上移")}</button><button type="button" className="button secondary" disabled={selectedBlock===draft.blocks.length-1} onClick={()=>swap(selectedBlock,1)}>{t("Move down","下移")}</button><button type="button" className="button danger" data-delete="action" onClick={removeBlock}>{t("Remove block","移除内容块")}</button></>}</></div></FormSheet>}
  {editMoodIndex!==null&&draft&&editingMood?.kind==="mood"&&editingMood.source==="manual"&&<FormSheet title={t("Edit mood","编辑心情")} onClose={()=>setEditMoodIndex(null)}>
    <JournalMoodEditor date={draft.date} entryTime={draft.time} request={request} english={english} initial={editingMood} add={block=>{replaceBlock(editMoodIndex,block);setEditMoodIndex(null);}}/>
  </FormSheet>}
  {insert&&kind!=="photo"&&<FormSheet title={kind?promptName(kind,english):t("Insert","插入")} onClose={()=>{setInsert(null);setKind(null);}} busy={busy}>
    {!kind?<div className={styles.insertGrid}>{(Object.keys(names) as Kind[]).map(value=><button type="button" key={value} onClick={()=>value==="photo"?openInsert(undefined,"photo"):setKind(value)}><Icon name={icons[value]}/><strong>{promptName(value,english)}</strong></button>)}</div>:kind==="mood"?<JournalMoodEditor date={draft?.date??currentLocalDate()} entryTime={draft?.time??null} request={request} english={english} importedIds={importedMoodIds(draft?.blocks??[])} add={addBlock}/>:<InsertCard key={kind} kind={kind} date={draft?.date??currentLocalDate()} endDate={draft?.endDate??null} request={request} english={english} add={addBlock}/>}
  </FormSheet>}
  {full&&<FormSheet title={t("Photo","照片")} onClose={()=>setFull(null)}><div className={styles.largePhoto}>{!full.originalLoaded&&(full.url?<img src={full.url} alt={full.caption??""}/>:<p role="status">{full.failed?t("Photo unavailable. Close and try again.","照片暂不可用，可关闭后重试。"):t("Loading photo…","正在加载照片…")}</p>)}{full.originalUrl&&<img src={full.originalUrl} alt={full.caption??""} referrerPolicy="no-referrer" style={full.originalLoaded?undefined:{display:"none"}} onLoad={()=>setFull(current=>current===full&&!current.originalLoaded?{...current,originalLoaded:true}:current)} onError={()=>setFull(current=>current===full?{...current,originalUrl:undefined,originalLoaded:false,failed:true}:current)}/>}{full.caption&&<p>{full.caption}</p>}</div></FormSheet>}
  {discard&&<FormSheet title={t("Discard changes?","放弃未保存的修改？")} onClose={()=>setDiscard(false)}><button className="button danger" type="button" onClick={()=>{setDiscard(false);setDirty(false);setDraft(null);if(initialWrite){if(onNavigate)onNavigate("/journal");else window.history.replaceState({},"","/journal");}}}>{t("Discard","放弃")}</button></FormSheet>}
  {menu&&entry&&!draft&&<JournalActionsPopup anchor={moreAnchor} id={moreId} english={english} confirming={remove} busy={busy} onClose={()=>{setMenu(false);setRemove(false);}} onCopy={()=>{copyMarkdown();setMenu(false);moreAnchor.current?.focus({preventScroll:true});}} onConfirm={()=>setRemove(true)} onCancel={()=>setRemove(false)} onDelete={()=>void deleteEntry()}/>}
 </div>;
}

function InsertCard({kind,date,endDate,request,english,add}:{kind:Exclude<Kind,"photo"|"mood">;date:string;endDate:string|null;request:ReturnType<typeof useBusinessRequest>;english:boolean;add:(block:JournalBlock)=>void}){
 const t=(en:string,zh:string)=>english?en:zh,[title,setTitle]=useState(""),[detail,setDetail]=useState(""),[url,setUrl]=useState(""),[artwork,setArtwork]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState(""),[records,setRecords]=useState<Array<TrainingLog|RelationEvent>>([]);
 const [people,setPeople]=useState<RelationPerson[]>([]),[recordLoading,setRecordLoading]=useState(false);
 useEffect(()=>{if(kind!=="workout"&&kind!=="relation")return;let alive=true;setRecords([]);setPeople([]);setRecordLoading(true);setError("");
 const path=kind==="workout"?"/api/health/training?date="+date:"/api/relations/events?"+new URLSearchParams({from:dateRange(date).from,to:dateRange(endDate??date).to,limit:"500"});
 const read=async(path:string)=>{const r=await request(path);if(!r.ok)throw Error(await responseError(r,"Could not load records"));return r.json();};
 void Promise.all([read(path),kind==="relation"?read("/api/relations/people?archived=true"):Promise.resolve([])]).then(([value,participants])=>{if(alive){if(Array.isArray(value))setRecords(value);if(Array.isArray(participants))setPeople(participants);}}).catch(e=>{if(alive)setError(e instanceof Error?e.message:String(e));}).finally(()=>{if(alive)setRecordLoading(false);});
 return()=>{alive=false;};},[kind,date,endDate,request]);
 const lookupRevision=useRef(0);
 function changeMusicUrl(next:string){lookupRevision.current++;setBusy(false);setError("");setUrl(next);setArtwork("");setTitle("");setDetail("");}
 async function lookup(){
  const revision=++lookupRevision.current;
  setError("");setBusy(true);
  try{
   const r=await request("/api/journal?music=1",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({url})});
   if(!r.ok)throw new Error(t("Link details unavailable. You can enter them manually.","无法读取链接，可以手动填写。"));
   const value=await r.json();if(revision!==lookupRevision.current)return;
   setTitle(value.title);setDetail(value.artist??"");setArtwork(value.artwork??"");
  }catch(e){if(revision===lookupRevision.current)setError(e instanceof Error?e.message:String(e));}
  finally{if(revision===lookupRevision.current)setBusy(false);}
 }
 function submit(e:FormEvent){e.preventDefault();try{
  const value=kind==="music"?{kind,url,title,artist:detail,...(artwork?{artwork}:{})}:{kind:"location",title,detail};
  add(parseJournalDraft({date,title:"",blocks:[value]}).blocks[0]);
 }catch(e){setError(e instanceof Error?e.message:String(e));}}
 return <div className={styles.insertForm}>{error&&<ErrorNotice>{error}</ErrorNotice>}
  {kind==="music"?<form onSubmit={submit}><label className="field">{t("Share link","分享链接")}<input type="url" value={url} onChange={e=>changeMusicUrl(e.target.value)} required placeholder="https://music.apple.com/…"/></label><button type="button" className="button secondary" disabled={!url.trim()||busy} onClick={()=>void lookup()}>{busy?t("Loading…","读取中…"):t("Get card","获取卡片")}</button><label className="field">{t("Song / album","歌曲／专辑")}<input disabled={busy} value={title} onChange={e=>setTitle(e.target.value)} required/></label><label className="field">{t("Artist (optional)","歌手（可选）")}<input disabled={busy} value={detail} onChange={e=>setDetail(e.target.value)}/></label>{title&&url&&<Card block={{kind:"music",url,title,artist:detail,artwork}} english={english} onNavigate={()=>{}}/>}<button type="submit" className="button primary" disabled={busy||!title.trim()||!url.trim()}>{t("Insert","插入")}</button></form>:
   kind==="workout"?<div className={styles.records}>{records.map(row=>{const item=row as TrainingLog;const name=item.course||item.trainingContent||t("Workout","训练");const info=[item.durationMinutes?item.durationMinutes+" min":"",item.trainingType].filter(Boolean).join(" · ");return <button key={item.id} type="button" className="button secondary" onClick={()=>add({kind:"workout",referenceId:item.id,title:name,detail:info})}>{name} {info&&<small>{info}</small>}</button>})}{!records.length&&<p>{t("No workouts on this date","当天没有训练记录")}</p>}</div>:
   kind==="relation"?<div className={styles.records}>{recordLoading?<p role="status">{t("Loading…","加载中…")}</p>:records.map(row=>{const item=row as RelationEvent;const ids=[...new Set(item.parties.filter(p=>p.partyType==="person"&&p.personId!==null).map(p=>p.personId!))];const names=ids.map(id=>{const person=people.find(p=>p.id===id);return person?.name||person?.nickname||t("Unknown person","未知人物")+" #"+id;}).join(" · ")||t("No participants","无参与人");const local=zonedDateParts(item.occurredAt),when=local.date+(item.occurredHasExplicitTime?" "+local.time:"");return <button key={item.id} type="button" className={"button secondary "+styles.relationChoice} onClick={()=>add({kind:"relation",referenceId:item.id,title:item.title,detail:[names,when].join(" · "),...(ids[0]?{personId:ids[0]}:{})})}><span><strong>{names}</strong><small>{item.title}</small></span>{(endDate?when:item.occurredHasExplicitTime?local.time:"")&&<small>{endDate?when:local.time}</small>}</button>})}{!recordLoading&&!error&&!records.length&&<p>{t("No encounters on this date","所选日期没有往来记录")}</p>}</div>:
   <form onSubmit={submit}><label className="field">{t("Place","地点")}<input value={title} required onChange={e=>setTitle(e.target.value)}/></label><label className="field">{t("Address (optional)","地址（可选）")}<input value={detail} onChange={e=>setDetail(e.target.value)}/></label><button type="submit" className="button primary" disabled={!title.trim()}>{t("Insert","插入")}</button></form>}
 </div>;
}
