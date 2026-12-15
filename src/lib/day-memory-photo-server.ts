import sharp from "sharp";
import {photoTrial,validMemoryDate,type DayPhoto} from "./day-memory.ts";

const jpegPrefix="data:image/jpeg;base64,";
const maximumEncodedLength=500_000;

export async function cleanDayMemoryPhoto(photo:DayPhoto):Promise<DayPhoto>{
  if(!photo||(photo.taken!==null&&!validMemoryDate(photo.taken))||typeof photo.image!=="string"||
    photo.image.length>maximumEncodedLength||!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(photo.image))
    throw new Error("照片无效或过大");
  try{
    const source=Buffer.from(photo.image.slice(jpegPrefix.length),"base64");
    const input=sharp(source,{limitInputPixels:photoTrial.edge*photoTrial.edge*4,failOn:"error"});
    const info=await input.metadata();
    if(info.format!=="jpeg"||!info.width||!info.height)throw new Error();
    if(!info.exif&&!info.xmp&&!info.iptc&&Math.max(info.width,info.height)<=photoTrial.edge)
      return {image:photo.image,taken:photo.taken};

    // Some browsers re-add metadata when encoding a canvas. Strip it rather than rejecting
    // an otherwise valid photo. Keep the user's separate capture-date field intact.
    const resized=input.rotate().resize({width:photoTrial.edge,height:photoTrial.edge,fit:"inside",withoutEnlargement:true});
    for(const quality of [86,70,54,38]){
      const encoded=jpegPrefix+(await resized.clone().jpeg({quality}).toBuffer()).toString("base64");
      if(encoded.length<=maximumEncodedLength)return {image:encoded,taken:photo.taken};
    }
  }catch{throw new Error("无法读取照片，请选择能打开的 JPEG 或 PNG 照片");}
  throw new Error("照片无效或过大");
}
