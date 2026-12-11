import {dateInEvaOrbit} from "../lib/time.ts";
import type {SyncModuleId,ModuleSyncStatus} from "../lib/sync-modules.ts";
import type {LocalAccount,TrackerPlatform} from "./platform";
import {graphOfflinePath,type GraphOfflineSnapshot} from "../lib/memory-graph-offline.ts";
import type {ImportantDate} from "../lib/important-dates.ts";
import {responseError} from "../lib/response-error.ts";
import type {FoodCatalogSnapshot} from "../lib/food-readonly-resource.ts";

async function businessJson<T>(platform:TrackerPlatform,account:LocalAccount,path:string,refresh:boolean):Promise<T|null>{
 try{
  const response=await platform.businessRequest(account,path,{cacheOnly:!refresh});
  if(!response.ok)throw new Error(await responseError(response,"Could not download this module."));
  return await response.json() as T;
 }catch(error){
  if(!refresh&&error instanceof Error&&error.message.includes("This content has not been downloaded."))return null;
  throw error;
 }
}

async function daysStatus(platform:TrackerPlatform,account:LocalAccount,refresh:boolean):Promise<ModuleSyncStatus>{
 const dates=await businessJson<ImportantDate[]>(platform,account,"/api/important-dates",refresh);
 if(!dates)return {hasLocalData:false};
 if(!Array.isArray(dates))throw new Error("Invalid Days download.");
 let complete=Boolean(await businessJson(platform,account,"/api/important-dates/categories",refresh));
 for(const item of dates){
  if(item.background?.kind!=="photo"||!item.backgroundImageVersion)continue;
  const photo=await businessJson<{image?:string}>(platform,account,`/api/important-dates/${item.id}/background?v=${item.backgroundImageVersion}`,refresh);
  if(!photo?.image)complete=false;
 }
 // Verify the shared bounded cache still contains the complete set after downloading.
 return refresh?daysStatus(platform,account,false):{hasLocalData:true,complete};
}

export async function readModuleSyncStatus(platform:TrackerPlatform,account:LocalAccount,id:SyncModuleId,refresh=false):Promise<ModuleSyncStatus>{
 if(id==="trackers")throw new Error("Tracker uses its versioned replica");
 if(id==="days")return daysStatus(platform,account,refresh);
 if(id==="graph"){
  const graph=await businessJson<GraphOfflineSnapshot>(platform,account,graphOfflinePath,refresh);
  if(!graph)return {hasLocalData:false};
  if(!Array.isArray(graph.entities)||!Array.isArray(graph.facts)||!Array.isArray(graph.sources)||typeof graph.complete!=="boolean"||!Number.isFinite(Date.parse(graph.capturedAt)))throw new Error("Invalid graph download.");
  return {hasLocalData:true,capturedAt:graph.capturedAt,complete:graph.complete};
 }
 if(id==="food"){
  const [snapshot,resource]=await Promise.all([platform.foodSnapshot(account,refresh),platform.foodResource(account,"catalog","current",refresh)]);
  const catalog=resource?.data as FoodCatalogSnapshot|null|undefined;
  return {hasLocalData:Boolean(snapshot||catalog),capturedAt:snapshot?.capturedAt??resource?.capturedAt,complete:Boolean(snapshot?.window.foodComplete&&snapshot.window.drinkComplete&&catalog?.placesComplete&&catalog.libraryComplete)};
 }
 if(id==="health"){
  const snapshot=await platform.healthSnapshot(account,refresh);
  return {capturedAt:snapshot?.capturedAt,complete:snapshot?Boolean(snapshot.trainingLibrary):undefined};
 }
 const value=id==="home"?refresh?(await Promise.all([platform.homeResource(account,"day",dateInEvaOrbit(),true),platform.homeResource(account,"month",dateInEvaOrbit().slice(0,7),true),platform.homeResource(account,"due","current",true)]))[0]:await platform.homeResource(account,"day","latest"):id==="cats"?await platform.catsSnapshot(account,refresh):id==="subscriptions"?await platform.subscriptionsSnapshot(account,refresh):id==="relations"?await platform.relationsSnapshot(account,refresh):id==="media"?await platform.mediaSnapshot(account,refresh):id==="memo"?await platform.memoSnapshot(account,refresh):id==="chronicle"?await platform.chronicleSnapshot(account,refresh):id==="inbox"?await platform.inboxSnapshot(account,refresh):await platform.workspaceSnapshot(account,id,refresh);
 return {capturedAt:value?.capturedAt,complete:value&&"complete" in value?Boolean(value.complete):value&&"data" in value&&value.data&&"complete" in value.data?Boolean(value.data.complete):undefined};
}
