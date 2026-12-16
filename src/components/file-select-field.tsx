"use client";

import {useId,useRef} from "react";
import {useLocale} from "./locale-controller";
import {Icon} from "./icons";
import {useFormPreview} from "./form-preview";
import styles from "./file-select-field.module.css";

export function FileSelectField({label,files,accept,multiple=false,disabled=false,onSelect}:{
  label:string;files:readonly File[];accept:string;multiple?:boolean;disabled?:boolean;onSelect:(files:File[])=>void;
}){
  const {english}=useLocale(),input=useRef<HTMLInputElement>(null),id=useId();
  const blocked=useFormPreview()||disabled;
  return <div className={styles.field} role="group" aria-labelledby={id}>
    <span id={id} className={styles.label}>{label}</span>
    <div className={styles.row}>
      <button type="button" className={`button secondary ${styles.choose}`} disabled={blocked}
        aria-describedby={`${id}-files`} onClick={()=>input.current?.click()}>
        {files.length?(english?"Change files":"更换文件"):(english?"Choose files":"选择文件")}
      </button>
      <span id={`${id}-files`} className={`${styles.names} user-content`} data-selected={files.length>0} aria-live="polite">
        {files.length?(multiple?(english?`${files.length} selected`:`已选 ${files.length} 个`):files[0].name):(english?"No file selected":"尚未选择文件")}
      </span>
      {files.length>0&&<button type="button" className={`text-button ${styles.clear}`} disabled={blocked} onClick={()=>onSelect([])}>{english?"Clear selection":"清除选择"}</button>}
    </div>
    {multiple&&files.length>0&&<ul className={styles.fileList}>{files.map((file,index)=><li key={`${file.name}-${file.lastModified}-${index}`}><span className="user-content">{file.name}</span><button type="button" className="icon-button subtle" disabled={blocked} aria-label={english?`Remove ${file.name}`:`移除 ${file.name}`} onClick={()=>onSelect(files.filter((_,i)=>i!==index))}><Icon name="close"/></button></li>)}</ul>}
    <input ref={input} className={styles.input} hidden type="file" aria-label={label} accept={accept}
      multiple={multiple} disabled={blocked} onChange={event=>{
        const selected=Array.from(event.currentTarget.files??[]);
        event.currentTarget.value="";
        if(selected.length&&!blocked)onSelect(selected);
      }}/>
  </div>;
}
