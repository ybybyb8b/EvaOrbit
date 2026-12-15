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

export function validMemoryDate(value:unknown):value is string {
  return typeof value==="string" && /^\d{4}-\d\d-\d\d$/.test(value) && value>="0100-01-01" &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10)===value;
}
