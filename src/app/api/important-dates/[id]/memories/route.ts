import {type NextRequest,NextResponse} from "next/server";
import sharp from "sharp";
import {apiError,parseId} from "@/lib/api";
import {matchesChronicleSource,memorySourcePassages,parseDayMemorySource,photoTrial,validMemoryDate,type DayMemoryInput} from "@/lib/day-memory";
import {cleanDayMemoryPhoto} from "@/lib/day-memory-photo-server";
import {getRepository} from "@/lib/repositories";
import {ValidationError} from "@/lib/validation";
import {HttpError} from "@/lib/errors";

type Context={params:Promise<{id:string}>};
import {configuredR2Store} from "@/lib/r2-store";
import {usesSupabase, isAllowedAccountEmail} from "@/lib/config";
import {createSupabaseServerClient} from "@/lib/supabase/server";
import {parseDayAsset,readDayPreview,readRestoredDayPreview,readRestoredDayOriginal,validateDayAsset,startDayUpload,uploadDayPart,finishDayUpload,signDayOriginal} from "@/lib/day-r2-assets";

async function photoAccount(){
 if(!usesSupabase()||!configuredR2Store())return null;
 const client=await createSupabaseServerClient(),{data,error}=await client.auth.getClaims();
 const id=typeof data?.claims?.sub==="string"?data.claims.sub:"",email=typeof data?.claims?.email==="string"?data.claims.email:"";
 if(error||!id||!isAllowedAccountEmail(email))throw new HttpError("Photo access denied",403);
 return id;
}
async function handlePhoto(request:NextRequest,context:Context){
 const account=await photoAccount(),eventId=parseId((await context.params).id),repo=await getRepository();
 if(!account&&usesSupabase())throw new HttpError("R2 photo storage is unavailable",503);
 if(!(await repo.listImportantDates()).some(item=>item.id===eventId))throw new HttpError("Date not found",404);
 const body=await request.json();
 if(!account){if(body.action!=="view")throw new HttpError("R2 photo storage is unavailable",503);const memoryId=parseId(String(body.memoryId)),photo=(await repo.listDayMemories(eventId,0,1,memoryId))[0]?.photos?.[body.index];if(!photo||!parseDayAsset(photo.image))throw new HttpError("Photo not found",404);return NextResponse.json({url:await readRestoredDayOriginal(photo.image)}); }
 switch(body.action){
  case "start": return NextResponse.json(await startDayUpload(account,body.mime));
  case "part": await uploadDayPart(account,body.id,body.index,body.data);return NextResponse.json({ok:true});
  case "finish": return NextResponse.json(await finishDayUpload(account,body.id,body.mime,body.size,body.parts,body.taken));
  case "view": {const memoryId=parseId(String(body.memoryId)),photo=(await repo.listDayMemories(eventId,0,1,memoryId))[0]?.photos?.[body.index];if(!photo||!parseDayAsset(photo.image))throw new HttpError("Photo not found",404);return NextResponse.json({url:await signDayOriginal(account,photo.image)},{headers:{"Cache-Control":"no-store"}});}
  default: throw new ValidationError("Invalid photo action");
 }
}

export const runtime="nodejs";

export async function GET(request:NextRequest,{params}:Context){
  try{
    const eventId=parseId((await params).id),query=request.nextUrl.searchParams;
    const offset=Number(query.get("offset")??0);
    if(!Number.isSafeInteger(offset)||offset<0)throw new ValidationError("分页无效");
    const repo=await getRepository();
    if(query.has("r2"))return NextResponse.json({enabled:Boolean(await photoAccount())},{headers:{"Cache-Control":"no-store"}});
    const latest=query.has("latest");
    const rows=await repo.listDayMemories(eventId,latest?0:offset,latest?1:3);
    const account=await photoAccount();
    for(const row of rows){row.photos=await Promise.all(row.photos.map(photo=>parseDayAsset(photo.image)?account?readDayPreview(account,photo):!usesSupabase()?readRestoredDayPreview(photo):Promise.reject(new Error("R2 photo storage unavailable")):photo));}
    if(latest&&rows[0]?.photos.length){
      const first=rows[0].photos[0];
      const thumb=await sharp(Buffer.from(first.image.slice(23),"base64")).resize(160,160).jpeg().toBuffer();
      rows[0].photos=[{taken:first.taken,image:"data:image/jpeg;base64,"+thumb.toString("base64")}];
    }
    return NextResponse.json(rows);
  }catch(error){return apiError(error);}
}

async function parseEntry(entry:DayMemoryInput,account:string|null):Promise<DayMemoryInput>{
  if(!validMemoryDate(entry?.date)||typeof entry.note!=="string"||entry.note.length>8000||
    typeof entry.album!=="string"||entry.album.length>2048||
    (entry.album&&(!URL.canParse(entry.album)||!/^https?:\/\//i.test(entry.album)))||
    !Array.isArray(entry.photos)||entry.photos.length>photoTrial.count)
    throw new ValidationError("请检查回忆日期、内容和相册链接");
  const source=parseDayMemorySource(entry.source);
  if(source===undefined)throw new ValidationError("请选择纪事摘录");
  if(!entry.note.trim()&&!source&&!entry.photos.length)throw new ValidationError("请填写文字或选择照片");
  const photos=[];
  for(const photo of entry.photos){
    try{if(photo.asset){if(!parseDayAsset(photo.asset)||photo.taken!==null&&!validMemoryDate(photo.taken))throw new Error("Invalid original photo");if(account)photos.push(await validateDayAsset(account,photo.asset,photo.taken));else if(!usesSupabase()){await readRestoredDayPreview({image:photo.asset,taken:photo.taken});photos.push({image:photo.asset,taken:photo.taken});}else throw new Error("Original photo storage unavailable; no changes saved");}else photos.push(await cleanDayMemoryPhoto(photo));}
    catch(error){throw new ValidationError(error instanceof Error?error.message:"照片无效或过大");}
  }
  return {date:entry.date,note:entry.note.trim(),album:entry.album,photos,source};
}

async function mutate(request:NextRequest,{params}:Context){
  try{
    if(request.method==="POST"&&request.nextUrl.searchParams.has("photo"))return await handlePhoto(request,{params});
    const eventId=parseId((await params).id),repo=await getRepository();
    const id=request.method==="POST"?null:parseId(request.nextUrl.searchParams.get("id")??"");
    let saved=false;
    if(id!==null&&request.method==="DELETE")saved=await repo.deleteDayMemory(eventId,id);
    else{
      const body=await request.json();
      if(!Array.isArray(body)||!body.length||body.length>(id===null?photoTrial.count:1))throw new ValidationError("回忆数量无效");
      const account=await photoAccount();const entries=await Promise.all(body.map(entry=>parseEntry(entry,account)));
      for(const {source} of entries){
        if(!source)continue;
        if(id!==null){
          const previous=(await repo.listDayMemories(eventId,0,1,id))[0]?.source;
          if(previous?.id===source.id&&JSON.stringify(memorySourcePassages(previous))===JSON.stringify(memorySourcePassages(source)))continue;
        }
        const original=await repo.getChronicleEntry(source.id);
        if(!original||!matchesChronicleSource(original.contentMd,source))
          throw new ValidationError("请重新选择纪事原文中的摘录");
      }
      saved=await repo.saveDayMemories(eventId,id,entries);
    }
    if(!saved)throw new HttpError("回忆不存在",404);
    return NextResponse.json({ok:true});
  }catch(error){return apiError(error);}
}
export {mutate as POST,mutate as PUT,mutate as DELETE};
