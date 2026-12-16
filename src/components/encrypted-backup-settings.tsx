"use client";
import {useEffect,useRef,useState} from "react";
import {useLocale} from "./locale-controller";
import {SettingsSection} from "./settings-detail";
import {Disclosure} from "./disclosure";
import {ErrorNotice} from "./error-notice";
import {FileSelectField} from "./file-select-field";
import {createBrowserBackup,inspectBrowserBackup,type BrowserBackupPreview} from "../lib/backup-browser";

const LAST="evaorbit:last-encrypted-verified-backup";
export function EncryptedBackupSettings(){
 const {english}=useLocale(),t=(zh:string,en:string)=>english?en:zh;
 const [password,setPassword]=useState(""),[confirm,setConfirm]=useState(""),[phone,setPhone]=useState<File[]>([]),[selected,setSelected]=useState<File|null>(null);
 const [preview,setPreview]=useState<BrowserBackupPreview|null>(null),[error,setError]=useState(""),[progress,setProgress]=useState(""),[busy,setBusy]=useState(false),[last,setLast]=useState<string|null>(null),[ready,setReady]=useState(false);
 const [generatedPhone,setGeneratedPhone]=useState<File[]|null>(null);
 const abort=useRef<AbortController|null>(null),generated=useRef<Awaited<ReturnType<typeof createBrowserBackup>>|null>(null),url=useRef<string|null>(null);
 const label=(value:string)=>{
  if(english)return value;
  const translations:Record<string,string>={"tracker.json not included":"未纳入手机 Tracker 资料","parlor.json not included":"未纳入手机 Parlor 资料","health-local.json not included":"未纳入手机健康本机资料","preferences.json not included":"未纳入本机偏好","Local SQLite keeps cloud Health/Hermes history in a pending archive":"本地 SQLite 中的云健康与 Hermes 历史暂存待处理区","Native Health and preference activation is not yet implemented":"尚未实现手机健康及偏好的自动激活","Restored Tracker queues are paused pending reconciliation":"恢复后的 Tracker 队列暂停，需先核对","EventKit links require manual source matching; Apple writes are not replayed":"EventKit 需重新匹配来源，不重放 Apple 写入","Parlor semantic references and native checksum are validated again on iPhone before writing":"Parlor 在手机写入前再次校验原生校验和及语义引用"};
  if(value.startsWith("Tracker icons missing: "))return `缺少 ${value.split(": ")[1]} 个本机 Tracker 图标`;
  return translations[value]??value.replace(" not included"," 未纳入");
 };
 useEffect(()=>{const timer=window.setTimeout(()=>{try{setLast(localStorage.getItem(LAST));}catch{/* Storage is optional. */}},0);return()=>{window.clearTimeout(timer);abort.current?.abort();void generated.current?.dispose();if(url.current)URL.revokeObjectURL(url.current);};},[]);
 async function run(create:boolean){
  if(create&&(password!==confirm||password.length<12)){setError(t("请输入至少 12 个字符的密码并确认一致","Use at least 12 characters and confirm the password"));return;}
  if(!create&&!selected)return;
  setBusy(true);setError("");setPreview(null);abort.current=new AbortController();
  try{
   const onProgress=(stage:string,bytes:number)=>setProgress(`${stage==="business.zip"?t("下载云端记录与原图","Downloading records & images"):stage==="verify"?t("验证文件","Verifying file"):t("加密写入","Encrypting file")} · ${(bytes/1024/1024).toFixed(1)} MiB`);
   if(create){
    if(url.current){URL.revokeObjectURL(url.current);url.current=null;}await generated.current?.dispose();generated.current=null;setReady(false);
    const result=await createBrowserBackup(password,phone,abort.current.signal,onProgress);generated.current=result;setGeneratedPhone(phone);setPreview(result.preview);setReady(true);
    const time=new Date().toISOString();try{localStorage.setItem(LAST,time);}catch{/* Optional device history. */}setLast(time);
   }else setPreview(await inspectBrowserBackup(selected!,password,abort.current.signal,onProgress));
  }catch(caught){setError(caught instanceof Error?caught.message:t("备份操作失败","Backup operation failed"));}
  finally{setPassword("");setConfirm("");setBusy(false);setProgress("");}
 }
 function save(){const result=generated.current;if(!result)return;if(url.current)URL.revokeObjectURL(url.current);url.current=URL.createObjectURL(result.file);const a=document.createElement("a");a.href=url.current;a.download=`evaorbit-${result.preview.exportedAt.slice(0,10)}.eobak`;a.click();}
 return <>
  <SettingsSection title={t("加密备份","Encrypted backup")}>
   <label className="field"><span>{t("备份密码","Backup password")}</span><input type="password" autoComplete="new-password" value={password} disabled={busy} onChange={e=>setPassword(e.target.value)}/></label>
   <label className="field"><span>{t("确认密码（创建时）","Confirm password (creating)")}</span><input type="password" autoComplete="new-password" value={confirm} disabled={busy} onChange={e=>setConfirm(e.target.value)}/></label>
   <p>{t("密码遗失将无法恢复。请单独保管密码。","A lost password cannot be recovered. Keep it separately.")}</p>
   <Disclosure title={t("纳入手机导出资料","Include phone exports")}>
    <FileSelectField label={t("选择手机汇总或 Tracker / Parlor 导出","Select phone bundle or Tracker / Parlor exports")} files={phone} multiple accept=".json" disabled={busy} onSelect={files=>{setPhone(files);setError("");}}/>
    <p>{t("合并后只保管最终 .eobak 文件。未纳入的手机资料会列为缺失。","Keep the final .eobak file after combining. Missing phone parts are listed.")}</p>
   </Disclosure>
   <button type="button" className="button primary" disabled={busy} onClick={()=>void run(true)}>{t("创建加密备份","Create encrypted backup")}</button>
   {ready&&<button type="button" className="button secondary" onClick={save}>{t("保存备份文件","Save backup file")}</button>}
   {ready&&generatedPhone!==phone&&<p role="status">{t("手机资料选择已更改；已生成的备份仍是上一次的内容。","Phone exports changed. The saved backup still contains the previous selection.")}</p>}
   {last&&<p>{t("最近生成并校验：","Last generated and verified: ")}{new Date(last).toLocaleString()}</p>}
  </SettingsSection>
  <SettingsSection title={t("验证与恢复预览","Verify & preview recovery")}>
   <FileSelectField label={t("选择备份文件","Select backup file")} files={selected?[selected]:[]} accept=".eobak,.age" disabled={busy} onSelect={files=>{setSelected(files[0]??null);setPreview(null);setError("");}}/>
   <button type="button" className="button secondary" disabled={busy||!selected||!password} onClick={()=>void run(false)}>{t("验证并预览","Verify & preview")}</button>
   {busy&&<><p role="status">{progress||t("正在处理…","Working…")}</p><button type="button" className="button secondary" onClick={()=>abort.current?.abort()}>{t("取消","Cancel")}</button></>}
   {error&&<ErrorNotice>{error}</ErrorNotice>}
   {preview&&<div role="status">
    <p>{t("完整性校验通过 · ","Integrity verified · ")}{new Date(preview.exportedAt).toLocaleString()} · v{preview.container.version}</p>
    <p>{Object.values({...preview.records,...preview.supplemental}).reduce((a,b)=>a+b,0)} {t("条业务记录","business records")} · {preview.images} {t("个原图绑定","original image bindings")} · {preview.storedFiles} {t("个其他受管文件","other managed files")}</p>
    <p>{preview.container.missing.length?t(`存在 ${preview.container.missing.length} 项缺失`,`Missing items: ${preview.container.missing.length}`):t("声明的资料均已纳入","All declared parts included")}</p>
    <p>{t("仅预览；当前资料未改动。正式恢复请使用桌面隔离恢复工具。","Preview only; current data is unchanged. Use the desktop isolated restore tool to restore.")}</p>
    <Disclosure title={t("模块数量与缺失项目","Module counts & missing items")}>
     <ul>{Object.entries({...preview.records,...preview.supplemental}).map(([key,count])=><li key={key}>{key}: {count}</li>)}</ul>
     <ul>{preview.container.missing.map(item=><li key={item}>{label(item)}</li>)}</ul>
     <ul>{preview.container.restoreLimitations?.map(item=><li key={item}>{label(item)}</li>)}</ul>
    </Disclosure>
    <p>{t("请保存到本地，再自行上传私人百度网盘。系统无法确认下载已保存或上传。","Save locally, then upload to your private Baidu drive. Saving and uploading cannot be confirmed by this app.")}</p>
   </div>}
  </SettingsSection>
 </>;
}
