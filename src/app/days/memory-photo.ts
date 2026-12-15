import {photoTrial,validMemoryDate,type DayPhoto} from "@/lib/day-memory";

export async function prepareMemoryPhoto(file:File):Promise<DayPhoto>{
  const {default:{parse}}=await import("exifr");
  const tags=await parse(file,{pick:["DateTimeOriginal"],reviveValues:false}).catch(()=>null);
  const date=String(tags?.DateTimeOriginal??"").slice(0,10).replaceAll(":","-");
  const url=URL.createObjectURL(file);
  const img=new Image();
  const canvas=document.createElement("canvas");
  try{
    img.src=url;
    await img.decode();
    const scale=Math.min(1,photoTrial.edge/Math.max(img.naturalWidth,img.naturalHeight));
    canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));
    canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
    const ctx=canvas.getContext("2d");
    if(!ctx)throw Error();
    ctx.fillStyle="white";
    ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(img,0,0,canvas.width,canvas.height);
    let image="";
    for(const quality of [.9,.84,.78,.7,.6,.48,.36]){
      image=canvas.toDataURL("image/jpeg",quality);
      if(image.length*.75<=photoTrial.targetBytes)break;
    }
    if(!image.startsWith("data:image/jpeg;base64,")||image.length>500000)throw Error();
    return {image,taken:validMemoryDate(date)?date:null};
  }finally{
    URL.revokeObjectURL(url);
    canvas.width=canvas.height=0;
  }
}
