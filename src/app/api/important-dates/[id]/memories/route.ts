import {type NextRequest,NextResponse} from "next/server";
import sharp from "sharp";
import {apiError,parseId} from "@/lib/api";
import {photoTrial,validMemoryDate,type DayMemoryInput} from "@/lib/day-memory";
import {getRepository} from "@/lib/repositories";
import {ValidationError} from "@/lib/validation";
import {HttpError} from "@/lib/errors";

type Context={params:Promise<{id:string}>};
export const runtime="nodejs";

export async function GET(request:NextRequest,{params}:Context){
  try{
    const eventId=parseId((await params).id),query=request.nextUrl.searchParams;
    const offset=Number(query.get("offset")??0);
    if(!Number.isSafeInteger(offset)||offset<0)throw new ValidationError("分页无效");
    const repo=await getRepository();
    const latest=query.has("latest");
    const rows=await repo.listDayMemories(eventId,latest?0:offset,latest?1:3);
    if(latest&&rows[0]?.photos.length){
      const first=rows[0].photos[0];
      const thumb=await sharp(Buffer.from(first.image.slice(23),"base64")).resize(160,160).jpeg().toBuffer();
      rows[0].photos=[{taken:first.taken,image:"data:image/jpeg;base64,"+thumb.toString("base64")}];
    }
    return NextResponse.json(rows);
  }catch(error){return apiError(error);}
}

async function parseEntry(entry:DayMemoryInput):Promise<DayMemoryInput>{
  if(!validMemoryDate(entry?.date)||typeof entry.note!=="string"||entry.note.length>8000||
    typeof entry.album!=="string"||entry.album.length>2048||
    (entry.album&&(!URL.canParse(entry.album)||!/^https?:\/\//i.test(entry.album)))||
    !Array.isArray(entry.photos)||entry.photos.length>photoTrial.count)
    throw new ValidationError("请检查回忆日期、内容和相册链接");
  const source=entry.source;
  if(source!==null&&(!Number.isSafeInteger(source?.id)||source.id<1||typeof source.excerpt!=="string"||
    !source.excerpt.trim()||source.excerpt.length>1000))throw new ValidationError("请选择纪事摘录");
  if(!entry.note.trim()&&!source&&!entry.photos.length)throw new ValidationError("请填写文字或选择照片");
  const photos=[];
  for(const photo of entry.photos){
    if((photo?.taken!==null&&!validMemoryDate(photo?.taken))||typeof photo.image!=="string"||
      photo.image.length>500000||!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(photo.image))
      throw new ValidationError("照片无效或过大");
    const meta=await sharp(Buffer.from(photo.image.slice(23),"base64")).metadata().catch(()=>null);
    if(meta?.format!=="jpeg"||meta.exif||meta.xmp||meta.iptc||Math.max(meta.width,meta.height)>photoTrial.edge)
      throw new ValidationError("请重新选择照片");
    photos.push({image:photo.image,taken:photo.taken});
  }
  return {date:entry.date,note:entry.note.trim(),album:entry.album,photos,source:source&&{id:source.id,excerpt:source.excerpt}};
}

async function mutate(request:NextRequest,{params}:Context){
  try{
    const eventId=parseId((await params).id),repo=await getRepository();
    const id=request.method==="POST"?null:parseId(request.nextUrl.searchParams.get("id")??"");
    let saved=false;
    if(id!==null&&request.method==="DELETE")saved=await repo.deleteDayMemory(eventId,id);
    else{
      const body=await request.json();
      if(!Array.isArray(body)||!body.length||body.length>(id===null?photoTrial.count:1))throw new ValidationError("回忆数量无效");
      const entries=await Promise.all(body.map(parseEntry));
      for(const {source} of entries){
        if(!source)continue;
        if(id!==null){
          const previous=(await repo.listDayMemories(eventId,0,1,id))[0]?.source;
          if(previous?.id===source.id&&previous.excerpt===source.excerpt)continue;
        }
        const original=await repo.getChronicleEntry(source.id);
        if(!original?.contentMd.replaceAll("\r\n","\n").includes(source.excerpt)||original.contentMd.trim()===source.excerpt.trim())
          throw new ValidationError("请选择原文中的一段作为摘录");
      }
      saved=await repo.saveDayMemories(eventId,id,entries);
    }
    if(!saved)throw new HttpError("回忆不存在",404);
    return NextResponse.json({ok:true});
  }catch(error){return apiError(error);}
}
export {mutate as POST,mutate as PUT,mutate as DELETE};
