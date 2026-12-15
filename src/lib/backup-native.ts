import { validateTrackerState,emptyTrackerState,type TrackerLocalState,type TrackerStorage } from "./tracker-local-store.ts";
import { validTrackerImage } from "./tracker-readonly.ts";
import {trackerResources,parseTrackerSyncRequest} from "./tracker-local-contract.ts";

export const PORTABLE_PREFERENCE_KEYS = ["evaorbit.uiLanguage","evaorbit.appearanceMode","evaorbit.vintageColorway","evaorbit.localDesignTheme","evaorbit.chineseFont","evaorbit.englishFont","evaorbit.themeFonts.v1","evaorbit.trackerMode","eo:show-floating-ball","evaorbit.trainingPlanOpen","evaorbit.relations.view.v1",...(["vintage","rose-garden","spectrum"].flatMap(theme=>["light","dark"].map(mode=>`evaorbit.palette.v1.${theme}.${mode}`)))] as const;
export const ACCOUNT_PREFERENCE_PREFIXES=["eo:personal-widget-stack:","eo:local-tracker-order:","eo:tracker-order:","eo:weather-warmth:"] as const;
export function portableAccountPreferenceKeys(accountId:string){return ACCOUNT_PREFERENCE_PREFIXES.flatMap(prefix=>[accountId,`supabase:${accountId}`,`native:${accountId}`].map(scope=>prefix+scope));}
export const HEALTH_LOCAL_TABLES = ["samples","sample_days","daily_aggregates","outbox","body_mass_samples","body_mass_outbox","menstrual_flow_samples","menstrual_flow_outbox","read_samples","read_outbox"] as const;
export function nativeBackupMissing(name:string,value:Record<string,unknown>){
 if(name==="tracker.json"){
  const missing=new Set(Array.isArray(value.missingImages)?value.missingImages:[]),images=value.images as Record<string,{version?:string;dataUrl?:string}>|undefined;
  for(const state of [value.legacy,value.replica])for(const record of (state as TrackerLocalState|null)?.records??[]){if(record.resourceType!=="tracker"||record.payload.iconType!=="image")continue;const key=String(record.serverId??record.payload.id??record.id),image=images?.[key];if(!image||!validTrackerImage(image.dataUrl)||image.version!==record.payload.updatedAt)missing.add(key);}
  if(missing.size)return [`Tracker icons missing: ${missing.size}`];
 }
 if(name==="tracker.json"&&value.format==="eo-trackers-export-v1")return ["Legacy Tracker image coverage is unknown"];
 return [];
}
export function portablePreferences(storage: Pick<Storage,"getItem">) {
  return {format:"evaorbit-preferences",version:1,values:Object.fromEntries(PORTABLE_PREFERENCE_KEYS.flatMap(key=>{const value=storage.getItem(key);return value===null?[]:[[key,value]];}))};
}
export const PARLOR_PREFERENCE_PREFIXES = ["evaorbit.parlor.bubbleStyle:","evaorbit.parlor.avatarPlacement:","evaorbit.hermes.segmentReplies:","eo:parlor:persona:","eo:eva:last:","eo:hermes-float:"] as const;
export function validateNativeBackup(name:string, value:unknown, accountId:string) {
  if(!value||typeof value!=="object"||Array.isArray(value))throw new Error(`Invalid ${name}`);
  const doc=value as Record<string,unknown>;
  if(name==="tracker.json"){
    if(!["eo-trackers-export-v1","eo-trackers-export-v2"].includes(String(doc.format))||doc.accountId!==accountId)throw new Error("Tracker backup account or format mismatch");
    if(doc.format==="eo-trackers-export-v1"&&!Object.hasOwn(doc,"legacy")&&!Object.hasOwn(doc,"replica")){
      if(doc.state)doc.legacy=doc.state;
      else if(doc.schemaVersion===1&&Array.isArray(doc.records)&&Array.isArray(doc.outbox))doc.legacy={...doc};
      else throw new Error("Unknown legacy Tracker document shape; no records were discarded");
      doc.replica=null;
    }
    if(!Object.hasOwn(doc,"legacy")||!Object.hasOwn(doc,"replica"))throw new Error("Tracker backup lacks its two state slots");
    for(const raw of [doc.legacy,doc.replica])if(raw){
      const state=raw as TrackerLocalState;validateTrackerState(state,accountId);
      const records=new Set<string>(),mutations=new Set<string>();
      for(const record of state.records){if(!record||typeof record.id!=="string"||!record.id||records.has(record.id)||!trackerResources.includes(record.resourceType)||!record.payload||typeof record.payload!=="object"||Array.isArray(record.payload))throw new Error("Invalid Tracker records");records.add(record.id);}
      for(const item of state.outbox){if(!item||typeof item.mutationId!=="string"||mutations.has(item.mutationId)||!records.has(item.localId)||!trackerResources.includes(item.resourceType)||!["create","update","delete"].includes(item.operation)||!item.payload||typeof item.payload!=="object")throw new Error("Invalid Tracker queue references");mutations.add(item.mutationId);if(item.wire){parseTrackerSyncRequest({protocolVersion:2,accountId,mutations:[item.wire]});if(item.wire.mutationId!==item.mutationId||item.wire.localId!==item.localId||item.wire.operation!==item.operation)throw new Error("Tracker frozen mutation does not match its queue");}}
    }
    if(doc.format==="eo-trackers-export-v2"){
      if(!Array.isArray(doc.missingImages)||!doc.images||typeof doc.images!=="object")throw new Error("Tracker backup lacks image coverage");
      for(const image of Object.values(doc.images))if(!image||typeof image!=="object"||!validTrackerImage((image as {dataUrl?:unknown}).dataUrl))throw new Error("Invalid Tracker image");
    }
  }else if(name==="parlor.json"){
    if(Object.keys(doc).some(key=>!["format","version","schemaVersion","checksum","payload"].includes(key)))throw new Error("Unknown Parlor backup fields");
    const payload=doc.payload as Record<string,unknown>;
    if(doc.format!=="parlor-native-backup"||![1,2,3,4].includes(Number(doc.version))||!payload||payload.accountId!==accountId)throw new Error("Parlor backup account or format mismatch");
    function noCredentials(value:unknown){if(!value||typeof value!=="object")return;for(const [key,item] of Object.entries(value)){if(/^(api_?key(?:_?ciphertext)?|access_?token|refresh_?token|token_?hash|credential|password|secret|cookie|authorization|keychain)$/i.test(key))throw new Error("Credentials cannot enter a backup");if(typeof item==="object")noCredentials(item);}}
    for(const key of ["providers","conversationModels","processingConfigs"])noCredentials(payload[key]);
    if(({1:6,2:7,3:8,4:9} as Record<number,number>)[Number(doc.version)]!==doc.schemaVersion||typeof doc.checksum!=="string"||! /^[a-f0-9]{64}$/.test(doc.checksum))throw new Error("Unsupported Parlor schema/checksum header");
    for(const key of ["providers","personas","conversations","messages","memories"])if(!Array.isArray(payload[key]))throw new Error(`Parlor payload missing ${key}`);
  }else if(name==="preferences.json"){
    if(Object.keys(doc).some(key=>!["format","version","values","native","parlor","scopedValues"].includes(key)))throw new Error("Unsupported preference fields");
    if(doc.format!=="evaorbit-preferences"||doc.version!==1||!doc.values||typeof doc.values!=="object")throw new Error("Invalid preferences backup");
    for(const [key,item] of Object.entries(doc.values))if(!(PORTABLE_PREFERENCE_KEYS as readonly string[]).includes(key)||typeof item!=="string"||item.length>1024*1024)throw new Error("Unsupported preference key/value");
    if(doc.scopedValues!==undefined){if(!doc.scopedValues||typeof doc.scopedValues!=="object"||Array.isArray(doc.scopedValues))throw new Error("Invalid account preferences");for(const [key,item] of Object.entries(doc.scopedValues))if(!portableAccountPreferenceKeys(accountId).includes(key)||typeof item!=="string"||item.length>1024*1024)throw new Error("Foreign or unsupported account preference");}
    if(doc.native!==undefined){
      if(!doc.native||typeof doc.native!=="object"||Array.isArray(doc.native))throw new Error("Invalid native preferences");
      for(const [key,item] of Object.entries(doc.native))if(!["evaorbit.nativeAppearanceMode","evaorbit.launchPalettes.v1"].includes(key)||JSON.stringify(item).length>65536)throw new Error("Unsupported native preference");
    }
    if(doc.parlor!==undefined){
      if(!doc.parlor||typeof doc.parlor!=="object"||Array.isArray(doc.parlor))throw new Error("Invalid Parlor preferences");
      const value=doc.parlor as Record<string,unknown>;
      for(const [key,item] of Object.entries(value))if(!["values","images"].includes(key)||!item||typeof item!=="object"||Array.isArray(item))throw new Error("Invalid Parlor preference fields");
      for(const [key,item] of Object.entries(value.values??{}))if(!(PARLOR_PREFERENCE_PREFIXES as readonly string[]).includes(key)||typeof item!=="string"||item.length>65536)throw new Error("Unsupported Parlor preference");
      for(const [key,item] of Object.entries(value.images??{}))if(!["assistant","user","wallpaper"].includes(key)||typeof item!=="string"||item.length>28*1024*1024||!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(item))throw new Error("Unsupported Parlor appearance bytes");
    }
  }else if(name==="health-local.json"){
    if(Object.keys(doc).some(key=>!["format","version","accountId","sourceScope","tables","readSyncMetrics","restorePolicy"].includes(key)))throw new Error("Unsupported local Health fields");
    if(doc.format!=="evaorbit-health-local"||doc.version!==1||doc.accountId!==accountId||doc.sourceScope!=="device"||!doc.tables||typeof doc.tables!=="object"||Array.isArray(doc.tables))throw new Error("Invalid local Health backup");
    const tables=doc.tables as Record<string,unknown>;
    if(Object.keys(tables).length!==HEALTH_LOCAL_TABLES.length||HEALTH_LOCAL_TABLES.some(name=>!Array.isArray(tables[name])||!(tables[name] as unknown[]).every(row=>row&&typeof row==="object"&&!Array.isArray(row))))throw new Error("Local Health coverage is incomplete");
    if(Object.keys(tables).some(name=>!(HEALTH_LOCAL_TABLES as readonly string[]).includes(name)))throw new Error("Device anchors and unknown tables are excluded");
  }
  else throw new Error("Unknown native backup part");
  return doc;
}

export function nativeBundleParts(value:unknown,accountId:string){
 if(!value||typeof value!=="object")throw new Error("Invalid phone bundle");const bundle=value as Record<string,unknown>;
 if(bundle.format!=="evaorbit-native-parts"||bundle.version!==1||bundle.accountId!==accountId)throw new Error("Phone bundle account/version mismatch");
 const values={"tracker.json":bundle.tracker,"parlor.json":bundle.parlor,"health-local.json":bundle.health} as const;
 for(const [name,part] of Object.entries(values))validateNativeBackup(name,part,accountId);
 validateNativeBackup("preferences.json",{format:"evaorbit-preferences",version:1,values:{},native:bundle.nativePreferences},accountId);
 if(bundle.webPreferences!==undefined)validateNativeBackup("preferences.json",bundle.webPreferences,accountId);
 return {...values,nativePreferences:bundle.nativePreferences,webPreferences:bundle.webPreferences};
}

/** CAS into an empty replica only. Both original queues and mutation IDs survive;
 * no network operation can leave the replica until a separate reconciliation. */
export async function restoreTrackerBackup(storage:TrackerStorage,value:unknown,accountId:string){
 const document=validateNativeBackup("tracker.json",value,accountId);
 const current=await storage.read();if(current)validateTrackerState(current,accountId);
 if(current&&(current.records.length||current.outbox.length))throw new Error("Current Tracker replica is not empty; no existing data was overwritten");
 const legacy=document.legacy as TrackerLocalState|null,replica=document.replica as TrackerLocalState|null;
 const next=structuredClone(replica??legacy??emptyTrackerState(accountId));
 next.revision=(current?.revision??0)+1;next.restoreHold=true;next.recoveredLegacy=structuredClone(legacy);next.recoveryBackup=structuredClone(document);
 next.readOnly={images:document.images as NonNullable<TrackerLocalState["readOnly"]>["images"]??{},settings:next.readOnly?.settings??{}};
 if(!await storage.commit(current?.revision??0,next))throw new Error("Tracker changed during restore; no data was overwritten");
 return {records:next.records.length,pending:next.outbox.length,legacyPending:legacy?.outbox.length??0,syncPaused:true};
}
