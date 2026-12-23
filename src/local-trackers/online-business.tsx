import {useContext,useEffect,useLayoutEffect,useMemo,useSyncExternalStore,type ReactNode} from "react";
import {BusinessRequestContext} from "@/components/business-request-context";
import {FormPreviewContext} from "@/components/form-preview";
import {installBusinessRequest,readLocalBusiness,type BusinessRequest} from "@/lib/business-request";
import {clearClientJsonCache} from "@/lib/client-json-cache";
import {ErrorNotice} from "@/components/error-notice";
import {useState} from "react";
import {beginOfflineCopyUpdate,getOfflineCopyWarnings,subscribeOfflineCopyWarnings} from "./offline-copy-warnings";
import {useLocale} from "@/components/locale-controller";
import {dateInEvaOrbit} from "@/lib/time";
import {isPreviewAccount,type LocalAccount,type TrackerPlatform} from "./platform";
import {requestFailure} from "@/lib/request-diagnostics";
import {responseError} from "@/lib/response-error";
import {journalAuxiliaryRequest} from "@/lib/business-request-policy";
import {syncModules} from "@/lib/sync-modules";

export const onlineBusinessChanged = "eo:online-business-changed";
const Context=BusinessRequestContext;
function copyLabel(resource:string, english:boolean) {
  const [key,,day]=resource.split("/");
  const id=key==="memos"?"memo":key==="important-dates"?"days":key;
  const label=syncModules.find(module=>module.id===id)?.[english?"en":"zh"]??key;
  return day ? `${label} · ${day}` : label;
}
function offlineCopy(platform:TrackerPlatform,account:LocalAccount,resource:string):{key:string;refresh:()=>Promise<unknown>} {
  switch(resource){
    case "important-dates":return {key:resource,refresh:async()=>{
      if(!navigator.onLine)throw new Error("Offline");
      const response=await platform.businessRequest(account,"/api/important-dates",{cache:"no-store"});
      if(!response.ok)throw new Error("Could not refresh important dates");
    }};
    case "journal":return {key:resource,refresh:async()=>{
      const [list,home]=await Promise.all([
        platform.businessRequest(account,"/api/journal?sort=desc&search=",{cache:"no-store"}),
        platform.homeResource(account,"day",dateInEvaOrbit(),true),
      ]);
      if(!list.ok||!home)throw new Error("Could not refresh journal copies");
    }};
    case "trackers":return {key:resource,refresh:async()=>{}};
    case "food":return {key:resource,refresh:()=>platform.foodSnapshot(account,true)};
    case "tasks":case "projects":return {key:resource,refresh:()=>platform.workspaceSnapshot(account,resource,true)};
    case "health":return {key:resource,refresh:()=>platform.healthSnapshot(account,true)};
    case "cats":return {key:resource,refresh:()=>platform.catsSnapshot(account,true)};
    case "relations":return {key:resource,refresh:()=>platform.relationsSnapshot(account,true)};
    case "media":return {key:resource,refresh:()=>platform.mediaSnapshot(account,true)};
    case "subscriptions":return {key:resource,refresh:()=>platform.subscriptionsSnapshot(account,true)};
    case "chronicle":return {key:resource,refresh:()=>platform.chronicleSnapshot(account,true)};
    case "memos":return {key:resource,refresh:()=>platform.memoSnapshot(account,true)};
    case "inbox":return {key:resource,refresh:()=>platform.inboxSnapshot(account,true)};
    default:{
      const day=dateInEvaOrbit();
      return {key:`home/day/${day}`,refresh:()=>platform.homeResource(account,"day",day,true)};
    }
  }
}
export function OnlineBusinessProvider({account,platform,children}:{account:LocalAccount|null;platform:TrackerPlatform;children:ReactNode}){
  const warnings=useSyncExternalStore(subscribeOfflineCopyWarnings,getOfflineCopyWarnings);
  const {english}=useLocale();
  const session=useMemo(()=>{
    if(!account||isPreviewAccount(account))return null;
    let alive=true;
    const request:BusinessRequest=async(path,init)=>{
      if(!alive)throw new Error("Account changed. Reopen the form.");
      const response=await platform.businessRequest(account,path,init);
      if(!alive)throw new Error("Account changed. Check the cloud before submitting again.");
      if(response.ok&&(init?.method??"GET").toUpperCase()!=="GET"&&!journalAuxiliaryRequest(path,(init?.method??"GET").toUpperCase())&&!(path.includes("/memories?")&&path.includes("photo=1"))){
        const domain=path.split("/")[2].split("?")[0];
        clearClientJsonCache();
        const resource=domain==="food"||domain==="drinks"?"food":domain==="project-items"?"projects":domain==="nutrition"||domain==="preferences"?"health":domain;
        const copy=offlineCopy(platform,account,resource);
        const update=beginOfflineCopyUpdate(account.accountId,copy.key);
        let snapshotUpdated=false;
        // Acknowledged writes are final. Cache work must not keep the form submitting
        // or turn an acknowledged save into an apparent failure/retry.
        void (async()=>{
          const result=await copy.refresh();
          if(result===null)throw new Error("Offline copy unavailable");
          snapshotUpdated=true;
          update.success();
        })().catch(reason=>{
          update.failure(requestFailure(reason,`${resource} · refresh offline copy`).message);
        }).finally(()=>{
          if(alive)window.dispatchEvent(new CustomEvent(onlineBusinessChanged,{detail:{accountId:account.accountId,path,resource,snapshotUpdated}}));
        });

      }
      return response;
    };
    return {request,activate:()=>{alive=true;},dispose:()=>{alive=false;}};
  },[account,platform]);
  useLayoutEffect(()=>{
    clearClientJsonCache();
    if(!session)return;
    session.activate();
    const uninstall=installBusinessRequest(session.request);
    return()=>{session.dispose();uninstall();clearClientJsonCache();};
  },[session]);
  return <Context.Provider value={session?.request??null}>{children}{warnings.filter(w=>w.accountId===account?.accountId).map(w=>
    <ErrorNotice key={JSON.stringify([w.accountId,w.resource])} details={w.details}>{english
      ?`Saved online. The offline copy (${copyLabel(w.resource,english)}) could not be refreshed.`
      :`已在线保存，但离线副本（${copyLabel(w.resource,english)}）刷新失败。`}</ErrorNotice>
  )}</Context.Provider>;
}
export function useOnlineBusiness(){return Boolean(useContext(Context));}
function subscribeToConnection(change:()=>void){
  window.addEventListener("online",change);window.addEventListener("offline",change);
  return()=>{window.removeEventListener("online",change);window.removeEventListener("offline",change);};
}
export function useCanWriteOnline(){
  const hasSession=useOnlineBusiness();
  const connected=useSyncExternalStore(subscribeToConnection,()=>navigator.onLine,()=>true);
  return hasSession&&connected;
}
export function OnlineForms({children}:{children:ReactNode}){
  const canWrite=useCanWriteOnline();
  return <FormPreviewContext.Provider value={!canWrite}>{children}</FormPreviewContext.Provider>;
}
// Existing snapshots remain the offline fallback, not a queue of writes.
export function useOnlineReader(fallback:BusinessRequest):BusinessRequest{
  const request=useContext(Context);
  return useMemo(()=>!request?fallback:async(path,init)=>{
    if((init?.method??"GET").toUpperCase()!=="GET")return request(path,init);
    return readLocalBusiness(request,fallback,navigator.onLine,path,init);
  },[request,fallback]);
}

const missingDetail:BusinessRequest=async()=>{throw new Error("This record is outside the downloaded snapshot.");};

export function useVisitedDetail<T>(path:string|null,revision?:string){
  const request=useContext(Context);
  const [result,setResult]=useState<{path:string;revision?:string;data?:T;error?:string}>();
  useEffect(()=>{
    if(!path||!request)return;
    const controller=new AbortController(),{signal}=controller;
    const publish=(data:T)=>{if(!signal.aborted)setResult({path,revision,data});};
    void readLocalBusiness<T>(request,missingDetail,navigator.onLine,path,{signal},publish).then(async response=>{
      if(response.ok){publish(await response.json());return;}
      const error=await responseError(response,"Could not load this record.");
      if(!signal.aborted)setResult({path,revision,error});
    }).catch(reason=>{
      if(!signal.aborted)setResult(current=>current?.path===path&&current.revision===revision&&current.data!==undefined?current:
        {path,revision,error:reason instanceof Error?reason.message:"Could not load this record."});
    });
    return()=>controller.abort();
  },[path,request,revision]);
  const current=result?.path===path&&result.revision===revision?result:undefined;
  return {data:current?.data,error:current?.error,busy:Boolean(path&&request&&!current)};
}
