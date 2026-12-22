import {calendarDayDifference} from "./important-dates.ts";

export const photoTrial = {count:3, edge:1600, targetBytes:250*1024};
export type DayPhoto = {image:string; taken:string|null; asset?:string};
export type DayMemorySource = {id:number;excerpt:string;passages?:string[]};
export const maxMemoryPassages=24;
export type DayMemoryInput = {
  date:string; note:string; album:string; photos:DayPhoto[];
  source:DayMemorySource|null;
};
export type DayMemory = DayMemoryInput & {id:number};

export function memoryDay(start:string,date:string,english:boolean){
  const diff=calendarDayDifference(start,date);
  if(diff<0)return english?`${-diff} day${diff===-1?"":"s"} before`:`纪念日前 ${-diff} 天`;
  return english?`Day ${(diff+1).toLocaleString("en-US")}`:`第 ${diff+1} 天`;
}

export type MemoryPhotoEntry={photo:DayPhoto;memoryId:number;date:string;index:number};

export function photosForMemory(memory:DayMemory):MemoryPhotoEntry[]{
  return memory.photos.map((photo,index)=>({photo,memoryId:memory.id,date:photo.taken??memory.date,index}));
}

export function memoryPhotoWall(memories:DayMemory[]){
  return memories.flatMap(photosForMemory).sort((a,b)=>b.date.localeCompare(a.date)||b.memoryId-a.memoryId||a.index-b.index);
}

export function splitMemory(input:DayMemoryInput){
  const dates=[...new Set(input.photos.map(photo=>photo.taken??input.date))];
  // Attach the single note and excerpt only to the chosen date.
  return dates.map(date=>({...input,date,photos:input.photos.filter(p=>(p.taken??input.date)===date),
    ...(date===input.date?{}:{note:"",source:null})}));
}

export function chroniclePassages(markdown:string):string[]{
  const maxLength=700;
  const whole=markdown.replaceAll("\r\n","\n").trim();
  if(!whole)return [];
  const paragraphs=whole.split(/\n[ \t]*\n+/).flatMap(block=>block.split(/(?:^|\n)[ \t]{0,3}#{1,6}[ \t]+[^\n]*(?:\n|$)/))
    .map(value=>value.trim()).filter(value=>value&&!/^[-*_]{3,}$/.test(value));
  const segmenter=new Intl.Segmenter(undefined,{granularity:"sentence"});
  const passages=paragraphs.flatMap(paragraph=>{
    if(paragraph!==whole&&paragraph.length<=maxLength)return [paragraph];
    return [...segmenter.segment(paragraph)].flatMap(({segment})=>{
      const text=segment.trim();
      if(text.length<=maxLength)return [text];
      const pieces:string[]=[];
      let rest=text;
      while(rest.length>maxLength){
        const boundary=rest.lastIndexOf(" ",maxLength);
        const end=boundary>maxLength/2?boundary:
          /[\uD800-\uDBFF]/.test(rest[maxLength-1])?maxLength-1:maxLength;
        pieces.push(rest.slice(0,end).trim());rest=rest.slice(end).trimStart();
      }
      if(rest)pieces.push(rest.trim());
      return pieces;
    });
  });
  return passages.filter(passage=>passage&&passage!==whole);
}

export function memorySourcePassages(source:DayMemorySource){
  return source.passages?.length?source.passages:[source.excerpt];
}

export function memorySourceSummary(source:DayMemorySource){
  const passages=memorySourcePassages(source);
  const chars=Array.from(passages[0].replace(/\s+/g," ").trim());
  return chars.slice(0,120).join("")+(chars.length>120||passages.length>1?"…":"");
}

export function parseDayMemorySource(value:unknown):DayMemorySource|null|undefined{
  if(value===null)return null;
  if(!value||typeof value!=="object")return;
  const {id,excerpt,passages}=value as DayMemorySource;
  if(!Number.isSafeInteger(id)||id<1||typeof excerpt!=="string"||!excerpt.trim()||excerpt.length>1000)return;
  if(passages===undefined)return {id,excerpt};
  if(!Array.isArray(passages)||!passages.length||passages.length>maxMemoryPassages||passages[0]!==excerpt||
    passages.some(p=>typeof p!=="string"||!p.trim()||p.length>700)||new Set(passages).size!==passages.length)return;
  return {id,excerpt,passages};
}

export function matchesChronicleSource(markdown:string,source:DayMemorySource){
  if(source.passages){
    const options=chroniclePassages(markdown);
    return source.passages.every(passage=>options.includes(passage));
  }
  const text=markdown.replaceAll("\r\n","\n");
  return text.includes(source.excerpt)&&text.trim()!==source.excerpt.trim();
}

export function validMemoryDate(value:unknown):value is string {
  return typeof value==="string" && /^\d{4}-\d\d-\d\d$/.test(value) && value>="0100-01-01" &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10)===value;
}
