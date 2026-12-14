import {useLocalNativeEnabled} from "./native-integrations";
import {useLocalInitialPath,LocalRouteContext} from "./routes";
import {LocalSyncManager} from "./sync-manager";
import {AccountSettings} from "@/components/account-settings";
import { useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { SettingsDirectory } from "@/app/settings/settings-directory";
import { AppearanceSettings } from "@/components/appearance-settings";
import { PaletteEditor } from "@/components/palette-settings";
import {ParlorSettings} from "@/components/parlor-settings";
import { LifeDaySettings } from "@/app/settings/life-day-settings";
import { CalendarInterpretationView } from "@/app/settings/calendar-interpretation/view";
import { TimelineAssociationView } from "@/app/settings/timeline-association/view";
import type { TimelineAssociationSettings } from "@/lib/timeline-association";
import type { Tracker } from "@/lib/types";
import { AppleIntegrationSection } from "@/app/settings/apple-integration/section";
import { AppleHealthSection } from "@/app/health/apple-health-section";
import { NativeNotificationControl } from "@/components/native-notification-control";
import { AccountBackupSettings } from "@/components/account-backup-settings";
import {browserBackupPreferences} from "@/lib/backup-preferences-browser";
import {TrackerRestoreSettings} from "./tracker-restore-settings";
import { SettingsDetail } from "@/components/settings-detail";
import { LocalBackAction } from "./navigation-header";
import { ErrorNotice } from "@/components/error-notice";
import { PageHeading } from "@/components/page-heading";
import { PageLoading } from "@/components/page-loading";
import { ReiconAssetContext } from "@/components/reicon-symbol";
import { useLocale } from "@/components/locale-controller";
import { nativeCall } from "@/lib/native-bridge";
import { responseError } from "@/lib/response-error";
import type { CalendarInterpretation } from "@/lib/calendar-interpretation";
import type { CalendarEvent } from "@/lib/types";
import { browserTrackerExport, type LocalAccount, type TrackerPlatform } from "./platform";

export function SettingsWorkspace({ account, platform, onSignIn, onSignOut }: { account: LocalAccount; platform: TrackerPlatform; onSignIn: () => void; onSignOut: () => void }) {
  const { english } = useLocale();
  const nativeEnabled=useLocalNativeEnabled();
  const localRoute=useContext(LocalRouteContext);
  const [section, setSection] = useState(useLocalInitialPath("/settings").split(/[?#]/, 1)[0].replace(/^\/settings$/, ""));
  const [backupWarning,setBackupWarning]=useState("");
  async function exportPhone(){
    setBackupWarning("");
    try{
      const info=await nativeCall<{methods?:string[]}>("host.getInfo");
      if(!info.methods?.includes("backup.exportLocalParts"))throw new Error(english?"Install the updated Host to export phone data. Existing data is preserved.":"请安装新版 Host 后导出手机资料，现有数据已保留。");
      await nativeCall("backup.exportLocalParts",{accountId:account.accountId,webPreferences:await browserBackupPreferences(account.accountId)});
    }catch(reason){setBackupWarning(reason instanceof Error?reason.message:String(reason));}
  }
  const request = useCallback((path: RequestInfo | URL, init?: RequestInit) => {
    if (typeof path !== "string") return Promise.reject(new Error("Unsupported settings request"));
    return platform.settingsConfiguration(account, path, init);
  }, [platform, account]);
  const aiRequest = useCallback((path: string, init?: RequestInit) => platform.aiConfiguration(account, path, init), [platform, account]);
  function navigate(path: string) { if(path.startsWith("/ai")){localRoute.navigate(path);return;} setSection(path); window.scrollTo({ top: 0, behavior: "instant" }); }
  async function exportLocal() {
    setBackupWarning("");
    if (platform.native) {
      const result=await nativeCall<{shared:boolean;missingImageCount?:number}>("trackers.exportState");
      if(!result.shared)return false;
      if(result.missingImageCount===undefined||result.missingImageCount>0)setBackupWarning(english?"Tracker changes were exported. Some icons are unavailable in this export; also make a complete cloud image backup when connected.":"Tracker 修改已导出。此文件未能包含全部图标，联网后请同时导出云端完整图片备份。");
      return true;
    }
    const state = await browserTrackerExport(account);
    if(state.missingImages.length)setBackupWarning(english?"Tracker changes were exported; missing icons are listed in the file. Make a complete cloud image backup when connected.":"Tracker 修改已导出，缺失图标已在文件中列明。联网后请同时导出云端完整图片备份。");
    const url = URL.createObjectURL(new Blob([JSON.stringify(state, null, 2)], { type: "application/json" }));
    const link = document.createElement("a"); link.href = url; link.download = "evaorbit-trackers-local.json"; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const back = <LocalBackAction onBack={section ? () => navigate(section === "/settings/app-appearance/colors" ? "/settings/app-appearance" : "") : undefined} />;
  const web = (path: string) => <a className="button secondary" href={`https://eva-orbit.vercel.app${path}`} target="_blank" rel="noreferrer">{english ? "Manage on Web" : "在网页版管理"}</a>;
  const detail = (title: string, children: ReactNode) => <>{back}<SettingsDetail embedded title={title} className="local-settings">{children}</SettingsDetail></>;
  const nativeNote = !nativeEnabled&&<p className="muted">{english ? "Connect with the primary account to edit these settings. Test accounts can view device status." : "请联网并使用主账号编辑这些设置。测试账号可查看设备状态。"}</p>;

  if (section === "/settings/data-sync") return <>{back}<LocalSyncManager key={account.accountId} account={account} platform={platform}/></>;
  if (section === "/settings/app-appearance/colors") return detail(english ? "Custom colors" : "自定义配色", <PaletteEditor />);
  if (section === "/settings/app-appearance") return detail(english ? "App & Appearance" : "应用与外观", <AppearanceSettings localOnly onColors={() => navigate("/settings/app-appearance/colors")} />);
  if (section === "/settings/life-day") return <>{back}<LifeDaySettings request={request} embedded /></>;
  if (section === "/settings/ai-connection") return <ParlorSettings accountId={account.accountId} back={back} providerRequest={aiRequest}/>;
  if (section === "/settings/calendar-interpretation") return <>{back}<LocalCalendarSettings request={request} onAppleIntegration={() => navigate("/settings/apple-integration")} /></>;
  if (section === "/settings/timeline-association") return <>{back}<LocalTimelineAssociationSettings key={account.accountId} request={request} onSaved={() => { try { localStorage.setItem(`eo:timeline-association-saved:${account.accountId}`, String(Date.now())); } catch { /* Home still refreshes on entry. */ } window.dispatchEvent(new Event("eo:online-business-changed")); }} /></>;
  if (section === "/settings/health-native") return detail(english ? "Apple Health" : "Apple 健康", <><AppleHealthSection readOnly={!nativeEnabled} />{nativeNote}</>);
  if (section === "/settings/apple-integration") return detail(english ? "Apple Integration" : "Apple 日历与提醒事项", <><AppleIntegrationSection readOnly={!nativeEnabled} />{nativeNote}</>);
  if (section === "/settings/notifications") return detail(english ? "Notifications" : "通知", <><div className="notification-channels"><NativeNotificationControl readOnly={!nativeEnabled} /></div><section className="notification-channel"><h2>{english ? "Reminder rules & delivery" : "提醒规则与投递"}</h2><p>{english ? "Manage Bark, browser push, reminder rules and delivery history with your online account." : "Bark、网页推送、提醒规则与投递历史由在线账户管理。"}</p>{web("/settings/notifications")}</section>{nativeNote}</>);
  if (section === "/settings/data-backup") return detail(english ? "Account & Backup" : "账户与备份", <>{backupWarning&&<ErrorNotice>{backupWarning}</ErrorNotice>}<AccountBackupSettings account={<AccountSettings email={account.email} onSwitch={onSignIn} onSignOut={async()=>{await platform.signOut();onSignOut();}}/>} onExport={exportLocal} onExportPhone={platform.native?exportPhone:undefined} onSync={()=>navigate("/settings/data-sync")} /><TrackerRestoreSettings account={account} platform={platform}/></>);

  return <>{back}<SettingsDirectory onNavigate={navigate} /></>;
}

function LocalTimelineAssociationSettings({ request, onSaved }: { request: typeof fetch; onSaved: () => void }) {
  const { english } = useLocale();
  const [data, setData] = useState<{ settings: TimelineAssociationSettings; trackers: Tracker[] } | null>(null), [error, setError] = useState(""), [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    request("/api/timeline-association", { cache: "no-store" }).then(async response => {
      if (!response.ok) throw new Error(await responseError(response, english ? "Could not load Timeline rules." : "无法读取 Timeline 关联规则。"));
      const value = await response.json(); if (active) { setData(value); setError(""); }
    }).catch(reason => { if (active) setError(reason instanceof Error ? reason.message : String(reason)); });
    return () => { active = false; };
  }, [request, retry, english]);
  if (data) return <TimelineAssociationView {...data} request={request} embedded onSaved={onSaved} />;
  return <div className="page settings-detail-page">{error ? <><ErrorNotice>{error}</ErrorNotice><button type="button" className="button secondary" onClick={() => setRetry(value => value + 1)}>{english ? "Retry" : "重试"}</button></> : <PageLoading title="Timeline 关联规则" englishTitle="Timeline association rules" />}</div>;
}

function LocalCalendarSettings({ request, onAppleIntegration }: { request: typeof fetch; onAppleIntegration: () => void }) {
  const { english } = useLocale();
  const [data, setData] = useState<{ settings: CalendarInterpretation; records: CalendarEvent[] } | null>(null), [error, setError] = useState(""), [retry, setRetry] = useState(0);
  const [assets, setAssets] = useState<Record<string, string>>({});
  const [iconError, setIconError] = useState("");
  useEffect(() => {
    let active = true;
    request("/api/calendar-interpretation", { cache: "no-store" }).then(async response => {
      if (!response.ok) throw new Error(await responseError(response, english ? "Could not load calendar rules." : "无法读取日历规则。"));
      const value = await response.json(); if (active) { setData(value); setError(""); }
    }).catch(reason => { if (active) setError(reason instanceof Error ? reason.message : String(reason)); });
    import("virtual:eo-reicon-assets").then(catalog => { if (active) { setAssets(catalog.default); setIconError(""); } }).catch(() => { if (active) setIconError(english ? "Icons could not load. Retry to load the icon catalog." : "图标目录加载失败，请重试。"); });
    return () => { active = false; };
  }, [request, retry, english]);
  if (data) return <ReiconAssetContext.Provider value={assets}>{(error||iconError) && <div className="page"><ErrorNotice inline>{error||iconError}</ErrorNotice><button className="text-button" onClick={() => { setError(""); setIconError(""); setRetry(value => value + 1); }}>{english ? "Retry" : "重试"}</button></div>}<CalendarInterpretationView initialSettings={data.settings} records={data.records} request={request} embedded onAppleIntegration={onAppleIntegration} /></ReiconAssetContext.Provider>;
  return <div className="page settings-detail-page"><PageHeading eyebrow="" title={english ? "Calendar interpretation" : "日历解读"} />{error ? <><ErrorNotice>{error}</ErrorNotice><button className="button secondary" onClick={() => { setError(""); setRetry(value => value + 1); }}>{english ? "Retry" : "重试"}</button></> : <PageLoading title="日历规则" englishTitle="calendar rules" compact />}</div>;
}
