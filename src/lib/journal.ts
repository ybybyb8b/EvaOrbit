import {validMemoryDate,type DayPhoto} from "./day-memory.ts";
import {compactJournalText,journalTimelineExcerpt} from "./journal-preview-text.ts";
import {parseDayAsset} from "./day-r2-ref.ts";
import {MOOD_VALENCE,MOOD_ENERGY,MOOD_LABELS,MOOD_ASSOCIATIONS,UUID_PATTERN,type JournalMoodEnergy,type JournalMoodKind,type MoodValenceCode,type MoodLabelCode,type MoodAssociationCode} from "./journal-mood.ts";
import {isSpotifyJournalArtworkHost} from "./journal-artwork-url.ts";
import {ValidationError} from "./validation.ts";
import {dateInEvaOrbit,shiftDate,zonedDateTimeToUtc} from "./time.ts";
import type {TimelineEvent} from "./types.ts";

export const JOURNAL_WRITE_BYTE_LIMIT=4_000_000;

export type JournalBlock =
 | {kind:"text";markdown:string}
 | {kind:"photo";photo:DayPhoto;caption?:string;previewAspect?:number}
 | {kind:"music";url:string;title:string;artist:string;artwork?:string}
 | {kind:"mood";label:string;associations:string;score:number|null;time?:string;referenceId?:number;energy?:JournalMoodEnergy;moodKind?:JournalMoodKind;valenceCode?:MoodValenceCode;labelCodes?:MoodLabelCode[];associationCodes?:MoodAssociationCode[];source?:"manual"|"apple_health"|"evaorbit_daily";healthKitMirrorId?:string;healthKitSampleId?:string}
 | {kind:"workout";referenceId:number;title:string;detail:string}
 | {kind:"relation";referenceId:number;title:string;detail:string;personId?:number}
 | {kind:"location";title:string;detail:string};
export type JournalDraft={date:string;endDate:string|null;time:string|null;title:string;blocks:JournalBlock[]};
export type JournalEntry=JournalDraft&{id:number;createdAt:string;updatedAt:string};
export type JournalQuery={from?:string;to?:string;search?:string;sort?:"asc"|"desc";offset?:number;limit?:number;id?:number};
const fail=(message:string):never=>{throw new ValidationError(message)};
function obj(raw:unknown):Record<string,unknown>{if(!raw||typeof raw!=="object"||Array.isArray(raw))return fail("Invalid journal content");return raw as Record<string,unknown>;}
function str(raw:unknown,max:number,required=false){if(typeof raw!=="string"||raw.length>max||raw.includes("\0")||required&&!raw.trim())return fail("Invalid journal content");return raw;}
function id(raw:unknown){if(typeof raw!=="number"||!Number.isSafeInteger(raw)||raw<=0)return fail("Invalid journal reference");return raw;}
export function validJournalTime(value:unknown):value is string{return typeof value==="string"&&/^([01]\d|2[0-3]):[0-5]\d$/.test(value);}
export function musicLink(raw:unknown){
 const value=str(raw,2048,true);let u:URL;try{u=new URL(value);}catch{return fail("Choose an Apple Music or Spotify sharing link");}
 if(u.protocol!=="https:"||u.username||u.password||u.port)return fail("Invalid music link");
 if(u.hostname==="music.apple.com"&&/^\/[a-z]{2}\/(album|song|playlist|artist)\//i.test(u.pathname))return u.href;
 if(u.hostname==="open.spotify.com"&&/^\/(?:intl-[a-z-]+\/)?(track|album|playlist|artist|episode)\/[a-z0-9]+\/?$/i.test(u.pathname))return u.href;
 return fail("Choose an Apple Music or Spotify sharing link");
}
function musicArtwork(raw:unknown){
 if(raw==null||raw==="")return undefined;let url:URL;try{url=new URL(str(raw,2048));}catch{return fail("Invalid artwork link");}
 const host=url.hostname;
 if(url.protocol!=="https:"||url.username||url.password||url.port||!(host==="is1-ssl.mzstatic.com"||host.endsWith(".mzstatic.com")||isSpotifyJournalArtworkHost(host)||host.endsWith(".scdn.co")))return fail("Invalid artwork link");
 return url.href;
}
export function parseJournalDraft(raw:unknown):JournalDraft{
 const row=obj(raw);
 if(!validMemoryDate(row.date)||row.endDate!=null&&(!validMemoryDate(row.endDate)||row.endDate<row.date)||row.time!=null&&!validJournalTime(row.time))return fail("Invalid journal date or time");
 const date=row.date,endDate=row.endDate===date?null:(row.endDate??null) as string|null,time=(row.time??null) as string|null;
 const title=str(row.title??"",180).trim();
 if(!Array.isArray(row.blocks)||row.blocks.length>100)return fail("Too many journal blocks");
 const blocks:JournalBlock[]=[];const mirrorIds=new Set<string>(),sampleIds=new Set<string>();let textLength=0,photos=0;
 for(const rawBlock of row.blocks){const b=obj(rawBlock);
  if(b.kind==="text"){const markdown=str(b.markdown,64_000);textLength+=markdown.length;if(markdown.trim())blocks.push({kind:"text",markdown});}
  else if(b.kind==="photo"){if(++photos>20)return fail("Too many journal photos");const photo=obj(b.photo);const image=str(photo.image,500_000,true);if(!parseDayAsset(image)&&!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(image))return fail("Invalid journal photo");const asset=photo.asset;if(asset!==undefined&&!parseDayAsset(asset))return fail("Invalid journal photo");if(photo.taken!==null&&!validMemoryDate(photo.taken))return fail("Invalid photo date");blocks.push({kind:"photo",photo:{image,taken:photo.taken as string|null,...(asset?{asset:String(asset)}:{})},...(b.caption?{caption:str(b.caption,500)}:{})});}
  else if(b.kind==="music"){const artwork=musicArtwork(b.artwork);blocks.push({kind:"music",url:musicLink(b.url),title:str(b.title,300,true),artist:str(b.artist??"",300),...(artwork?{artwork}:{})});}
  else if(b.kind==="mood"){
   if(b.score!==null&&(!Number.isFinite(b.score)||Number(b.score)<-1||Number(b.score)>1))return fail("Invalid mood");
   if(b.time!=null&&!validJournalTime(b.time))return fail("Invalid mood time");
   const energy=b.energy===undefined?undefined:b.energy;
   if(energy!==undefined&&!MOOD_ENERGY.some(v=>v.level===energy))return fail("Invalid mood energy");
   const moodKind=b.moodKind;if(moodKind!==undefined&&moodKind!=="momentaryEmotion"&&moodKind!=="dailyMood")return fail("Invalid mood kind");
   if(moodKind==="dailyMood"&&b.time)return fail("Daily mood cannot specify a moment");
   const valenceCode=b.valenceCode;if(valenceCode!==undefined&&!MOOD_VALENCE.some(v=>v.code===valenceCode))return fail("Invalid valence classification");
   const source=b.source;if(source!==undefined&&source!=="manual"&&source!=="apple_health"&&source!=="evaorbit_daily")return fail("Invalid mood source");
   const codes=<T extends string>(value:unknown,allowed:Record<T,string>):T[]|undefined=>{
      if(value===undefined)return undefined;
      if(!Array.isArray(value)||value.length>Object.keys(allowed).length||value.some(item=>typeof item!=="string"||!Object.hasOwn(allowed,item)))return fail("Invalid mood codes");
      return [...new Set(value)] as T[];
   };
   const labelCodes=codes(b.labelCodes,MOOD_LABELS),associationCodes=codes(b.associationCodes,MOOD_ASSOCIATIONS);
   let healthKitMirrorId:string|undefined,healthKitSampleId:string|undefined;
   if(b.healthKitMirrorId!==undefined){
     if(source!=="manual"||b.score===null||!moodKind||moodKind==="momentaryEmotion"&&!(b.time||time)||typeof b.healthKitMirrorId!=="string"||!UUID_PATTERN.test(b.healthKitMirrorId))return fail("Only timed moments or daily moods can be shared with Apple Health");
     healthKitMirrorId=b.healthKitMirrorId.toLowerCase();
     if(mirrorIds.has(healthKitMirrorId))return fail("Duplicate Journal mood mirror");
     mirrorIds.add(healthKitMirrorId);
   }
   if(b.healthKitSampleId!==undefined){
     if(source!=="apple_health"||typeof b.healthKitSampleId!=="string"||!UUID_PATTERN.test(b.healthKitSampleId))return fail("Invalid Apple Health mood reference");
     healthKitSampleId=b.healthKitSampleId.toLowerCase();
     if(sampleIds.has(healthKitSampleId))return fail("This Apple Health mood is already included");
     sampleIds.add(healthKitSampleId);
   }
   blocks.push({kind:"mood",label:str(b.label,120,true),associations:str(b.associations??"",200),score:b.score as number|null,...(b.time?{time:String(b.time)}:{}),...(b.referenceId?{referenceId:id(b.referenceId)}:{}),...(energy!==undefined?{energy:energy as JournalMoodEnergy}:{}),...(moodKind?{moodKind}:{}),...(valenceCode?{valenceCode:valenceCode as MoodValenceCode}:{}),...(source?{source}:{}),...(healthKitMirrorId?{healthKitMirrorId}:{}),...(healthKitSampleId?{healthKitSampleId}:{}),...(labelCodes?{labelCodes}:{}),...(associationCodes?{associationCodes}:{})});
  }
  else if(b.kind==="workout"||b.kind==="relation"){const shared={referenceId:id(b.referenceId),title:str(b.title,300,true),detail:str(b.detail??"",500)};blocks.push(b.kind==="workout"?{kind:"workout",...shared}:{kind:"relation",...shared,...(b.personId?{personId:id(b.personId)}:{})});}
  else if(b.kind==="location"){blocks.push({kind:"location",title:str(b.title,300,true),detail:str(b.detail??"",500)});}
  else return fail("Unknown journal block");
 }
 if(textLength>64_000||(!title&&!blocks.length))return fail("Write something or insert a card");
 return {date,endDate,time,title,blocks};
}
export type JournalWidgetSummary={id:number;date:string;endDate:string|null;title:string;excerpt:string;kind:JournalBlock["kind"]|null};
export function journalWidgetSummary(entry:JournalEntry|null,showPreview:boolean):JournalWidgetSummary|null{
 if(!entry)return null;
 const kind=entry.blocks[0]?.kind??null;
 const raw=entry.blocks.find((b):b is Extract<JournalBlock,{kind:"text"}>=>b.kind==="text"&&Boolean(b.markdown.trim()))?.markdown??"";
 const excerpt=raw.replace(/!\[[^\]]*\]\([^)]*\)/g,"").replace(/\[([^\]]+)\]\([^)]*\)/g,"$1").replace(/^[\s#>*\-]+/gm,"").replace(/[*_~`]/g,"").replace(/\s+/g," ").trim().slice(0,110);
 return {id:entry.id,date:entry.date,endDate:entry.endDate,title:showPreview?entry.title.slice(0,100):"",excerpt:showPreview?excerpt:"",kind:showPreview?kind:null};
}
export function journalProjection(draft:JournalDraft){return [draft.title,...draft.blocks.map(b=>b.kind==="text"?b.markdown:b.kind==="photo"?b.caption??"Photo":b.kind==="mood"?[b.label,b.associations].filter(Boolean).join(" "):b.title)].filter(Boolean).join("\n\n").slice(0,10000)||"Journal";}
export function journalRow(row:Record<string,unknown>):JournalEntry{
 const payload=typeof row.journal_payload==="string"?JSON.parse(row.journal_payload):row.journal_payload;
 const entry=parseJournalDraft({date:row.date,endDate:row.journal_end_date??null,time:row.journal_time??null,...(payload as Record<string,unknown>)});
 return {...entry,id:Number(row.id),createdAt:String(row.created_at),updatedAt:String(row.updated_at)};
}
export function journalFields(draft:JournalDraft){return{date:draft.date,journal_end_date:draft.endDate??draft.date,journal_time:draft.time,journal_payload:{title:draft.title,blocks:draft.blocks},content:journalProjection(draft),has_full_diary:true};}
export function journalMarkdown(entry:JournalDraft){
 const front=["---","date: "+entry.date,...(entry.endDate?["end_date: "+entry.endDate]:[]),...(entry.time?["time: "+entry.time]:[]),"---",""];
 return [...front,...(entry.title?["# "+entry.title,""]:[]),...entry.blocks.map(b=>{if(b.kind==="text")return b.markdown;if(b.kind==="photo")return "![Photo]("+(b.photo.asset??b.photo.image)+")"+(b.caption?"\n"+b.caption:"");if(b.kind==="music")return "["+b.title.replace(/[\[\]]/g,"")+"]("+b.url+")"+(b.artist?" · "+b.artist:"");if(b.kind==="mood")return "Mood: "+b.label+(b.associations?" · "+b.associations:"")+(b.energy!==undefined?" · Energy "+b.energy:"")+(b.time?" · "+b.time:"");return b.title+(b.detail?" · "+b.detail:"");})].join("\n\n");
}
export function buildJournalTimeline(entries:JournalEntry[],range:{from:string;to:string}):TimelineEvent[]{
 const first=dateInEvaOrbit(new Date(range.from)),last=dateInEvaOrbit(new Date(new Date(range.to).getTime()-1)),events:TimelineEvent[]=[];
 for(const entry of entries){
  const start=entry.date>first?entry.date:first,end=(entry.endDate??entry.date)<last?(entry.endDate??entry.date):last;
  if(start>end)continue;
  const title=compactJournalText(entry.title,112);
  let excerpt="",musicTitle="",photoCount=0;
  for(const block of entry.blocks){
   if(!title&&!excerpt&&block.kind==="text")excerpt=journalTimelineExcerpt(block.markdown);
   if(!musicTitle&&block.kind==="music")musicTitle=compactJournalText(block.title,112);
   if(block.kind==="photo")photoCount++;
  }
  for(let day=start;day<=end;day=shiftDate(day,1)){const hasTime=day===entry.date&&!!entry.time;events.push({id:"journal:"+entry.id+":"+day,sourceType:"journal",sourceId:entry.id,eventType:"journal.written",title:title||"Journal",detail:entry.endDate?entry.date+" – "+entry.endDate:"",occurredAt:zonedDateTimeToUtc(day,hasTime?entry.time!:"12:00"),hasExplicitTime:hasTime,endAt:null,href:"/journal/"+entry.id,relatedPeople:[],relatedPets:[],metadata:{timelineDate:day,journalStart:entry.date,journalEnd:entry.endDate,hasTitle:Boolean(title),...(excerpt?{journalExcerpt:excerpt}:{}),...(musicTitle?{journalMusicTitle:musicTitle}:{}),...(photoCount?{journalPhotoCount:photoCount}:{})}});}
 }
 return events;
}
