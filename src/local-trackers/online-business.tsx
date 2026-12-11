import {useContext,useEffect,useLayoutEffect,useMemo,type ReactNode} from "react";
import {BusinessRequestContext} from "@/components/business-request-context";
import {FormPreviewContext} from "@/components/form-preview";
import {installBusinessRequest,readLocalBusiness,type BusinessRequest} from "@/lib/business-request";
import {clearClientJsonCache} from "@/lib/client-json-cache";
import {ErrorNotice} from "@/components/error-notice";
import {useState} from "react";
import {dateInEvaOrbit} from "@/lib/time";
import {isPreviewAccount,type LocalAccount,type TrackerPlatform} from "./platform";
import {requestFailure} from "@/lib/request-diagnostics";
import {responseError} from "@/lib/response-error";

export const onlineBusinessChanged = "eo:online-business-changed";
const Context=BusinessRequestContext;
export function OnlineBusinessProvider({account,platform,children}:{account:LocalAccount|null;platform:TrackerPlatform;children:ReactNode}){
  const [warning,setWarning]=useState<{accountId:string;text:string}|null>(null);
  const session=useMemo(()=>{
    if(!account||isPreviewAccount(account))return null;
    let alive=true;
    const request:BusinessRequest=async(path,init)=>{
      if(!alive)throw new Error("Account changed. Reopen the form.");
      const response=await platform.businessRequest(account,path,init);
      if(!alive)throw new Error("Account changed. Check the cloud before submitting again.");
      if(response.ok&&(init?.method??"GET").toUpperCase()!=="GET"){
        const domain=path.split("/")[2];
        clearClientJsonCache();
        const resource=domain==="food"||domain==="drinks"?"food":domain==="project-items"?"projects":domain==="nutrition"||domain==="preferences"?"health":domain;
        let snapshotUpdated=false;
        const refresh=domain==="important-dates"?async()=>{const result=await platform.businessRequest(account,"/api/important-dates",{cache:"no-store"});if(!result.ok)throw new Error("Could not refresh important dates");}:domain==="trackers"?async()=>{}:domain==="food"||domain==="drinks"?()=>platform.foodSnapshot(account,true):domain==="tasks"||domain==="projects"||domain==="project-items"?()=>platform.workspaceSnapshot(account,domain==="project-items"?"projects":domain,true):domain==="health"||domain==="nutrition"||domain==="preferences"?()=>platform.healthSnapshot(account,true):domain==="cats"?()=>platform.catsSnapshot(account,true):domain==="relations"?()=>platform.relationsSnapshot(account,true):domain==="media"?()=>platform.mediaSnapshot(account,true):domain==="subscriptions"?()=>platform.subscriptionsSnapshot(account,true):domain==="chronicle"?()=>platform.chronicleSnapshot(account,true):domain==="memos"?()=>platform.memoSnapshot(account,true):domain==="inbox"?()=>platform.inboxSnapshot(account,true):()=>platform.homeResource(account,"day",dateInEvaOrbit(),true);
        // Acknowledged writes are final. Cache work must not keep the form submitting
        // or turn an acknowledged save into an apparent failure/retry.
        void refresh().then(()=>{snapshotUpdated=true;if(alive)setWarning(null);},reason=>{if(alive)setWarning({accountId:account.accountId,text:`Saved online. The offline copy could not be refreshed; connect again before relying on it. ${requestFailure(reason,`${resource} · refresh offline copy`).message}`});}).finally(()=>{if(alive)window.dispatchEvent(new CustomEvent(onlineBusinessChanged,{detail:{accountId:account.accountId,path,resource,snapshotUpdated}}));});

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
  return <Context.Provider value={session?.request??null}>{children}{warning&&warning.accountId===account?.accountId&&<ErrorNotice>{warning.text}</ErrorNotice>}</Context.Provider>;
}
export function useOnlineBusiness(){return Boolean(useContext(Context));}
export function OnlineForms({children}:{children:ReactNode}){
  const request=useContext(Context);
  return <FormPreviewContext.Provider value={!request}>{children}</FormPreviewContext.Provider>;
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
    void readLocalBusiness(request,missingDetail,navigator.onLine,path,{signal}).then(async response=>{
      if(!response.ok)throw new Error(await responseError(response,"Could not load this record."));
      const data:T=await response.json();
      if(!signal.aborted)setResult({path,revision,data});
    }).catch(reason=>{
      if(!signal.aborted)setResult({path,revision,error:reason instanceof Error?reason.message:"Could not load this record."});
    });
    return()=>controller.abort();
  },[path,request,revision]);
  const current=result?.path===path&&result.revision===revision?result:undefined;
  return {data:current?.data,error:current?.error,busy:Boolean(path&&request&&!current)};
}
