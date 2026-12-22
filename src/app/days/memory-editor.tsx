"use client";
import {useEffect,useId,useRef,useState,type FormEvent} from "react";
import {FormSheet} from "@/components/form-sheet";
import {DatePicker} from "@/components/date-picker";
import {ChoiceSelect} from "@/components/choice-select";
import {Disclosure} from "@/components/disclosure";
import {Icon} from "@/components/icons";
import {NoteTextarea} from "@/components/note-textarea";
import {useBusinessRequest} from "@/components/business-request-context";
import {useLocale} from "@/components/locale-controller";
import {useFormPreview,FormPreviewNotice} from "@/components/form-preview";
import {ErrorNotice} from "@/components/error-notice";
import {showActionToast} from "@/components/action-toast";
import {responseError} from "@/lib/response-error";
import type {ImportantDate} from "@/lib/important-dates";
import {photoTrial,splitMemory,type DayMemory,type DayMemoryInput} from "@/lib/day-memory";
import {prepareMemoryPhoto} from "./memory-photo";
import {uploadMemoryOriginal} from "./memory-r2-upload";
import {MemoryChroniclePicker} from "./memory-chronicle-picker";
import styles from "./memory.module.css";

type Props={eventId?:number;eventTitle?:string;initialDate:string;entry?:DayMemory;onClose:()=>void;onSaved?:()=>Promise<void>};

export function MemoryEditor({eventId,eventTitle,initialDate,entry,onClose,onSaved}:Props){
  const request=useBusinessRequest(),preview=useFormPreview(),{english,language}=useLocale(),form=useId();
  const t=(en:string,zh:string)=>english?en:zh;
  const [events,setEvents]=useState<ImportantDate[]>(),[selected,setSelected]=useState(eventId);
  const selectedTitle=selected ? (events?.find(item=>item.id===selected)?.title ?? (!events&&selected===eventId?eventTitle:undefined)) : undefined;
  const [draft,setDraft]=useState<DayMemoryInput>(entry??{date:initialDate,note:"",photos:[],album:"",source:null});
  const [dirty,setDirty]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
  const [split,setSplit]=useState(false),[splitDate,setSplitDate]=useState(""),[confirm,setConfirm]=useState(false);
  const manualDate=useRef(Boolean(entry));
  const originalFiles=useRef(new WeakMap<DayMemoryInput["photos"][number],File>());
  const dates=[...new Set(draft.photos.map(p=>p.taken).filter((date):date is string=>!!date))].sort();
  const separate=!entry&&split&&dates.length>1;
  const allocationDate=dates.includes(splitDate)?splitDate:dates.includes(draft.date)?draft.date:dates[0]??draft.date;
  function change(patch:Partial<DayMemoryInput>){setDirty(true);setDraft(current=>({...current,...patch}));}
  useEffect(()=>{
    if(preview||entry)return;
    let alive=true;
    void request("/api/important-dates").then(async r=>{
      if(!r.ok)throw Error();
      const data=await r.json();
      if(alive)setEvents(data);
    }).catch(()=>{if(alive)setError(english?"Could not load Days":"无法读取日子");});
    return ()=>{alive=false;};
  },[request,preview,english,entry]);

  async function addPhotos(files:File[]){
    if(!files.length)return;
    if(files.length+draft.photos.length>photoTrial.count){
      setError(t(`Choose up to ${photoTrial.count} photos`,`本次试用最多选 ${photoTrial.count} 张`));return;
    }
    setBusy(true);setError("");
    try{
      const prepared: DayMemoryInput["photos"]=[];
      const rejected:string[]=[];
      for(const file of files){
        try{const photo=await prepareMemoryPhoto(file);originalFiles.current.set(photo,file);prepared.push(photo);}
        catch{rejected.push(file.name||t("Unnamed photo","未命名照片"));}
      }
      if(prepared.length){
        setDirty(true);
        setDraft(current=>{
          const photos=[...current.photos,...prepared];
          return {...current,photos,date:manualDate.current?current.date:photos.find(photo=>photo.taken)?.taken??current.date};
        });
      }
      if(rejected.length)setError(t(`Could not process: ${rejected.join(", ")}. Try JPEG.`,`无法处理：${rejected.join("、")}。可尝试 JPEG。`));
    }
    finally{setBusy(false);}
  }

  async function save(e:FormEvent){
    e.preventDefault();
    if(preview||busy||!selected)return;
    setError("");setBusy(true);
    try{
      const savingDraft=confirm?draft:{...draft,photos:await Promise.all(draft.photos.map(photo=>{const file=originalFiles.current.get(photo);return file?uploadMemoryOriginal(request,selected,file,photo):photo;}))};
      if(!confirm)setDraft(savingDraft);
      const entries=separate?splitMemory({...savingDraft,date:allocationDate}):[savingDraft];
      const response=await request(`/api/important-dates/${selected}/memories${entry?"?id="+entry.id:""}`,{
        method:confirm?"DELETE":entry?"PUT":"POST",headers:{"Content-Type":"application/json"},
        body:confirm?undefined:JSON.stringify(entries)
      });
      if(!response.ok){
        const message=await responseError(response,"");
        if(message==="请选择原文中的一段作为摘录"||message==="请选择纪事摘录"||message==="请重新选择纪事原文中的摘录")throw Error(t("Choose the passages from the Chronicle entry again.","请重新选择纪事原文中的摘录。"));
        if(message==="无法读取照片，请选择能打开的 JPEG 或 PNG 照片")throw Error(t("This image could not be read. Choose a JPEG or PNG that opens on your device.","无法读取这张照片，请选一张可以打开的 JPEG 或 PNG 照片。"));
        if(message==="照片无效或过大"||message==="请重新选择照片")throw Error(t("Choose the photos again. An image is invalid or too large.","有照片无效或过大，请重新选择。"));
        throw Error(confirm?t("Could not delete the memory.","无法删除回忆。"):t("Could not save the memory.","无法保存回忆。"));
      }
    }catch(reason){setError(String(reason instanceof Error?reason.message:reason));setBusy(false);return;}
    window.dispatchEvent(new CustomEvent("eo:days-memories",{detail:selected}));
    showActionToast(confirm?t("Memory deleted","已删除回忆"):t("Memory saved","已保存回忆"));
    onClose();
    void onSaved?.().catch(()=>showActionToast(t("Refresh to see changes","请刷新查看更改")));
  }

  return <FormSheet title={confirm?t("Delete memory?","删除回忆？"):entry?t("Edit memory","编辑回忆"):t("Add memory","新增回忆")}
    onClose={onClose} formId={form} dirty={dirty} busy={busy}
    submitDisabled={preview||!selected||(!entry&&!events?.some(item=>item.id===selected))||(!confirm&&!draft.note.trim()&&!draft.source&&!draft.photos.length)}
    deleteSubmit={confirm} submitLabel={confirm?t("Delete","删除"):separate?t(`Save ${dates.length} memories`,`保存 ${dates.length} 条回忆`):t("Save","保存")}>
    <form className={styles.editor} lang={language} data-no-translate id={form} onSubmit={save}>
      {preview&&<FormPreviewNotice/>}
      {confirm?<><p>{t("This removes the memory and its photos from EvaOrbit, not the linked album or Chronicle entry.","仅删除 EvaOrbit 里的这条回忆及照片，不影响一刻相册或纪事原文。")}</p>
        <button className="button secondary" type="button" onClick={()=>setConfirm(false)}>{t("Keep memory","保留回忆")}</button></>:<>
      {!entry&&selectedTitle?
        <div className={styles.association}>
          <span className="user-content">{selectedTitle}</span>
          <button type="button" className="text-button" onClick={()=>setSelected(undefined)}>{t("Change","更换")}</button>
        </div>:!entry&&<label className="field"><span>{t("Important date","关联日子")}</span>
        <ChoiceSelect presentation="dropdown" searchable aria-label={t("Important date","关联日子")} required value={selected??""} onChange={e=>{setSelected(Number(e.target.value));setDirty(true);}}>
          <option value="">{events?.length===0?t("Create a date in Days first","请先在如期添加日子"):t("Choose a date","选择日子")}</option>
          {events?.map(item=><option value={item.id} key={item.id}>{item.title} · {item.date}</option>)}
        </ChoiceSelect></label>}
      <div className={styles.datePhotoRow}>
        <div className="field"><span>{separate?t("Date for notes, excerpts and undated photos","文字、摘录和无日期照片归入"):t("Memory date","回忆日期")}</span>
          {separate?<ChoiceSelect value={allocationDate} onChange={e=>{setSplitDate(e.target.value);setDirty(true);}}>{dates.map(d=><option key={d} value={d}>{d}</option>)}</ChoiceSelect>:
          <DatePicker label={t("Memory date","回忆日期")} required shortcuts value={draft.date} onValueChange={date=>{manualDate.current=true;change({date});}}/>}
        </div>
        {draft.photos.length<photoTrial.count&&<label className={styles.upload}>{t("Choose photos","选择照片")} · {draft.photos.length}/{photoTrial.count}
          <input type="file" accept="image/*" multiple disabled={busy||preview} onChange={e=>{void addPhotos(Array.from(e.target.files??[]));e.target.value="";}}/></label>}
      </div>
      {draft.photos.length>0&&<ul className={styles.photoThumbs}>{draft.photos.map((p,i)=><li key={i}>
          <div className={styles.photoThumb}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={p.image} alt={t("Selected photo","已选照片")}/>
            <button className={styles.removeThumb} type="button" disabled={busy||preview}
              aria-label={t(`Remove photo ${i+1}`,`移除第 ${i+1} 张照片`)} onClick={()=>{
                const photos=draft.photos.filter(v=>v!==p);
                const date=photos.find(v=>v.taken)?.taken;
                if(new Set(photos.map(p=>p.taken).filter(Boolean)).size<2)setSplit(false);
                change({photos,date:!manualDate.current&&!photos.some(v=>v.taken===draft.date)?date??initialDate:draft.date});
              }}><span><Icon name="close"/></span></button>
          </div>
          {p.taken&&<time dateTime={p.taken}>{p.taken}</time>}
        </li>)}</ul>}
      {!entry&&dates.length>1&&<label className="field"><span>{t("Photos from different dates","照片跨天")}</span>
        <ChoiceSelect value={separate?"split":"merge"} onChange={e=>{
          setSplit(e.target.value==="split");
          setDirty(true);
        }}><option value="merge">{t("Keep together","合成一条")}</option><option value="split">{t("Split by capture date","按拍摄日期分开")}</option></ChoiceSelect></label>}
      <label className="field"><span>{t("Note","小纸条")}</span><NoteTextarea className={styles.noteInput} maxLength={8000} value={draft.note} onChange={e=>change({note:e.target.value})}/></label>
      <div className={styles.extras}>
        <Disclosure title={t("Album link","相册链接")} defaultOpen={Boolean(entry?.album)}>
          <label className="field"><input aria-label={t("Album link","相册链接")} type="url" pattern="https?://.+" placeholder="https://" maxLength={2048} value={draft.album}
            onChange={e=>{e.currentTarget.setCustomValidity("");change({album:e.target.value});}}
            onInvalid={e=>e.currentTarget.setCustomValidity(t("Enter an HTTP or HTTPS link.","请输入以 HTTP 或 HTTPS 开头的链接。"))}/></label>
        </Disclosure>
        {!preview&&<MemoryChroniclePicker source={draft.source} onChange={source=>change({source})}/>}
      </div>
      {entry&&<button type="button" className="button danger" onClick={()=>setConfirm(true)} data-delete="action">{t("Delete memory","删除回忆")}</button>}
      </>}
      {error&&<ErrorNotice>{error}</ErrorNotice>}
    </form>
  </FormSheet>;
}
