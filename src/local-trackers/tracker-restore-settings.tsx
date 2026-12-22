import {useState} from "react";
import {SettingsSection} from "../components/settings-detail";
import {useLocale} from "../components/locale-controller";
import {ErrorNotice} from "../components/error-notice";
import {FileSelectField} from "../components/file-select-field";
import {inspectBrowserBackup,type BrowserBackupPreview} from "../lib/backup-browser";
import {restoreTrackerBackup} from "../lib/backup-native";
import type {LocalAccount,TrackerPlatform} from "./platform";

export function TrackerRestoreSettings({account,platform}:{account:LocalAccount;platform:TrackerPlatform}){
 const {english}=useLocale(),t=(zh:string,en:string)=>english?en:zh;
 const [file,setFile]=useState<File|null>(null),[password,setPassword]=useState(""),[preview,setPreview]=useState<BrowserBackupPreview|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(""),[restored,setRestored]=useState(false);
 async function verify(){if(!file)return;setBusy(true);setError("");setPreview(null);try{const value=await inspectBrowserBackup(file,password,new AbortController().signal,()=>{},true);if(value.container.accountId!==account.accountId)throw new Error(t("备份属于其他账户","Backup belongs to a different account"));if(!value.nativeParts["tracker.json"])throw new Error(t("备份未包含手机 Tracker","Backup has no phone Tracker data"));setPreview(value);}catch(reason){setError(reason instanceof Error?reason.message:String(reason));}finally{setPassword("");setBusy(false);}}
 async function restore(){if(!preview)return;setBusy(true);setError("");try{await restoreTrackerBackup(platform.storage(account),preview.nativeParts["tracker.json"],account.accountId);setRestored(true);setPreview(null);}catch(reason){setError(reason instanceof Error?reason.message:String(reason));}finally{setBusy(false);}}
 return <SettingsSection title={t("恢复本机 Tracker","Restore local Tracker")}>
  <FileSelectField label={t("加密备份文件","Encrypted backup file")} files={file?[file]:[]} accept=".eobak,.age" disabled={busy} onSelect={files=>{setFile(files[0]??null);setPreview(null);}}/>
  <label className="field"><span>{t("备份密码","Backup password")}</span><input type="password" autoComplete="off" disabled={busy} value={password} onChange={e=>setPassword(e.target.value)}/></label>
  <button type="button" className="button secondary" disabled={busy||!file||!password} onClick={()=>void verify()}>{t("验证并预览","Verify & preview")}</button>
  {preview&&<><p>{t("已验证","Verified")} · {new Date(preview.exportedAt).toLocaleString()}</p><p>{t("仅恢复到空的本机副本，恢复后同步保持暂停。两套记录、待提交操作和原 mutation ID 均保留。","Restores into an empty local replica with sync paused. Both states, pending operations and original mutation IDs are preserved.")}</p><button type="button" className="button primary" disabled={busy} onClick={()=>void restore()}>{t("确认恢复到空副本","Restore into empty replica")}</button></>}
  {restored&&<><p role="status">{t("已恢复到本机；队列同步暂停，需先核对冲突。","Restored locally; queue sync is paused pending reconciliation.")}</p><button type="button" className="button secondary" onClick={()=>window.location.reload()}>{t("重新载入本机资料","Reload local data")}</button></>}
  {error&&<ErrorNotice>{error}</ErrorNotice>}
 </SettingsSection>;
}
