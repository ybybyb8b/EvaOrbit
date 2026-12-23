import {NextRequest,NextResponse} from "next/server";
import {apiError} from "@/lib/api";
import {getRepository} from "@/lib/repositories";
import {dateInEvaOrbit} from "@/lib/time";
import {validMemoryDate} from "@/lib/day-memory";
import {JOURNAL_WRITE_BYTE_LIMIT,parseJournalDraft,journalWidgetSummary,type JournalEntry,type JournalBlock} from "@/lib/journal";
import {lookupJournalMusic} from "@/lib/journal-music";
import {journalArtwork} from "@/lib/journal-artwork";
import {usesSupabase,isAllowedAccountEmail} from "@/lib/config";
import {configuredR2Store} from "@/lib/r2-store";
import {createSupabaseServerClient} from "@/lib/supabase/server";
import {parseDayAsset,readDayPreview,readRestoredDayPreview,readRestoredDayOriginal,validateDayAsset,startDayUpload,uploadDayPart,finishDayUpload,signDayOriginal} from "@/lib/day-r2-assets";
import {cleanDayMemoryPhoto} from "@/lib/day-memory-photo-server";
import {HttpError} from "@/lib/errors";
import {ValidationError} from "@/lib/validation";
import sharp from "sharp";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export const maxDuration=300;
async function account(needR2=true){
 if(!usesSupabase()||(needR2&&!configuredR2Store()))return null;
 const client=await createSupabaseServerClient(),{data,error}=await client.auth.getClaims();
 const id=typeof data?.claims?.sub==="string"?data.claims.sub:"",email=typeof data?.claims?.email==="string"?data.claims.email:"";
 if(error||!id||!isAllowedAccountEmail(email))throw new HttpError("Photo access denied",403);
 return id;
}
function photoAsset(block:JournalBlock){
 return block.kind==="photo"?(block.photo.asset??(parseDayAsset(block.photo.image)?block.photo.image:null)):null;
}
async function previewAccount(entries:readonly JournalEntry[]){
 return entries.some(entry=>entry.blocks.some(photoAsset))?account().catch(()=>null):null;
}
function savedResponse(entry:JournalEntry,status=200){
 // No remote calls after commit: thumbnail outages cannot misreport a save.
 const blocks=entry.blocks.map(block=>block.kind==="photo"&&parseDayAsset(block.photo.image)
  ?{...block,photo:{...block.photo,asset:block.photo.image}}:block);
 return NextResponse.json({...entry,blocks},{status,headers:{"Cache-Control":"private, no-store"}});
}
function number(raw:unknown){const n=Number(raw);if(!Number.isSafeInteger(n)||n<1)throw new ValidationError("Invalid journal entry ID");return n;}
async function hydrate(entry:JournalEntry,user:string|null,summary:boolean){
 let photos=0,cards=0;
 const blocks:JournalBlock[]=[];
 for(const block of entry.blocks){
  if(block.kind==="text"){blocks.push(summary?{...block,markdown:block.markdown.slice(0,200)}:block);continue;}
  if(block.kind==="photo"){
   if(summary&&photos++>=2)continue;
   let photo=block.photo;
   if(parseDayAsset(photo.image)){
    try{
     if(user)photo=await readDayPreview(user,photo);
     else if(!usesSupabase())photo=await readRestoredDayPreview(photo);
     else photo={...photo,asset:photo.image};
    }catch{photo={...photo,asset:photo.image};}
   }
   if(summary&&photo.image.startsWith("data:")){
    try{
     const bytes=Buffer.from(photo.image.split(",")[1],"base64");
     const {data:thumb,info}=await sharp(bytes,{limitInputPixels:72_000_000}).resize({width:320,height:320,fit:"inside",withoutEnlargement:true}).jpeg({quality:70}).toBuffer({resolveWithObject:true});
     photo={...photo,image:"data:image/jpeg;base64,"+thumb.toString("base64")};
     blocks.push({...block,photo,previewAspect:info.width/info.height});continue;
    }catch{/* One legacy preview cannot block the Journal list. */}
   }
   blocks.push({...block,photo});continue;
  }
  if(summary&&cards++>=2)continue;
  blocks.push(block);
 }
 return {...entry,blocks};
}
function photoIdentity(block:JournalBlock){
 const asset=photoAsset(block);
 return block.kind==="photo"&&asset?JSON.stringify([asset,block.photo.taken]):null;
}
async function savedDraft(raw:unknown,readCommitted?:()=>Promise<JournalEntry|undefined>){
 if(Buffer.byteLength(JSON.stringify(raw))>JOURNAL_WRITE_BYTE_LIMIT)
  throw new HttpError("日记和内嵌照片超过提交上限，尚未保存。请减少照片或使用 R2 原图存储。",413);
 const draft=parseJournalDraft(raw),hasAssets=draft.blocks.some(photoAsset);
 const committed=hasAssets&&readCommitted?await readCommitted():undefined;
 if(hasAssets&&readCommitted&&!committed)throw new HttpError("Journal entry not found",404);
 const linked=new Set(committed?.blocks.flatMap(block=>{const identity=photoIdentity(block);return identity?[identity]:[];}));
 const newAssets=hasAssets&&draft.blocks.some(block=>{const identity=photoIdentity(block);return identity&&!linked.has(identity);});
 const user=newAssets?await account():null;
 for(const block of draft.blocks){
  if(block.kind!=="photo")continue;
  const asset=photoAsset(block);
  if(asset){
   if(linked.has(photoIdentity(block)!)){block.photo={image:asset,taken:block.photo.taken};continue;}
   try{
    if(user)block.photo=await validateDayAsset(user,asset,block.photo.taken);
    else if(!usesSupabase()){await readRestoredDayPreview({image:asset,taken:block.photo.taken});block.photo={image:asset,taken:block.photo.taken};}
    else throw new Error("Original photo storage unavailable");
   }catch{throw new HttpError("照片原图或预览暂不可用，日记尚未保存。",503);}
  }else block.photo=await cleanDayMemoryPhoto(block.photo);
 }
 return draft;
}
export async function GET(request:NextRequest){
 try{
  const repo=await getRepository(),query=request.nextUrl.searchParams;
  if(query.has("widget")){const row=(await repo.listJournalDocuments({sort:"desc",limit:1}))[0]??null;return NextResponse.json(journalWidgetSummary(row,query.get("preview")!=="0"),{headers:{"Cache-Control":"private, no-store"}});}
  if(query.has("photoStorage"))return NextResponse.json({enabled:Boolean(await account())});
  if(query.has("id")){const entry=(await repo.listJournalDocuments({id:number(query.get("id")),limit:1}))[0];if(!entry)throw new HttpError("Journal entry not found",404);return NextResponse.json(await hydrate(entry,await previewAccount([entry]),false),{headers:{"Cache-Control":"private, no-store"}});}
  const from=query.get("from")??undefined,to=query.get("to")??undefined;
  if(from&&!validMemoryDate(from)||to&&!validMemoryDate(to))throw new ValidationError("Invalid journal date");
  const offset=Number(query.get("offset")??0);if(!Number.isSafeInteger(offset)||offset<0)throw new ValidationError("Invalid offset");
  const search=query.get("search")?.trim().slice(0,300),sort=query.get("sort")==="asc"?"asc":"desc";
  const records=await repo.listJournalDocuments({from,to,offset,search,sort,limit:20}),user=await previewAccount(records);
  return NextResponse.json({items:await Promise.all(records.map(entry=>hydrate(entry,user,true))),next:records.length===20?offset+20:null},{headers:{"Cache-Control":"private, no-store"}});
 }catch(error){return apiError(error);}
}
export async function POST(request:NextRequest){
 try{
  const repo=await getRepository(),body=await request.json();
  if(request.nextUrl.searchParams.has("music")){
   if(body?.action==="artwork"){
    try{
     const user=await account(false),image=await journalArtwork(user,body.url);
     return NextResponse.json({image},{headers:{"Cache-Control":"private, no-store"}});
    }catch(error){
     if(error instanceof HttpError||error instanceof ValidationError)throw error;
     return NextResponse.json({image:null},{headers:{"Cache-Control":"private, no-store"}});
    }
   }
   return NextResponse.json(await lookupJournalMusic(body.url));
  }
  if(request.nextUrl.searchParams.has("photo")){
   const user=await account();
   if(body.action==="view"){const entry=(await repo.listJournalDocuments({id:number(body.id),limit:1}))[0],block=entry?.blocks[number(Number(body.index)+1)-1];if(!block||block.kind!=="photo"||!parseDayAsset(block.photo.image))throw new HttpError("Photo not found",404);if(!user&&usesSupabase())throw new HttpError("Photo storage unavailable",503);return NextResponse.json({url:user?await signDayOriginal(user,block.photo.image):await readRestoredDayOriginal(block.photo.image)},{headers:{"Cache-Control":"no-store"}});}
   if(!user)throw new HttpError("Photo storage unavailable",503);
   if(body.action==="start")return NextResponse.json(await startDayUpload(user,body.mime));
   if(body.action==="part"){await uploadDayPart(user,body.id,body.index,body.data);return NextResponse.json({ok:true});}
   if(body.action==="finish")return NextResponse.json(await finishDayUpload(user,body.id,body.mime,body.size,body.parts,body.taken));
   throw new ValidationError("Invalid photo operation");
  }
  const entry=await repo.saveJournalDocument(null,await savedDraft(body));if(!entry)throw new Error("Could not save journal");
  return savedResponse(entry,201);
 }catch(error){return apiError(error);}
}
export async function PATCH(request:NextRequest){
 try{
  const repo=await getRepository(),id=number(request.nextUrl.searchParams.get("id"));
  const entry=await repo.saveJournalDocument(id,await savedDraft(await request.json(),async()=>(await repo.listJournalDocuments({id,limit:1}))[0]));
  if(!entry)throw new HttpError("Journal entry not found",404);
  return savedResponse(entry);
 }catch(error){return apiError(error);}
}
export async function DELETE(request:NextRequest){
 try{const repo=await getRepository();if(!await repo.deleteJournalDocument(number(request.nextUrl.searchParams.get("id"))))throw new HttpError("Journal entry not found",404);return NextResponse.json({ok:true});}catch(error){return apiError(error);}
}
