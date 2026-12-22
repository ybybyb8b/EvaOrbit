import "server-only";
import sharp from "sharp";
import {getRepository,withRelationsReadOnlyRepository} from "../repositories";
import {derivePersonBalance,derivePersonRecency} from "../relations";
import {detectAvatarImage} from "../avatar";
import {readRelationPhoto} from "./relation-photo";
import {validateRelationsSnapshot} from "../relations-readonly";
import {relationBirthdayDate} from "../relation-birthday-days";

export async function getRelationsReadonlySnapshot(accountId:string,{giftProgress=false}:{giftProgress?:boolean}={}){return withRelationsReadOnlyRepository(async()=>{
  const repo=await getRepository(),people=await repo.listRelationPeople({includeArchived:true});
  if(people.length>100)throw new Error("Relations exceeds the 100-person download limit; previous cache preserved");
  let bytes=0;
  // Read every page by stable ID, including an empty final page at exact boundaries.
  async function allPages<T extends {id:number}>(load:(beforeId:number)=>Promise<T[]>){
    const rows:T[]=[];let beforeId=Number.MAX_SAFE_INTEGER;
    for(;;){
      const page=await load(beforeId);
      if(!page.length)return rows;
      for(const row of page){
        if(!Number.isSafeInteger(row.id)||row.id<=0||row.id>=beforeId)throw new Error("Relations pagination changed; previous cache preserved");
        beforeId=row.id;rows.push(row);bytes+=Buffer.byteLength(JSON.stringify(row));
        if(rows.length>10000||bytes>8*1024*1024)throw new Error("Relations download exceeds the safe cache limit; previous cache preserved");
      }
    }
  }
  const ledger=await allPages(beforeId=>repo.listRelationEvents({beforeId,limit:250}));
  // Older bundles treat the first ledger row as the last contact. Never expose
  // newly tracked gifts to those validators as though they were meetings.
  const events=giftProgress?ledger:ledger.filter(event=>!event.giftTracked);
  events.sort((a,b)=>b.occurredAt.localeCompare(a.occurredAt)||b.id-a.id);
  const details=[],summaries=[];
  const days=giftProgress&&people.some(person=>person.birthdayDayId)?await repo.listImportantDates():[];
  for(const original of people){
    const person={...original};
    if(person.photoPath){
      const image=await readRelationPhoto(person.id);
      if(image&&(image.bytes.length>4*1024*1024||!detectAvatarImage(image.bytes)))throw new Error("Invalid relation photo; previous cache preserved");
      if(image){
        // Originals remain untouched; only the offline portrait is reduced.
        const thumb=image.bytes.length>64*1024?await sharp(image.bytes,{limitInputPixels:40_000_000}).rotate().resize(256,256,{fit:"inside",withoutEnlargement:true}).webp({quality:72}).toBuffer():image.bytes;
        const kind=detectAvatarImage(thumb);
        if(!kind||thumb.length>64*1024)throw new Error("Relation portrait could not fit the offline cache; previous cache preserved");
        person.photoPath=`data:${kind.mime};base64,${Buffer.from(thumb).toString("base64")}`;
      }else person.photoPath=null;
    }
    const related=events.filter(event=>event.parties.some(p=>p.personId===person.id));
    const balance=derivePersonBalance(related,person.id),recency=derivePersonRecency(related);
    const memoryNotes=await allPages(beforeId=>repo.listPersonMemoryNotes(person.id,{beforeId,limit:250}));
    memoryNotes.sort((a,b)=>b.createdAt.localeCompare(a.createdAt)||b.id-a.id);
    summaries.push({...person,balance,...recency});
    details.push({person,balance,...recency,events:related,memoryNotes,
      ...(giftProgress&&person.birthdayDayId?{birthdayDate:relationBirthdayDate(days,person.birthdayDayId)}:{})});
  }
  return validateRelationsSnapshot({format:"eo-relations-readonly-v1",accountId,capturedAt:new Date().toISOString(),people:summaries,details},accountId);
});}
