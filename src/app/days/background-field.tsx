"use client";
import { useEffect,useRef,useState,type PointerEvent } from "react";
import { ChoiceSelect } from "@/components/choice-select";
import { ImageUploadField } from "@/components/image-upload-field";
import { ErrorNotice } from "@/components/error-notice";
import { useLocale } from "@/components/locale-controller";
import { type ImportantDate,type ImportantDateInput } from "@/lib/important-dates";
import { importantDatePhotoMaxBytes,parseImportantDateBackground,type ImportantDateBackground,type ImportantDateCrop } from "@/lib/important-date-background";
import { useDateBackgroundImage } from "./date-background";
import { DateExpandedCard } from "./date-expanded-card";
import { DateRowContent } from "./date-row-content";
import styles from "./days.module.css";

export function BackgroundField({draft,item,today,onChange,onBusy}:{draft:ImportantDateInput;item:ImportantDate|null;today:string;onChange:(value:ImportantDateBackground)=>void;onBusy:(busy:boolean)=>void}){
  const {english}=useLocale(),[error,setError]=useState("");
  const background=draft.background??{kind:"none"},preview={...draft,id:item?.id??0,background,backgroundImageVersion:item?.backgroundImageVersion,title:draft.title||(english?"An important day":"值得期待的日子")};
  const image=useDateBackgroundImage(preview);
  const dimensions=useRef<{width:number;height:number}|null>(null);
  useEffect(()=>{dimensions.current=null;if(!image)return;const source=new Image();source.onload=()=>{dimensions.current={width:source.naturalWidth,height:source.naturalHeight};};source.src=image;return()=>{source.onload=null;};},[image]);
  const drag=useRef<{pointer:number;large:boolean;x:number;y:number;originX:number;originY:number}|null>(null);
  const largeCrop=background.kind==="photo"?background.largeCrop??{x:50,y:50,zoom:1}:null;
  function startDrag(event:PointerEvent<HTMLDivElement>,large:boolean){
    if(background.kind!=="photo"||!image||event.button!==0||(large&&(largeCrop?.zoom??1)===1))return;
    const crop=large?largeCrop!:background;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current={pointer:event.pointerId,large,x:event.clientX,y:event.clientY,originX:crop.x,originY:crop.y};
  }
  function moveDrag(event:PointerEvent<HTMLDivElement>){
    const active=drag.current;
    if(!active||active.pointer!==event.pointerId||background.kind!=="photo")return;
    const bounds=event.currentTarget.querySelector(active.large?"[data-large-photo]":"[data-compact]")?.getBoundingClientRect(),size=dimensions.current;
    if(!bounds||!size)return;
    const zoom=active.large?largeCrop!.zoom:background.zoom??1;
    const scale=Math.max(bounds.width/size.width,bounds.height/size.height)*zoom;
    const overflowX=active.large?bounds.width*(zoom-1):size.width*scale-bounds.width;
    const overflowY=active.large?bounds.height*(zoom-1):size.height*scale-bounds.height;
    const position=(origin:number,delta:number,overflow:number)=>Math.max(0,Math.min(100,origin-(overflow>1?delta/overflow*100:0)));
    const x=position(active.originX,event.clientX-active.x,overflowX),y=position(active.originY,event.clientY-active.y,overflowY);
    if(active.large)onChange({...background,largeCrop:{x,y,zoom}});
    else onChange({...background,x,y});
  }
  function sliders(large:boolean){
    if(background.kind!=="photo"||!image)return null;
    const crop=large?largeCrop!:background;
    const labels={x:english?"Horizontal position":"水平位置",y:english?"Vertical position":"垂直位置",zoom:english?"Zoom":"缩放"};
    return <div className={styles.photoSliders}>
      {(["zoom","x","y"] as const).map(key=><label key={key}><span>{labels[key]}</span><input type="range" min={key==="zoom"?1:0} max={key==="zoom"?3:100} step={key==="zoom"?.05:1} value={crop[key]??1} disabled={large&&key!=="zoom"&&crop.zoom===1} onChange={event=>{
        const value=Number(event.target.value);
        if(large){
          const next:ImportantDateCrop={...largeCrop!,[key]:value};
          const {largeCrop:_,...rest}=background;
          onChange(next.zoom===1?rest:{...rest,largeCrop:next});
        }else onChange({...background,[key]:value});
      }}/></label>)}
      {!large&&<label><span>{english?"Shade":"明暗遮罩"}</span><input type="range" min={0} max={1} step={.05} value={background.shade} onChange={event=>onChange({...background,shade:Number(event.target.value)})}/></label>}
    </div>;
  }
  async function choose(file:File){
    setError("");onBusy(true);let bitmap:ImageBitmap|undefined;
    try{
      bitmap=await createImageBitmap(file);const canvas=document.createElement("canvas"),context=canvas.getContext("2d");if(!context)throw new Error();
      let result="";
      for(const edge of [1024,768,512,384]){
        const scale=Math.min(1,edge/Math.max(bitmap.width,bitmap.height));canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
        context.fillStyle="#fff";context.fillRect(0,0,canvas.width,canvas.height);context.drawImage(bitmap,0,0,canvas.width,canvas.height);
        for(const quality of [.8,.6,.4]){result=canvas.toDataURL("image/jpeg",quality);if((result.length-result.indexOf(",")-1)*.75<=importantDatePhotoMaxBytes)break;}
        if((result.length-result.indexOf(",")-1)*.75<=importantDatePhotoMaxBytes)break;
      }
      const next=parseImportantDateBackground({kind:"photo",x:50,y:50,shade:.35,image:result});if(!next)throw new Error();onChange(next);
    }catch{setError(english?"Could not read this image. Choose a valid JPG, PNG or WebP.":"未能处理图片，请选择有效的 JPG、PNG 或 WebP 图片。");}finally{bitmap?.close();onBusy(false);}
  }
  function setKind(kind:ImportantDateBackground["kind"]){setError("");onChange(kind==="none"?{kind}:kind==="solid"?{kind,color:"#cbbbc2"}:kind==="gradient"?{kind,color:"#cab8c5",secondary:"#e5d8c3"}:background.kind==="photo"?background:{kind:"photo",x:50,y:50,shade:.35});}
  return <div className={styles.backgroundFields}>
    <ChoiceSelect aria-label={english?"Card background":"卡片背景"} value={background.kind} onChange={event=>setKind(event.target.value as ImportantDateBackground["kind"])}><option value="none">{english?"Theme":"主题材质"}</option><option value="solid">{english?"Color":"纯色"}</option><option value="gradient">{english?"Gradient":"渐变"}</option><option value="photo">{english?"Photo":"照片"}</option></ChoiceSelect>
    {(background.kind==="solid"||background.kind==="gradient")&&<div className={styles.backgroundColors}><label>{english?"Color":"背景颜色"}<input type="color" value={background.color} onChange={event=>onChange({...background,color:event.target.value})}/></label>{background.kind==="gradient"&&<label>{english?"Second color":"另一端颜色"}<input type="color" value={background.secondary} onChange={event=>onChange({...background,secondary:event.target.value})}/></label>}</div>}
    {background.kind==="photo"&&<>
      <ImageUploadField title={english?"Background photo":"背景照片"} inputLabel={english?"Choose background photo":"选择背景照片"} shape="landscape" source={image} hasImage={Boolean(image||item?.backgroundImageVersion)} maxBytes={20*1024*1024} onSelect={file=>void choose(file)} onRemove={image||item?.backgroundImageVersion?()=>onChange({kind:"none"}):undefined}/>
    </>}
    {background.kind!=="none"&&<>
      <section className={styles.cropPanel} aria-label={english?"Small card":"小卡预览"}>
        <h3>{english?"Small card":"小卡预览"}</h3>
        <div className={`${styles.row} ${styles.backgroundSample}`} data-cropping={background.kind==="photo"&&Boolean(image)||undefined} onPointerDown={event=>startDrag(event,false)} onPointerMove={moveDrag} onLostPointerCapture={()=>{drag.current=null;}}>
          <DateRowContent item={preview} today={today} english={english}/>
        </div>
        {sliders(false)}
      </section>
      <section className={styles.cropPanel} aria-label={english?"Large card":"大卡预览"}>
        <h3>{english?"Large card":"大卡预览"}</h3>
        <div className={styles.backgroundSample} data-crop-large data-cropping={Boolean(image&&largeCrop&&largeCrop.zoom>1)||undefined} onPointerDown={event=>{
          if(event.target instanceof Element&&event.target.closest("[data-large-photo]"))startDrag(event,true);
        }} onPointerMove={moveDrag} onLostPointerCapture={()=>{drag.current=null;}}>
          <DateExpandedCard item={preview} today={today} english={english} photo={image}/>
        </div>
        {sliders(true)}
      </section>
    </>}
    {error&&<ErrorNotice inline>{error}</ErrorNotice>}
  </div>;
}
