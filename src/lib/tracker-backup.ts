import {validateTrackerState,type TrackerLocalState} from "./tracker-local-store.ts";
import {validTrackerImage,type TrackerReadonlySnapshot,type TrackerReadonlyImage} from "./tracker-readonly.ts";

export function trackerBackup(accountId:string,legacy:TrackerLocalState|null,replica:TrackerLocalState|null,snapshot:TrackerReadonlySnapshot|null){
 for(const state of [legacy,replica])if(state)validateTrackerState(state,accountId);
 if(snapshot&&snapshot.accountId!==accountId)throw new Error("Tracker image backup account changed");
 const images:Record<string,TrackerReadonlyImage>={},missingImages=new Set<string>();
 for(const state of [legacy,replica])for(const record of state?.records??[]){
  if(record.resourceType!=="tracker"||record.payload.iconType!=="image")continue;
  const key=String(record.serverId??record.payload.id??record.id),image=snapshot?.images?.[key];
  if(image&&validTrackerImage(image.dataUrl)&&image.version===record.payload.updatedAt)images[key]=image;
  else missingImages.add(key);
 }
 return {format:"eo-trackers-export-v2",accountId,legacy,replica,images,missingImages:[...missingImages]};
}
