import {observeCopyDownload} from "./offline-copy-warnings";
import {notifySessionExpired} from "./session-events";
import {allowsSettingsConfiguration} from "../lib/settings-configuration-request";
import {allowsBusinessRequest,auxiliaryBusinessRequest} from "../lib/business-request-policy";
import {trackerReplicaState,requireReplicaMutations,validateReplicaHandshake} from "../lib/tracker-replica";
import {allowsAiConfiguration} from "../lib/ai-configuration-request";
import {workspaceKinds,validateWorkspaceSnapshot,type WorkspaceKind,type WorkspaceReadonlySnapshot} from "../lib/workspace-readonly";
import {validateMediaSnapshot,type MediaReadonlySnapshot} from "../lib/media-readonly";
import {validateRelationsSnapshot,type RelationsReadonlySnapshot} from "../lib/relations-readonly";
import {validateHealthSnapshot,type HealthReadonlySnapshot} from "../lib/health-readonly";
import {buildInboxSnapshot,validateInboxSnapshot,type InboxReadonlySnapshot} from "../lib/inbox-readonly";
import {buildMemoSnapshot,validateMemoSnapshot,type MemoReadonlySnapshot} from "../lib/memo-readonly";
import {buildChronicleSnapshot,validateChronicleSnapshot,type ChronicleReadonlySnapshot} from "../lib/chronicle-readonly";
import {validateSubscriptionsSnapshot,type SubscriptionsReadonlySnapshot} from "../lib/subscriptions-readonly";
import {validateCatsSnapshot,type CatsReadonlySnapshot} from "../lib/cats-readonly";
import type { TrackerLocalState, TrackerStorage } from "../lib/tracker-local-store";
import type { TrackerSyncRequest, TrackerSyncResponse } from "../lib/tracker-local-contract";
import { nativeCall,NativeBridgeError } from "../lib/native-bridge";
import { responseError } from "../lib/response-error";
import {trackerBackup} from "../lib/tracker-backup";
import {diagnosticFetch,requestOperation} from "../lib/request-diagnostics";
import { fetchReadonlyTrackers, readonlyTrackerState, type TrackerReadonlySnapshot } from "../lib/tracker-readonly";
import { homeResourceKey, validateHomeResource, type HomeReadonlyResource, type HomeResourceKind } from "../lib/home-readonly";
import { previewHomeResource } from "../lib/home-preview";

import {validateFoodSnapshot,type FoodReadonlySnapshot} from "../lib/food-readonly";
import {foodResourceKey,validateFoodResource,type FoodReadonlyResource,type FoodResourceKind} from "../lib/food-readonly-resource";

export type LocalAccount = { accountId: string; email: string };
export type LocalStorageUsage = {databaseBytes:number;cacheBytes:number;backupBytes:number;backupCount:number};
export type TrackerPlatform = {
  businessRequest(account:LocalAccount,path:string,init?:RequestInit & { cacheOnly?: boolean }):Promise<Response>;
  settingsConfiguration(account:LocalAccount,path:string,init?:RequestInit):Promise<Response>;
  aiConfiguration(account:LocalAccount,path:string,init?:RequestInit):Promise<Response>;
  workspaceSnapshot(account:LocalAccount,kind:WorkspaceKind,refresh?:boolean):Promise<WorkspaceReadonlySnapshot|null>;
  mediaSnapshot(account:LocalAccount,refresh?:boolean):Promise<MediaReadonlySnapshot|null>;
  relationsSnapshot(account:LocalAccount,refresh?:boolean):Promise<RelationsReadonlySnapshot|null>;
  healthSnapshot(account:LocalAccount,refresh?:boolean):Promise<HealthReadonlySnapshot|null>;
  inboxSnapshot(account:LocalAccount,refresh?:boolean):Promise<InboxReadonlySnapshot|null>;
  memoSnapshot(account:LocalAccount,refresh?:boolean):Promise<MemoReadonlySnapshot|null>;
  chronicleSnapshot(account:LocalAccount,refresh?:boolean):Promise<ChronicleReadonlySnapshot|null>;
  subscriptionsSnapshot(account:LocalAccount,refresh?:boolean):Promise<SubscriptionsReadonlySnapshot|null>;
  catsSnapshot(account:LocalAccount,refresh?:boolean):Promise<CatsReadonlySnapshot|null>;
  foodSnapshot(account:LocalAccount,refresh?:boolean):Promise<FoodReadonlySnapshot|null>;
  foodResource(account:LocalAccount,kind:FoodResourceKind,key:string,refresh?:boolean):Promise<FoodReadonlyResource|null>;
  native: boolean;
  account(): Promise<LocalAccount | null>;
  signIn(email: string, password: string): Promise<LocalAccount>;
  signOut(): Promise<void>;
  storage(account: LocalAccount): TrackerStorage;
  sync(request: TrackerSyncRequest): Promise<TrackerSyncResponse>;
  readOnly(account: LocalAccount): boolean;
  refreshReadonly(account: LocalAccount): Promise<void>;
  inspection(account: LocalAccount): Promise<{ pending: number; frozen: number; sqliteVerified?: boolean; backupFile?: string; storage?:LocalStorageUsage }>;
  homeResource(account: LocalAccount, kind: HomeResourceKind, key: string, refresh?: boolean): Promise<HomeReadonlyResource | null>;
};

let database: Promise<IDBDatabase> | undefined;
function localDatabase() {
  return database ??= new Promise((resolve, reject) => {
    const request = indexedDB.open("eo-tracker-local-v1", 1);
    request.onupgradeneeded = () => { request.result.createObjectStore("states"); request.result.createObjectStore("session"); };
    request.onsuccess = () => {
      const db = request.result, tx = db.transaction("states", "readwrite");
      const cursor = tx.objectStore("states").openCursor();
      cursor.onsuccess = () => { const row = cursor.result; if (!row) return; if (String(row.key).startsWith("lucius-readonly:") || /^business:[^:]+:\/api\/lucius(?:\/|\?|$)/.test(String(row.key))) row.delete(); row.continue(); };
      tx.oncomplete = () => resolve(db);
      tx.onabort = tx.onerror = () => reject(new Error("无法清理已退役模块缓存"));
    };
    request.onerror = () => reject(new Error("无法打开本地数据库，记录尚未保存"));
    request.onblocked = () => reject(new Error("请关闭其他 Tracker 窗口后重试"));
  });
}
async function read<T>(store: string, key: string): Promise<T | null> {
  const db = await localDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(store, "readonly");
    const request = transaction.objectStore(store).get(key);
    transaction.oncomplete = () => resolve(request.result ?? null);
    transaction.onabort = transaction.onerror = () => reject(new Error("无法读取本地数据"));
  });
}
async function saveAccount(account: LocalAccount | null) {
  const db = await localDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction("session", "readwrite");
    if (account) tx.objectStore("session").put(account, "current"); else tx.objectStore("session").delete("current");
    tx.oncomplete = () => resolve(); tx.onerror = tx.onabort = () => reject(new Error("无法保存本机会话"));
  });
}
async function saveReadonly(snapshot: TrackerReadonlySnapshot) {
  readonlyTrackerState(snapshot, snapshot.accountId);
  const db = await localDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction("states", "readwrite");
    tx.objectStore("states").put(snapshot, "readonly:" + snapshot.accountId);
    tx.oncomplete = () => resolve(); tx.onabort = tx.onerror = () => reject(new Error("只读快照保存失败，原有数据已保留"));
  });
}
function denyWrite(): never { throw new Error("当前为真实数据只读验收，写入和旧队列上传已停用"); }

async function homeResource(account: LocalAccount, native: boolean, kind: HomeResourceKind, key: string, refresh=false): Promise<HomeReadonlyResource | null> {
  const latest = kind === "day" && key === "latest" && !refresh;
  if (!latest) homeResourceKey({kind,key});
  if (!native && isPreviewAccount(account)) return previewHomeResource(account.accountId,kind,key);
  const cacheKey = `home:${account.accountId}:${kind}:${key}`;
  let value: HomeReadonlyResource | null;
  if (native) {
    const info = await nativeCall<{methods?:string[]}>("host.getInfo");
    if (!info.methods?.includes("home.readOnlyResource")) throw new Error("Install the new development Host to open Home offline. Tracker data is preserved.");
    value = await nativeCall<HomeReadonlyResource | null>("home.readOnlyResource",{accountId:account.accountId,kind,key,refresh});
  } else {
    if ((await read<LocalAccount>("session","current"))?.accountId !== account.accountId) throw new Error("Home account changed");
    if (!refresh) {
      if (latest) {
        const db=await localDatabase(),prefix=`home:${account.accountId}:day:`;
        const keys=await new Promise<IDBValidKey[]>((resolve,reject)=>{const request=db.transaction("states").objectStore("states").getAllKeys(IDBKeyRange.bound(prefix,prefix+"\uffff"));request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});
        value=keys.length?await read<HomeReadonlyResource>("states",String(keys.at(-1))):null;
      } else value=await read<HomeReadonlyResource>("states",cacheKey);
    } else {
      const identity=await api<{authenticated:boolean;accountId:string}>("session","GET");
      if (!identity.authenticated||identity.accountId!==account.accountId) throw new Error("Home account changed");
      const response=await diagnosticFetch(`/eo-api/home-readonly/${kind}/${key}`,{method:"GET",credentials:"same-origin",cache:"no-store",signal:AbortSignal.timeout(20000)});
      if(response.status===404)throw new Error("The Home read-only API is unavailable (HTTP 404). Cached data is preserved.");
      if(!response.ok)throw new Error(await responseError(response,"Could not load Home. Cached data is preserved."));
      value=validateHomeResource(await response.json(),account.accountId,kind,key);
      const finalIdentity=await api<{authenticated:boolean;accountId:string}>("session","GET");
      if(!finalIdentity.authenticated||finalIdentity.accountId!==account.accountId||(await read<LocalAccount>("session","current"))?.accountId!==account.accountId)throw new Error("Home account changed during refresh");
      await saveHomeResource(cacheKey,value);
    }
  }
  return value?validateHomeResource(value,account.accountId,kind,latest?value.key:key):null;
}
async function saveHomeResource(key:string,value:HomeReadonlyResource){
  if(new TextEncoder().encode(JSON.stringify(value)).length>4*1024*1024)throw new Error("Home snapshot exceeds the cache limit");
  const db=await localDatabase(),prefix=`home:${value.accountId}:`;
  await new Promise<void>((resolve,reject)=>{
    const tx=db.transaction("states","readwrite"),store=tx.objectStore("states");store.put(value,key);
    const cursor=store.openCursor(IDBKeyRange.bound(prefix,prefix+"\uffff")),entries:Array<{key:IDBValidKey;size:number;time:string}>=[];
    cursor.onsuccess=()=>{const row=cursor.result;if(row){entries.push({key:row.key,size:new TextEncoder().encode(JSON.stringify(row.value)).length,time:row.value.capturedAt});row.continue();}else{let bytes=0,count=0;entries.sort((a,b)=>a.key===key?-1:b.key===key?1:b.time.localeCompare(a.time)).forEach(row=>{bytes+=row.size;count++;if(count>128||bytes>64*1024*1024)store.delete(row.key);});}};
    tx.oncomplete=()=>resolve();tx.onerror=tx.onabort=()=>reject(new Error("Could not save Home snapshot"));
  });
}
async function requireReadonlyHost() {
  const info = await nativeCall<{ methods?: string[] }>("host.getInfo");
  if (!info.methods?.includes("trackers.readOnlySnapshot") || !info.methods.includes("trackers.acceptanceStatus")) throw new Error("请安装支持只读验收保护的新版开发 Host；未调用旧版同步接口");
}

async function foodSnapshot(account:LocalAccount,native:boolean,refresh:boolean):Promise<FoodReadonlySnapshot|null>{
  if(native){
    const info=await nativeCall<{methods?:string[]}>("host.getInfo");
    if(!info.methods?.includes("food.readOnlySnapshot"))throw new Error("Install the updated development Host to open Food & Drink. Existing data is preserved.");
    const value=await nativeCall<FoodReadonlySnapshot|null>("food.readOnlySnapshot",{accountId:account.accountId,refresh});
    return value?validateFoodSnapshot(value,account.accountId):null;
  }
  if((await read<LocalAccount>("session","current"))?.accountId!==account.accountId)throw new Error("Food & Drink account changed");
  const key="food-readonly:"+account.accountId;
  if(!refresh)return read<FoodReadonlySnapshot>("states",key).then(value=>value?validateFoodSnapshot(value,account.accountId):null);
  if(isPreviewAccount(account))return null;
  const identity=await api<{authenticated:boolean;accountId:string}>("session","GET");
  if(!identity.authenticated||identity.accountId!==account.accountId)throw new Error("Food & Drink account changed");
  const response=await diagnosticFetch("/eo-api/food-readonly",{method:"GET",credentials:"same-origin",cache:"no-store",signal:AbortSignal.timeout(20000)});
  if(response.status===404)throw new Error("The Food & Drink read-only API is unavailable (HTTP 404). Cached data is preserved.");
  if(!response.ok)throw new Error(await responseError(response,"Could not refresh Food & Drink. Cached data is preserved."));
  const snapshot=validateFoodSnapshot(await response.json(),account.accountId);
  const finalIdentity=await api<{authenticated:boolean;accountId:string}>("session","GET");
  if(!finalIdentity.authenticated||finalIdentity.accountId!==account.accountId)throw new Error("Food & Drink account changed during refresh");
  const db=await localDatabase();
  await new Promise<void>((resolve,reject)=>{
    const tx=db.transaction(["session","states"],"readwrite"),request=tx.objectStore("session").get("current");
    request.onsuccess=()=>{if(request.result?.accountId!==account.accountId){tx.abort();return;}tx.objectStore("states").put(snapshot,key);};
    tx.oncomplete=()=>resolve();tx.onabort=tx.onerror=()=>reject(new Error("Food & Drink snapshot was not saved. Existing data is preserved."));
  });
  return snapshot;
}

async function catsSnapshot(account:LocalAccount,native:boolean,refresh:boolean):Promise<CatsReadonlySnapshot|null>{
  if(native){
    const info=await nativeCall<{methods?:string[]}>("host.getInfo");
    if(!info.methods?.includes("cats.readOnlySnapshot"))throw new Error("Install the updated development Host to open Cats. Existing data is preserved.");
    const value=await nativeCall<CatsReadonlySnapshot|null>("cats.readOnlySnapshot",{accountId:account.accountId,refresh});
    return value?validateCatsSnapshot(value,account.accountId):null;
  }
  if((await read<LocalAccount>("session","current"))?.accountId!==account.accountId)throw new Error("Cats account changed");
  const key="cats-readonly:"+account.accountId;
  if(!refresh)return read<CatsReadonlySnapshot>("states",key).then(value=>value?validateCatsSnapshot(value,account.accountId):null);
  if(isPreviewAccount(account))return null;
  const identity=await api<{authenticated:boolean;accountId:string}>("session","GET");
  if(!identity.authenticated||identity.accountId!==account.accountId)throw new Error("Cats account changed");
  const response=await diagnosticFetch("/eo-api/cats-readonly",{method:"GET",credentials:"same-origin",cache:"no-store",signal:AbortSignal.timeout(20000)});
  if(response.status===404)throw new Error("The Cats read-only API is unavailable (HTTP 404). Cached data is preserved.");
  if(!response.ok)throw new Error(await responseError(response,"Could not refresh Cats. Cached data is preserved."));
  const snapshot=validateCatsSnapshot(await response.json(),account.accountId);
  const finalIdentity=await api<{authenticated:boolean;accountId:string}>("session","GET");
  if(!finalIdentity.authenticated||finalIdentity.accountId!==account.accountId)throw new Error("Cats account changed during refresh");
  const db=await localDatabase();
  await new Promise<void>((resolve,reject)=>{
    const tx=db.transaction(["session","states"],"readwrite"),request=tx.objectStore("session").get("current");
    request.onsuccess=()=>{if(request.result?.accountId!==account.accountId){tx.abort();return;}tx.objectStore("states").put(snapshot,key);};
    tx.oncomplete=()=>resolve();tx.onabort=tx.onerror=()=>reject(new Error("Cats snapshot was not saved. Existing data is preserved."));
  });
  return snapshot;
}

async function subscriptionsSnapshot(account:LocalAccount,native:boolean,refresh:boolean):Promise<SubscriptionsReadonlySnapshot|null>{
  if(native){
    const info=await nativeCall<{methods?:string[]}>("host.getInfo");
    if(!info.methods?.includes("subscriptions.readOnlySnapshot"))throw new Error("Install the updated development Host to open Subscriptions. Existing data is preserved.");
    const value=await nativeCall<SubscriptionsReadonlySnapshot|null>("subscriptions.readOnlySnapshot",{accountId:account.accountId,refresh});
    return value?validateSubscriptionsSnapshot(value,account.accountId):null;
  }
  if((await read<LocalAccount>("session","current"))?.accountId!==account.accountId)throw new Error("Subscriptions account changed");
  const key="subscriptions-readonly:"+account.accountId;
  if(!refresh)return read<SubscriptionsReadonlySnapshot>("states",key).then(value=>value?validateSubscriptionsSnapshot(value,account.accountId):null);
  if(isPreviewAccount(account))return null;
  const identity=await api<{authenticated:boolean;accountId:string}>("session","GET");
  if(!identity.authenticated||identity.accountId!==account.accountId)throw new Error("Subscriptions account changed");
  const response=await diagnosticFetch("/eo-api/subscriptions-readonly",{method:"GET",credentials:"same-origin",cache:"no-store",signal:AbortSignal.timeout(20000)});
  if(response.status===404)throw new Error("The Subscriptions read-only API is unavailable (HTTP 404). Cached data is preserved.");
  if(!response.ok)throw new Error(await responseError(response,"Could not refresh Subscriptions. Cached data is preserved."));
  const snapshot=validateSubscriptionsSnapshot(await response.json(),account.accountId);
  const finalIdentity=await api<{authenticated:boolean;accountId:string}>("session","GET");
  if(!finalIdentity.authenticated||finalIdentity.accountId!==account.accountId)throw new Error("Subscriptions account changed during refresh");
  const db=await localDatabase();
  await new Promise<void>((resolve,reject)=>{
    const tx=db.transaction(["session","states"],"readwrite"),request=tx.objectStore("session").get("current");
    request.onsuccess=()=>{if(request.result?.accountId!==account.accountId){tx.abort();return;}tx.objectStore("states").put(snapshot,key);};
    tx.oncomplete=()=>resolve();tx.onabort=tx.onerror=()=>reject(new Error("Subscriptions snapshot was not saved. Existing data is preserved."));
  });
  return snapshot;
}

async function healthSnapshot(account:LocalAccount,native:boolean,refresh:boolean):Promise<HealthReadonlySnapshot|null>{
  if(native){
    const info=await nativeCall<{methods?:string[]}>("host.getInfo");
    if(!info.methods?.includes("health.readOnlySnapshot"))throw new Error("Install the updated development Host to open Health. Existing data is preserved.");
    const value=await nativeCall<HealthReadonlySnapshot|null>("health.readOnlySnapshot",{accountId:account.accountId,refresh});
    return value?validateHealthSnapshot(value,account.accountId):null;
  }
  if((await read<LocalAccount>("session","current"))?.accountId!==account.accountId)throw new Error("Health account changed");
  const key="health-readonly:"+account.accountId;
  if(!refresh)return read<HealthReadonlySnapshot>("states",key).then(value=>value?validateHealthSnapshot(value,account.accountId):null);
  if(isPreviewAccount(account))return null;
  const identity=await api<{authenticated:boolean;accountId:string}>("session","GET");
  if(!identity.authenticated||identity.accountId!==account.accountId)throw new Error("Health account changed");
  const response=await diagnosticFetch("/eo-api/health-readonly",{method:"GET",credentials:"same-origin",cache:"no-store",signal:AbortSignal.timeout(20000)});
  if(response.status===404)throw new Error("The Health read-only API is unavailable (HTTP 404). Cached data is preserved.");
  if(!response.ok)throw new Error(await responseError(response,"Could not refresh Health. Cached data is preserved."));
  const snapshot=validateHealthSnapshot(await response.json(),account.accountId);
  const finalIdentity=await api<{authenticated:boolean;accountId:string}>("session","GET");
  if(!finalIdentity.authenticated||finalIdentity.accountId!==account.accountId)throw new Error("Health account changed during refresh");
  const db=await localDatabase();
  await new Promise<void>((resolve,reject)=>{
    const tx=db.transaction(["session","states"],"readwrite"),request=tx.objectStore("session").get("current");
    request.onsuccess=()=>{if(request.result?.accountId!==account.accountId){tx.abort();return;}tx.objectStore("states").put(snapshot,key);};
    tx.oncomplete=()=>resolve();tx.onabort=tx.onerror=()=>reject(new Error("Health snapshot was not saved. Existing data is preserved."));
  });
  return snapshot;
}

async function relationsSnapshot(account:LocalAccount,native:boolean,refresh:boolean):Promise<RelationsReadonlySnapshot|null>{
  if(native){
    const info=await nativeCall<{methods?:string[]}>("host.getInfo");
    if(!info.methods?.includes("relations.readOnlySnapshot"))throw new Error("Install the updated development Host to open Relations. Existing data is preserved.");
    const value=await nativeCall<RelationsReadonlySnapshot|null>("relations.readOnlySnapshot",{accountId:account.accountId,refresh});
    return value?validateRelationsSnapshot(value,account.accountId):null;
  }
  if((await read<LocalAccount>("session","current"))?.accountId!==account.accountId)throw new Error("Relations account changed");
  const key="relations-readonly:"+account.accountId;
  if(!refresh)return read<RelationsReadonlySnapshot>("states",key).then(value=>value?validateRelationsSnapshot(value,account.accountId):null);
  if(isPreviewAccount(account))return null;
  const identity=await api<{authenticated:boolean;accountId:string}>("session","GET");
  if(!identity.authenticated||identity.accountId!==account.accountId)throw new Error("Relations account changed");
  const response=await diagnosticFetch("/eo-api/relations-readonly",{method:"GET",headers:{"X-EvaOrbit-Relations-Format":"gift-progress-v1"},credentials:"same-origin",cache:"no-store",signal:AbortSignal.timeout(20000)});
  if(response.status===404)throw new Error("The Relations read-only API is unavailable (HTTP 404). Cached data is preserved.");
  if(!response.ok)throw new Error(await responseError(response,"Could not refresh Relations. Cached data is preserved."));
  const snapshot=validateRelationsSnapshot(await response.json(),account.accountId);
  const finalIdentity=await api<{authenticated:boolean;accountId:string}>("session","GET");
  if(!finalIdentity.authenticated||finalIdentity.accountId!==account.accountId)throw new Error("Relations account changed during refresh");
  const db=await localDatabase();
  await new Promise<void>((resolve,reject)=>{
    const tx=db.transaction(["session","states"],"readwrite"),request=tx.objectStore("session").get("current");
    request.onsuccess=()=>{if(request.result?.accountId!==account.accountId){tx.abort();return;}tx.objectStore("states").put(snapshot,key);};
    tx.oncomplete=()=>resolve();tx.onabort=tx.onerror=()=>reject(new Error("Relations snapshot was not saved. Existing data is preserved."));
  });
  return snapshot;
}

async function chronicleSnapshot(account:LocalAccount,native:boolean,refresh:boolean):Promise<ChronicleReadonlySnapshot|null>{
  if(native){
    const info=await nativeCall<{methods?:string[]}>("host.getInfo");
    if(!info.methods?.includes("chronicle.readOnlySnapshot"))throw new Error("Install the updated development Host to open Chronicle. Existing data is preserved.");
    const value=await nativeCall<ChronicleReadonlySnapshot|null>("chronicle.readOnlySnapshot",{accountId:account.accountId,refresh});
    return value?validateChronicleSnapshot(value,account.accountId):null;
  }
  if((await read<LocalAccount>("session","current"))?.accountId!==account.accountId)throw new Error("Chronicle account changed");
  const key="chronicle-readonly:"+account.accountId;
  if(!refresh)return read<ChronicleReadonlySnapshot>("states",key).then(value=>value?validateChronicleSnapshot(value,account.accountId):null);
  if(isPreviewAccount(account))return null;
  const identity=await api<{authenticated:boolean;accountId:string}>("session","GET");
  if(!identity.authenticated||identity.accountId!==account.accountId)throw new Error("Chronicle account changed");
  const response=await diagnosticFetch("/eo-api/chronicle",{method:"GET",credentials:"same-origin",cache:"no-store",signal:AbortSignal.timeout(20000)});
  if(response.status===404)throw new Error("The Chronicle read-only API is unavailable (HTTP 404). Cached data is preserved.");
  if(!response.ok)throw new Error(await responseError(response,"Could not refresh Chronicle. Cached data is preserved."));
  const snapshot=buildChronicleSnapshot(account.accountId,await response.json());
  const finalIdentity=await api<{authenticated:boolean;accountId:string}>("session","GET");
  if(!finalIdentity.authenticated||finalIdentity.accountId!==account.accountId)throw new Error("Chronicle account changed during refresh");
  const db=await localDatabase();
  await new Promise<void>((resolve,reject)=>{
    const tx=db.transaction(["session","states"],"readwrite"),request=tx.objectStore("session").get("current");
    request.onsuccess=()=>{if(request.result?.accountId!==account.accountId){tx.abort();return;}tx.objectStore("states").put(snapshot,key);};
    tx.oncomplete=()=>resolve();tx.onabort=tx.onerror=()=>reject(new Error("Chronicle snapshot was not saved. Existing data is preserved."));
  });
  return snapshot;
}
async function memoSnapshot(account:LocalAccount,native:boolean,refresh:boolean):Promise<MemoReadonlySnapshot|null>{
  if(native){
    const info=await nativeCall<{methods?:string[]}>("host.getInfo");
    if(!info.methods?.includes("memo.readOnlySnapshot"))throw new Error("Install the updated development Host to open Memo. Existing data is preserved.");
    const value=await nativeCall<MemoReadonlySnapshot|null>("memo.readOnlySnapshot",{accountId:account.accountId,refresh});
    return value?validateMemoSnapshot(value,account.accountId):null;
  }
  if((await read<LocalAccount>("session","current"))?.accountId!==account.accountId)throw new Error("Memo account changed");
  const key="memo-readonly:"+account.accountId;
  if(!refresh)return read<MemoReadonlySnapshot>("states",key).then(value=>value?validateMemoSnapshot(value,account.accountId):null);
  if(isPreviewAccount(account))return null;
  const identity=await api<{authenticated:boolean;accountId:string}>("session","GET");
  if(!identity.authenticated||identity.accountId!==account.accountId)throw new Error("Memo account changed");
  const response=await diagnosticFetch("/eo-api/memos",{method:"GET",credentials:"same-origin",cache:"no-store",signal:AbortSignal.timeout(20000)});
  if(response.status===404)throw new Error("The Memo read-only API is unavailable (HTTP 404). Cached data is preserved.");
  if(!response.ok)throw new Error(await responseError(response,"Could not refresh Memo. Cached data is preserved."));
  const snapshot=buildMemoSnapshot(account.accountId,await response.json());
  const finalIdentity=await api<{authenticated:boolean;accountId:string}>("session","GET");
  if(!finalIdentity.authenticated||finalIdentity.accountId!==account.accountId)throw new Error("Memo account changed during refresh");
  const db=await localDatabase();
  await new Promise<void>((resolve,reject)=>{
    const tx=db.transaction(["session","states"],"readwrite"),request=tx.objectStore("session").get("current");
    request.onsuccess=()=>{if(request.result?.accountId!==account.accountId){tx.abort();return;}tx.objectStore("states").put(snapshot,key);};
    tx.oncomplete=()=>resolve();tx.onabort=tx.onerror=()=>reject(new Error("Memo snapshot was not saved. Existing data is preserved."));
  });
  return snapshot;
}
async function inboxSnapshot(account:LocalAccount,native:boolean,refresh:boolean):Promise<InboxReadonlySnapshot|null>{
  if(native){
    const info=await nativeCall<{methods?:string[]}>("host.getInfo");
    if(!info.methods?.includes("inbox.readOnlySnapshot"))throw new Error("Install the updated development Host to open Inbox. Existing data is preserved.");
    const value=await nativeCall<InboxReadonlySnapshot|null>("inbox.readOnlySnapshot",{accountId:account.accountId,refresh});
    return value?validateInboxSnapshot(value,account.accountId):null;
  }
  if((await read<LocalAccount>("session","current"))?.accountId!==account.accountId)throw new Error("Inbox account changed");
  const key="inbox-readonly:"+account.accountId;
  if(!refresh)return read<InboxReadonlySnapshot>("states",key).then(value=>value?validateInboxSnapshot(value,account.accountId):null);
  if(isPreviewAccount(account))return null;
  const identity=await api<{authenticated:boolean;accountId:string}>("session","GET");
  if(!identity.authenticated||identity.accountId!==account.accountId)throw new Error("Inbox account changed");
  const response=await diagnosticFetch("/eo-api/inbox",{method:"GET",credentials:"same-origin",cache:"no-store",signal:AbortSignal.timeout(20000)});
  if(response.status===404)throw new Error("The Inbox read-only API is unavailable (HTTP 404). Cached data is preserved.");
  if(!response.ok)throw new Error(await responseError(response,"Could not refresh Inbox. Cached data is preserved."));
  const snapshot=buildInboxSnapshot(account.accountId,await response.json());
  const finalIdentity=await api<{authenticated:boolean;accountId:string}>("session","GET");
  if(!finalIdentity.authenticated||finalIdentity.accountId!==account.accountId)throw new Error("Inbox account changed during refresh");
  const db=await localDatabase();
  await new Promise<void>((resolve,reject)=>{
    const tx=db.transaction(["session","states"],"readwrite"),request=tx.objectStore("session").get("current");
    request.onsuccess=()=>{if(request.result?.accountId!==account.accountId){tx.abort();return;}tx.objectStore("states").put(snapshot,key);};
    tx.oncomplete=()=>resolve();tx.onabort=tx.onerror=()=>reject(new Error("Inbox snapshot was not saved. Existing data is preserved."));
  });
  return snapshot;
}

async function foodResource(account:LocalAccount,native:boolean,kind:FoodResourceKind,key:string,refresh=false):Promise<FoodReadonlyResource|null>{
  foodResourceKey(kind,key);
  if(native){
    const info=await nativeCall<{methods?:string[]}>("host.getInfo");
    if(!info.methods?.includes("food.readOnlyResource"))throw new Error("Install the updated development Host to open Places and Library offline. Existing data is preserved.");
    const value=await nativeCall<FoodReadonlyResource|null>("food.readOnlyResource",{accountId:account.accountId,kind,key,refresh});
    return value?validateFoodResource(value,account.accountId,kind,key):null;
  }
  if((await read<LocalAccount>("session","current"))?.accountId!==account.accountId)throw new Error("Food account changed");
  const prefix=`food-resource:${account.accountId}:`,cacheKey=prefix+kind+":"+key;
  if(!refresh){const value=await read<FoodReadonlyResource>("states",cacheKey);return value?validateFoodResource(value,account.accountId,kind,key):null;}
  if(isPreviewAccount(account))return null;
  const identity=await api<{authenticated:boolean;accountId:string}>("session","GET");
  if(!identity.authenticated||identity.accountId!==account.accountId)throw new Error("Food account changed");
  const response=await diagnosticFetch(`/eo-api/food-readonly/${kind}/${key}`,{method:"GET",credentials:"same-origin",cache:"no-store",signal:AbortSignal.timeout(20000)});
  if(response.status===404)throw new Error("The Places and Library read-only API is unavailable (HTTP 404). Cached data is preserved.");
  if(!response.ok)throw new Error(await responseError(response,"Could not download Food resources. Cached data is preserved."));
  const value=validateFoodResource(await response.json(),account.accountId,kind,key);
  const finalIdentity=await api<{authenticated:boolean;accountId:string}>("session","GET");
  if(!finalIdentity.authenticated||finalIdentity.accountId!==account.accountId)throw new Error("Food account changed during refresh");
  const db=await localDatabase();
  await new Promise<void>((resolve,reject)=>{
    const tx=db.transaction(["session","states"],"readwrite"),store=tx.objectStore("states"),identity=tx.objectStore("session").get("current");
    identity.onsuccess=()=>{
      if(identity.result?.accountId!==account.accountId){tx.abort();return;}
      store.put(value,cacheKey);
      const entries:Array<{key:IDBValidKey;time:string}>=[],cursor=store.openCursor(IDBKeyRange.bound(prefix,prefix+"\uffff"));
      cursor.onsuccess=()=>{const row=cursor.result;if(row){if(row.key!==prefix+"catalog:current")entries.push({key:row.key,time:row.value.capturedAt});row.continue();}else entries.sort((a,b)=>b.time.localeCompare(a.time)).slice(63).forEach(row=>store.delete(row.key));};
    };
    tx.oncomplete=()=>resolve();tx.onabort=tx.onerror=()=>reject(new Error("Food resource was not saved. Existing data is preserved."));
  });
  return value;
}
export function browserTrackerStorage(accountId: string): TrackerStorage {
  return {
    read: () => read<TrackerLocalState>("states", accountId),
    async commit(expectedRevision, next) {
      const db = await localDatabase();
      return new Promise<boolean>((resolve, reject) => {
        const tx = db.transaction("states", "readwrite");
        const store = tx.objectStore("states");
        const request = store.get(accountId);
        let applied = false;
        request.onsuccess = () => {
          if ((request.result?.revision ?? 0) === expectedRevision && next.accountId === accountId) { store.put(next, accountId); applied = true; }
        };
        tx.oncomplete = () => resolve(applied); tx.onabort = tx.onerror = () => reject(new Error("本地保存失败，请检查设备存储空间"));
      });
    },
  };
}

async function api<T>(path: "session" | "sync", method: string, body?: unknown): Promise<T> {
  // Session auth uses the existing API; Tracker GETs have a separate allowlist.
  // No cloud credentials or service-role key are bundled into the React app.
  const response = await diagnosticFetch(`/eo-api/${path}`, { method, cache:"no-store", redirect:"error", credentials: "same-origin", headers: { "Content-Type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw new Error(await responseError(response, "同步失败，本地记录已保留"));
  return response.status === 204 ? undefined as T : response.json();
}

export function trackerPlatform({editableTrackers=false,editingPaused=false}:{editableTrackers?:boolean;editingPaused?:boolean}={}): TrackerPlatform {
  const native = Boolean(window.EvaOrbitNative);
  let editable=editableTrackers&&!native;
  function snapshotReader<T>(resource:string, load:(account:LocalAccount,native:boolean,refresh:boolean)=>Promise<T>) {
    return (account:LocalAccount,refresh=false)=>{
      const result=load(account,native,refresh);
      return refresh?observeCopyDownload(account.accountId,resource,result):result;
    };
  }
  const shared: Pick<TrackerPlatform, "businessRequest" | "settingsConfiguration" | "aiConfiguration" | "foodSnapshot" | "catsSnapshot" | "inboxSnapshot" | "memoSnapshot" | "chronicleSnapshot" | "relationsSnapshot" | "mediaSnapshot" | "workspaceSnapshot" | "healthSnapshot" | "subscriptionsSnapshot" | "homeResource" | "foodResource"> = {
    businessRequest:(account,path,init)=>{
      const result=businessRequest(account,path,native,init);
      return path==="/api/important-dates" && (init?.method??"GET").toUpperCase()==="GET" && !init?.cacheOnly && navigator.onLine
        ? observeCopyDownload(account.accountId,"important-dates",result) : result;
    },
    settingsConfiguration:(account,path,init)=>aiConfiguration(account,path,native,init,true),
    aiConfiguration:(account,path,init)=>aiConfiguration(account,path,native,init),
    foodSnapshot:snapshotReader("food",foodSnapshot),
    catsSnapshot:snapshotReader("cats",catsSnapshot),
    inboxSnapshot:snapshotReader("inbox",inboxSnapshot),
    memoSnapshot:snapshotReader("memos",memoSnapshot),
    chronicleSnapshot:snapshotReader("chronicle",chronicleSnapshot),
    relationsSnapshot:snapshotReader("relations",relationsSnapshot),
    mediaSnapshot:snapshotReader("media",mediaSnapshot),
    workspaceSnapshot:(account,kind,refresh=false)=>{const result=workspaceSnapshot(account,kind,native,refresh);return refresh?observeCopyDownload(account.accountId,kind,result):result;},
    healthSnapshot:snapshotReader("health",healthSnapshot),
    subscriptionsSnapshot:snapshotReader("subscriptions",subscriptionsSnapshot),
    homeResource:(account,kind,key,refresh)=>{
      const result=homeResource(account,native,kind,key,refresh);
      return refresh&&kind==="day"?observeCopyDownload(account.accountId,`home/day/${key}`,result):result;
    },
    foodResource:(account,kind,key,refresh)=>foodResource(account,native,kind,key,refresh),
  };
  if (native) return {
    native,
    ...shared,
    async account(){const info=await nativeCall<{methods?:string[]}>("host.getInfo");editable=editableTrackers&&["trackers.readReplica","trackers.commitReplica","trackers.syncReplica"].every(method=>info.methods?.includes(method));return nativeCall<LocalAccount|null>("trackers.getSession");},
    signIn: (email, password) => nativeCall<LocalAccount>("trackers.signIn", { email, password }),
    signOut: () => nativeCall<void>("trackers.signOut"),
    storage: account => editable?replicaStorage(account,true):({
      async read() { await requireReadonlyHost(); const snapshot = await nativeCall<TrackerReadonlySnapshot | null>("trackers.readOnlySnapshot", { accountId: account.accountId, refresh: false }); return snapshot ? readonlyTrackerState(snapshot, account.accountId) : null; },
      commit: async () => denyWrite(),
    }),
    sync: request => editable&&!editingPaused?syncReplica(request,native):Promise.reject(new Error("当前为只读验收，Tracker 写入和旧队列上传已停用")),
    readOnly: () => editingPaused||!editable,
    async refreshReadonly(account) { await requireReadonlyHost(); const snapshot = await nativeCall<TrackerReadonlySnapshot>("trackers.readOnlySnapshot", { accountId: account.accountId, refresh: true }); readonlyTrackerState(snapshot, account.accountId); },
    async inspection(account) { await requireReadonlyHost(); return nativeCall("trackers.acceptanceStatus", { accountId: account.accountId }); },
  };
  return {
    native,
    ...shared,
    account: () => read<LocalAccount>("session", "current"),
    async signIn(email, password) {
      const result = await api<LocalAccount & { authenticated: boolean }>("session", "POST", { email, password });
      if (!result.authenticated || !result.accountId || !result.email) throw new Error("登录响应无效");
      const account = { accountId: result.accountId, email: result.email };
      await saveAccount(account); return account;
    },
    async signOut() { await saveAccount(null); await api("session", "DELETE").catch(() => undefined); },
    storage: account => isPreviewAccount(account) ? browserTrackerStorage(account.accountId) : editable?replicaStorage(account,false):({
      async read() { const snapshot = await read<TrackerReadonlySnapshot>("states", "readonly:" + account.accountId); return snapshot ? readonlyTrackerState(snapshot, account.accountId) : null; },
      commit: async () => denyWrite(),
    }),
    sync: request => editable&&!editingPaused?syncReplica(request,native):Promise.reject(new Error("当前为只读验收，Tracker 写入和旧队列上传已停用")),
    readOnly: account => editingPaused||!isPreviewAccount(account)&&!editable,
    async refreshReadonly(account) {
      if (isPreviewAccount(account)) return;
      const snapshot = await fetchReadonlyTrackers(account.accountId, async path => {
        if (path === "session") return api("session", "GET");
        if (!/^trackers(?:\/[1-9][0-9]*)?$/.test(path)) throw new Error("只读请求路径不正确");
        const response = await diagnosticFetch("/eo-api/" + path, { method: "GET", credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(20000) });
        if (!response.ok) throw new Error(await responseError(response, "暂时无法读取云端记录，上次只读快照已保留"));
        return response.json();
      }, { previous: await read<TrackerReadonlySnapshot>("states", "readonly:" + account.accountId), load: async id => {
        const response = await diagnosticFetch(`/eo-api/trackers/${id}/icon`, { method: "GET", credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(20000) });
        if (response.status === 404 || response.status === 410) return null;
        if (!response.ok) throw new Error("Could not load Tracker icon");
        const blob = await response.blob();
        if (blob.size > 4 * 1024 * 1024 || !["image/png", "image/jpeg", "image/webp"].includes(blob.type)) throw new Error("Invalid Tracker icon");
        return new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = () => reject(new Error("Could not read Tracker icon")); reader.readAsDataURL(blob); });
      } });
      await saveReadonly(snapshot);
    },
    async inspection(account) { const original = await read<TrackerLocalState>("states", account.accountId); return { pending: original?.outbox.length ?? 0, frozen: original?.outbox.filter(item => item.wire).length ?? 0 }; },
  };
}

export async function startBrowserPreview(): Promise<LocalAccount> {
  const account = { accountId: "00000000-0000-4000-8000-000000000001", email: "本机预览（不上传）" };
  await saveAccount(account); return account;
}
export const isPreviewAccount = (account: LocalAccount) => account.accountId === "00000000-0000-4000-8000-000000000001";

async function mediaSnapshot(account:LocalAccount,native:boolean,refresh:boolean):Promise<MediaReadonlySnapshot|null>{
  if(native){
    const info=await nativeCall<{methods?:string[]}>("host.getInfo");
    if(!info.methods?.includes("media.readOnlySnapshot"))throw new Error("Install the updated development Host to open Media. Existing data is preserved.");
    const value=await nativeCall<MediaReadonlySnapshot|null>("media.readOnlySnapshot",{accountId:account.accountId,refresh});
    return value?validateMediaSnapshot(value,account.accountId):null;
  }
  if((await read<LocalAccount>("session","current"))?.accountId!==account.accountId)throw new Error("Media account changed");
  const key="media-readonly:"+account.accountId;
  if(!refresh)return read<MediaReadonlySnapshot>("states",key).then(value=>value?validateMediaSnapshot(value,account.accountId):null);
  if(isPreviewAccount(account))return null;
  const identity=await api<{authenticated:boolean;accountId:string}>("session","GET");
  if(!identity.authenticated||identity.accountId!==account.accountId)throw new Error("Media account changed");
  const response=await diagnosticFetch("/eo-api/media-readonly",{method:"GET",credentials:"same-origin",cache:"no-store",signal:AbortSignal.timeout(20000)});
  if(response.status===404)throw new Error("The Media read-only API is unavailable (HTTP 404). Cached data is preserved.");
  if(!response.ok)throw new Error(await responseError(response,"Could not refresh Media. Cached data is preserved."));
  const snapshot=validateMediaSnapshot(await response.json(),account.accountId);
  const finalIdentity=await api<{authenticated:boolean;accountId:string}>("session","GET");
  if(!finalIdentity.authenticated||finalIdentity.accountId!==account.accountId)throw new Error("Media account changed during refresh");
  const db=await localDatabase();
  await new Promise<void>((resolve,reject)=>{
    const tx=db.transaction(["session","states"],"readwrite"),request=tx.objectStore("session").get("current");
    request.onsuccess=()=>{if(request.result?.accountId!==account.accountId){tx.abort();return;}tx.objectStore("states").put(snapshot,key);};
    tx.oncomplete=()=>resolve();tx.onabort=tx.onerror=()=>reject(new Error("Media snapshot was not saved. Existing data is preserved."));
  });
  return snapshot;
}

async function workspaceSnapshot(account:LocalAccount,kind:WorkspaceKind,native:boolean,refresh:boolean):Promise<WorkspaceReadonlySnapshot|null>{
  if(!workspaceKinds.includes(kind))throw new Error("Unknown read-only workspace");
  if(native){
    const info=await nativeCall<{methods?:string[]}>("host.getInfo");
    if(!info.methods?.includes("workspaces.readOnlySnapshot"))throw new Error("Install the updated development Host to open Workspace. Existing data is preserved.");
    const value=await nativeCall<WorkspaceReadonlySnapshot|null>("workspaces.readOnlySnapshot",{accountId:account.accountId,kind,refresh});
    return value?validateWorkspaceSnapshot(value,account.accountId,kind):null;
  }
  if((await read<LocalAccount>("session","current"))?.accountId!==account.accountId)throw new Error("Workspace account changed");
  const key=kind+"-readonly:"+account.accountId;
  if(!refresh)return read<WorkspaceReadonlySnapshot>("states",key).then(value=>value?validateWorkspaceSnapshot(value,account.accountId,kind):null);
  if(isPreviewAccount(account))return null;
  const identity=await api<{authenticated:boolean;accountId:string}>("session","GET");
  if(!identity.authenticated||identity.accountId!==account.accountId)throw new Error("Workspace account changed");
  const response=await diagnosticFetch(`/eo-api/workspace-readonly/${kind}`,{method:"GET",credentials:"same-origin",cache:"no-store",signal:AbortSignal.timeout(20000)});
  if(response.status===404)throw new Error("The Workspace read-only API is unavailable (HTTP 404). Cached data is preserved.");
  if(!response.ok)throw new Error(await responseError(response,"Could not refresh Workspace. Cached data is preserved."));
  const snapshot=validateWorkspaceSnapshot(await response.json(),account.accountId,kind);
  const finalIdentity=await api<{authenticated:boolean;accountId:string}>("session","GET");
  if(!finalIdentity.authenticated||finalIdentity.accountId!==account.accountId)throw new Error("Workspace account changed during refresh");
  const db=await localDatabase();
  await new Promise<void>((resolve,reject)=>{
    const tx=db.transaction(["session","states"],"readwrite"),request=tx.objectStore("session").get("current");
    request.onsuccess=()=>{if(request.result?.accountId!==account.accountId){tx.abort();return;}tx.objectStore("states").put(snapshot,key);};
    tx.oncomplete=()=>resolve();tx.onabort=tx.onerror=()=>reject(new Error("Workspace snapshot was not saved. Existing data is preserved."));
  });
  return snapshot;
}

// Interactive business writes only. No durable drafts, replay, or automatic retry.
const journalCacheRevisions=new Map<string,number>();
async function businessRequest(account:LocalAccount,path:string,native:boolean,init:RequestInit & { cacheOnly?: boolean }={}):Promise<Response>{
  const method=(init.method??"GET").toUpperCase();
  if(!allowsBusinessRequest(path,method))throw new Error("This request is not available in the local app.");
  init.signal?.throwIfAborted();
  const offline=Boolean(init.cacheOnly)||!navigator.onLine;
  if(offline&&method!=="GET")throw new Error("Connect to the internet to save. Nothing was uploaded or queued.");
  let bodyBase64:string|undefined,contentType="application/json";
  if(init.body!=null){
    if(!["POST","PATCH","PUT"].includes(method))throw new Error("Unexpected request body");
    if(typeof init.body!=="string"&&!(init.body instanceof FormData))throw new Error("Unsupported request body");
    const encoded=new Response(init.body),bytes=new Uint8Array(await encoded.arrayBuffer());
    if(bytes.length>8*1024*1024)throw new Error("Upload is too large (8 MiB maximum).");
    contentType=encoded.headers.get("Content-Type")??"application/json";
    if(typeof init.body==="string"){JSON.parse(init.body);contentType="application/json";}
    let binary="";for(let offset=0;offset<bytes.length;offset+=8192)binary+=String.fromCharCode(...bytes.subarray(offset,offset+8192));
    bodyBase64=btoa(binary);
  }
  if(native){
    const info=await nativeCall<{methods?:string[]}>("host.getInfo");
    if(!info.methods?.includes("business.request"))throw new Error("Install the updated development Host to save online.");
    const result=await nativeCall<{status:number;body:unknown}>("business.request",{accountId:account.accountId,path,method,contentType,...(bodyBase64===undefined?{}:{bodyBase64}),offline}).catch(reason=>{if(reason instanceof NativeBridgeError&&reason.code==="session_expired")notifySessionExpired(account.accountId);throw reason;});
    if(result?.status===401)notifySessionExpired(account.accountId);
    init.signal?.throwIfAborted();
    if(!result)throw new Error("This content has not been downloaded. Connect to load it.");
    return new Response(result.status===204?null:JSON.stringify(result.body),{status:result.status,headers:{"Content-Type":"application/json","Cache-Control":"no-store","X-EvaOrbit-Operation":requestOperation(path,method)}});
  }
  const current=async()=>{if(isPreviewAccount(account)||(await read<LocalAccount>("session","current"))?.accountId!==account.accountId)throw new Error("Account changed. Reopen the form.");};
  await current();
  const cacheKey=`business:${account.accountId}:${path}`;
  const isJournal=path.split("?")[0]==="/api/journal",journalRevision=journalCacheRevisions.get(account.accountId)??0;
  const journalReadCurrent=()=>!isJournal||(journalCacheRevisions.get(account.accountId)??0)===journalRevision;
  if(offline){
    const cached=await read<{status:number;body:unknown}>("states",cacheKey);await current();
    if(!journalReadCurrent())throw new DOMException("Journal changed while loading","AbortError");
    if(!cached)throw new Error("This content has not been downloaded. Connect to load it.");
    return Response.json(cached.body,{status:cached.status});
  }
  const identity=await api<{authenticated:boolean;accountId:string;onlineBusinessProtocol?:number;onlineBusinessTestAccount?:boolean;onlineBusinessAccountAllowed?:boolean}>("session","GET");
  await current();
  if(!identity.authenticated){notifySessionExpired(account.accountId);throw new Error("Session expired. Reconnect to save; local data is preserved.");}
  if(identity.accountId!==account.accountId)throw new Error("Account changed. Reopen the form.");
  if(identity.onlineBusinessProtocol!==1)throw new Error("The account-safe online API must be published before saving. Downloaded data is preserved.");
  if(identity.onlineBusinessTestAccount!==true&&identity.onlineBusinessAccountAllowed!==true)throw new Error("Online saving is not enabled for this account. Downloaded data and Tracker sync are preserved.");
  const response=await diagnosticFetch(`/eo-api/business/${path.slice(5)}`,{method,body:init.body,headers:{...(typeof init.body==="string"?{"Content-Type":"application/json"}:{}),"X-EvaOrbit-Account":account.accountId},credentials:"same-origin",cache:"no-store",redirect:"error",signal:init.signal??AbortSignal.timeout(20000)});
  await current();
  if(response.status===401)notifySessionExpired(account.accountId);
  if(method==="GET"&&response.ok){
    const value=await response.clone().json();await current();
    if(!journalReadCurrent())throw new DOMException("Journal changed while loading","AbortError");
    if(new TextEncoder().encode(JSON.stringify(value)).length>8*1024*1024)throw new Error("Downloaded response exceeds the offline cache limit; previous data is preserved.");
    const db=await localDatabase();
    await new Promise<void>((resolve,reject)=>{const tx=db.transaction(["states","session"],"readwrite"),store=tx.objectStore("states"),session=tx.objectStore("session").get("current");session.onsuccess=()=>{if(session.result?.accountId!==account.accountId||!journalReadCurrent()){tx.abort();return;}store.put({status:response.status,body:value,savedAt:Date.now()},cacheKey);const entries:Array<{key:IDBValidKey;time:number}>=[],cursor=store.openCursor();cursor.onsuccess=()=>{const row=cursor.result;if(row){if(String(row.key).startsWith(`business:${account.accountId}:`))entries.push({key:row.key,time:row.value.savedAt??0});row.continue();}else entries.sort((a,b)=>b.time-a.time).slice(128).forEach(row=>store.delete(row.key));};};tx.oncomplete=()=>resolve();tx.onabort=tx.onerror=()=>reject(new Error("Could not save downloaded data. Cloud data is preserved."));});
  }
  const documentDenied=isJournal&&method==="GET"&&[401,403,404].includes(response.status);
  if(documentDenied||method!=="GET"&&response.ok&&!auxiliaryBusinessRequest(path,method)){
    if(isJournal)journalCacheRevisions.set(account.accountId,(journalCacheRevisions.get(account.accountId)??0)+1);
    const db=await localDatabase(),domain=path.split("/")[2].split("?")[0];
    const affected=domain==="food"||domain==="drinks"?["food","drinks","food-drink"]:domain==="projects"||domain==="project-items"?["projects","project-items"]:[domain];
    await new Promise<void>((resolve,reject)=>{const tx=db.transaction("states","readwrite"),cursor=tx.objectStore("states").openCursor();cursor.onsuccess=()=>{const row=cursor.result;if(row){if(affected.some(name=>new RegExp(`^business:${account.accountId}:/api/${name}(?:/|\\?|$)`).test(String(row.key))))row.delete();row.continue();}};tx.oncomplete=()=>resolve();tx.onabort=tx.onerror=()=>reject(tx.error);}).catch(()=>{/* A cache failure must not turn an acknowledged write into a failed save. */});
  }
  return response;
}

// Online only. No cache, durable draft, outbox, retry, or background request.
async function aiConfiguration(account:LocalAccount,path:string,native:boolean,init:RequestInit={},settings=false):Promise<Response>{
  const method=(init.method??"GET").toUpperCase();
  if(!(settings?allowsSettingsConfiguration(path,method):allowsAiConfiguration(path,method)))throw new Error(settings?"Unsupported settings configuration request":"Unsupported AI configuration request");
  if(!navigator.onLine)throw new Error(settings?"Settings require an internet connection. Nothing was queued.":"AI settings require an internet connection. Nothing was queued.");
  const body=init.body;
  if(body!==undefined&&(typeof body!=="string"||new TextEncoder().encode(body).length>32768))throw new Error("Invalid AI configuration body");
  if((method==="GET"||method==="DELETE")&&body!==undefined)throw new Error("Unexpected AI configuration body");
  if(native){
    const info=await nativeCall<{methods?:string[]}>("host.getInfo");
    if(!info.methods?.includes(settings?"settings.configuration":"settings.aiConfiguration"))throw new Error(settings?"Install the new development Host to manage settings.":"Install the new development Host to manage AI settings.");
    const result=await nativeCall<{status:number;body:unknown}>(settings?"settings.configuration":"settings.aiConfiguration",{accountId:account.accountId,path,method,...(body===undefined?{}:{body:JSON.parse(body as string)})});
    return new Response(result.status===204?null:JSON.stringify(result.body),{status:result.status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
  }
  if(isPreviewAccount(account)||(await read<LocalAccount>("session","current"))?.accountId!==account.accountId)throw new Error(settings?"Connect a real account to manage settings":"Connect a real account to manage AI settings");
  const identity=await api<{authenticated:boolean;accountId:string;aiConfigurationProtocol?:number;settingsConfigurationProtocol?:number}>("session","GET");
  if(!identity.authenticated||identity.accountId!==account.accountId||(await read<LocalAccount>("session","current"))?.accountId!==account.accountId)throw new Error(settings?"Settings account changed":"AI configuration account changed");
  if((settings?identity.settingsConfigurationProtocol:identity.aiConfigurationProtocol)!==1)throw new Error(settings?"The account-safe settings API must be deployed before saving configuration.":"The account-safe AI settings API must be deployed before saving configuration.");
  const response=await diagnosticFetch(settings?`/eo-api/settings-config/${path.slice("/api/".length)}`:`/eo-api/ai-config/${path.slice("/api/ai/".length)}`,{method,body,credentials:"same-origin",cache:"no-store",headers:{"Content-Type":"application/json","X-EvaOrbit-Account":account.accountId},signal:AbortSignal.timeout(20000),redirect:"error"});
  if((await read<LocalAccount>("session","current"))?.accountId!==account.accountId)throw new Error("AI configuration account changed; check the cloud state before retrying");
  return response;
}

function replicaStorage(account:LocalAccount,native:boolean):TrackerStorage{
 const key="replica-v1:"+account.accountId;
 return {
  async read(){
   if(native){const saved=await nativeCall<TrackerLocalState|null>("trackers.readReplica",{accountId:account.accountId});const snapshot=await nativeCall<TrackerReadonlySnapshot|null>("trackers.readOnlySnapshot",{accountId:account.accountId,refresh:false});return trackerReplicaState(account.accountId,saved,snapshot);}
   if((await read<LocalAccount>("session","current"))?.accountId!==account.accountId)throw new Error("Tracker replica account changed");
   return trackerReplicaState(account.accountId,await read<TrackerLocalState>("states",key),await read<TrackerReadonlySnapshot>("states","readonly:"+account.accountId));
  },
  async commit(expectedRevision,next){
   if(native)return nativeCall<boolean>("trackers.commitReplica",{accountId:account.accountId,expectedRevision,state:next});
   const db=await localDatabase();return new Promise<boolean>((resolve,reject)=>{
    const tx=db.transaction(["session","states"],"readwrite"),session=tx.objectStore("session").get("current"),current=tx.objectStore("states").get(key);let saved=false;
    current.onsuccess=()=>{if(session.result?.accountId!==account.accountId||next.accountId!==account.accountId||next.revision!==expectedRevision+1){tx.abort();return;}if((current.result?.revision??0)!==expectedRevision)return;tx.objectStore("states").put(next,key);saved=true;};
    tx.oncomplete=()=>resolve(saved);tx.onabort=tx.onerror=()=>reject(new Error("Tracker replica account or storage changed; records preserved"));
   });
  }
 };
}
async function syncReplica(request:TrackerSyncRequest,native:boolean):Promise<TrackerSyncResponse>{
 if(!navigator.onLine)throw new Error("Offline. Tracker changes are saved locally and will sync when connected.");
 const account={accountId:request.accountId,email:""};
 const send=async(body:TrackerSyncRequest):Promise<TrackerSyncResponse>=>{
  if(native)return nativeCall<TrackerSyncResponse>("trackers.syncReplica",{request:body});
  if((await read<LocalAccount>("session","current"))?.accountId!==body.accountId)throw new Error("Tracker replica account changed");
  requireReplicaMutations(await read<TrackerLocalState>("states","replica-v1:"+body.accountId),body);
  const identity=await api<{authenticated:boolean;accountId:string}>("session","GET");
  if(!identity.authenticated||identity.accountId!==body.accountId||(await read<LocalAccount>("session","current"))?.accountId!==body.accountId)throw new Error("Tracker replica account changed");
  requireReplicaMutations(await read<TrackerLocalState>("states","replica-v1:"+body.accountId),body);
  const result=await api<TrackerSyncResponse>("sync","POST",body);
  if((await read<LocalAccount>("session","current"))?.accountId!==body.accountId)throw new Error("Tracker replica account changed; local queue preserved");
  return result;
 };
 const baseline=validateReplicaHandshake(account.accountId,await send({...request,mutations:[]}));
 return request.mutations.length?send(request):baseline;
}

export async function browserTrackerExport(account:LocalAccount){
 if((await read<LocalAccount>("session","current"))?.accountId!==account.accountId)throw new Error("Tracker export account changed");
 const legacy=await read<TrackerLocalState>("states",account.accountId),replica=await read<TrackerLocalState>("states","replica-v1:"+account.accountId);
 const snapshot=await read<TrackerReadonlySnapshot>("states","readonly:"+account.accountId);
 if((await read<LocalAccount>("session","current"))?.accountId!==account.accountId)throw new Error("Tracker export account changed");
 return trackerBackup(account.accountId,legacy,replica,snapshot);
}
