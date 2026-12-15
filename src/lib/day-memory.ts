import {calendarDayDifference} from "./important-dates.ts";

export const photoTrial = {count:3, edge:1600, targetBytes:250*1024};
export type DayPhoto = {image:string; taken:string|null};
export type DayMemoryInput = {
  date:string; note:string; album:string; photos:DayPhoto[];
  source:{id:number; excerpt:string}|null;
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

export function validMemoryDate(value:unknown):value is string {
  return typeof value==="string" && /^\d{4}-\d\d-\d\d$/.test(value) && value>="0100-01-01" &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10)===value;
}
