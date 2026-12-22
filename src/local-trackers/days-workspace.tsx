import { useWorkspaceScroll } from "./use-workspace-scroll";
import { useContext, useEffect, useMemo } from "react";
import {LocalBackAction} from "./navigation-header";
import {LocalRouteContext} from "./routes";
import { DaysView } from "@/app/days/days-view";
import { BusinessRequestContext } from "@/components/business-request-context";
import { registerLocalRefresh } from "./refresh";
import type { BusinessRequest } from "@/lib/business-request";
import type { LocalAccount, TrackerPlatform } from "./platform";

export function DaysWorkspace({ account, platform,replacePath }: { replacePath:(path:string)=>void;account: LocalAccount; platform: TrackerPlatform }) {
  const {path}=useContext(LocalRouteContext);
  const query=new URL(path,"https://offline.invalid").searchParams;
  const memoryId=Number(query.get("memories"));
  useWorkspaceScroll(memoryId ? "memories/"+memoryId : "days");
  const back=()=>replacePath("/days?preview="+memoryId);
  const online = useContext(BusinessRequestContext);
  const cachedRequest = useMemo<BusinessRequest>(() => (path, init) =>
    platform.businessRequest(account, path, { ...init, cacheOnly: true }), [platform, account]);
  const request = useMemo<BusinessRequest>(() => async (path, init) => {
    // Photo keys include their version: a downloaded image needs no network read.
    if ((init?.method ?? "GET") === "GET" && /^\/api\/important-dates\/[1-9][0-9]*\/background\?v=/.test(path)) {
      try { return await cachedRequest(path, init); } catch { /* Download a missing version online. */ }
    }
    if (online) return online(path, init);
    if ((init?.method ?? "GET") !== "GET") throw new Error("Connect and sign in to save this date.");
    return cachedRequest(path, init);
  }, [online, cachedRequest]);
  useEffect(() => registerLocalRefresh(async () => { window.dispatchEvent(new Event("eo:days-refresh")); }), []);
  return <BusinessRequestContext.Provider value={request}><LocalBackAction onBack={memoryId?back:undefined}/>
    <DaysView local cachedRequest={cachedRequest} navigation={{
      memoryId,previewId:Number(query.get("preview")),back,
      open:id=>{replacePath("/days?memories="+id);},clear:()=>replacePath("/days")
    }}/></BusinessRequestContext.Provider>;
}
