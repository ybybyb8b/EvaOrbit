import type {BackupResources,BackupRow} from "./data-backup.ts";
import {validSubscriptionIconKey} from "./subscription-icon.ts";

export type BusinessAssetKind="tracker"|"cat"|"relation"|"media"|"subscription"|"software"|"avatar";
export type BusinessAssetReference={kind:BusinessAssetKind;id:number|string;key:string};
export type BackupAvatarPreferences={user:{type:string;value:string};assistant:{type:string;value:string}};
const directories={tracker:["EVAORBIT_TRACKER_ICON_DIR","tracker-icons"],cat:["EVAORBIT_CAT_AVATAR_DIR","cat-avatars"],relation:["EVAORBIT_RELATION_PHOTO_DIR","relation-photos"],media:["EVAORBIT_MEDIA_COVER_DIR","media-covers"],subscription:["EVAORBIT_SUBSCRIPTION_ICON_DIR","subscription-icons"],software:["EVAORBIT_SOFTWARE_ICON_DIR","software-icons"],avatar:["EVAORBIT_AVATAR_DIR","avatars"]} as const;

/** Owned-file paths are explicit; arbitrary URLs never become storage locations. */
export function describeBusinessAsset(ref:BusinessAssetReference){
  if(!ref||!Object.hasOwn(directories,ref.kind))throw new Error("Unknown image resource");
  if(ref.kind==="avatar"?!["user","assistant"].includes(String(ref.id)):!Number.isSafeInteger(ref.id)||Number(ref.id)<=0)throw new Error("Invalid image owner");
  const versioned=ref.kind==="subscription"||ref.kind==="software";
  if(typeof ref.key!=="string"||(versioned?!validSubscriptionIconKey(ref.key):!/^(jpg|png|webp)$/.test(ref.key)))throw new Error("Invalid image key");
  const filename=versioned?`${ref.id}/${ref.key}`:`${ref.id}.${ref.key}`;
  const relative=ref.kind==="cat"?`cats/${filename}`:ref.kind==="relation"?`relations/${filename}`:ref.kind==="subscription"?`subscriptions/${filename}`:ref.kind==="software"?`software-library/${filename}`:filename;
  const extension=ref.key.split(".").at(-1)!;
  return {bucket:ref.kind==="tracker"?"tracker-icons":ref.kind==="media"?"media-covers":"avatars",objectPath:relative,localPath:filename,directoryEnv:directories[ref.kind][0],directory:directories[ref.kind][1],extension,mime:extension==="jpg"?"image/jpeg":`image/${extension}`};
}

export function businessAssetKey(ref:BusinessAssetReference){describeBusinessAsset(ref);return `${ref.kind}/${ref.id}/${ref.key}`;}

function routeExtension(value:unknown,pathname:string){
  if(typeof value!=="string"||!value.startsWith("/"))throw new Error(`Cannot include image ${pathname}: not an owned upload`);
  const url=new URL(value,"https://backup.invalid");
  if(url.origin!=="https://backup.invalid"||url.pathname!==pathname)throw new Error(`Invalid image reference ${pathname}`);
  return url.searchParams.get("type")??"";
}

export function collectBusinessAssets(resources:BackupResources,avatars?:BackupAvatarPreferences){
  const refs:BusinessAssetReference[]=[];
  if(avatars!==undefined&&(!avatars||typeof avatars!=="object"||!avatars.user||!avatars.assistant))throw new Error("Invalid avatar preferences");
  function add(kind:BusinessAssetKind,row:BackupRow,key:string){const ref={kind,id:row.id as number,key};describeBusinessAsset(ref);refs.push(ref);}
  for(const row of resources.trackers)if(row.icon_type==="image")add("tracker",row,String(row.icon_value));
  for(const row of resources.pets)if(row.avatar_url)add("cat",row,routeExtension(row.avatar_url,`/api/cats/pets/${row.id}/avatar`));
  for(const row of resources.relation_people)if(row.photo_path)add("relation",row,routeExtension(row.photo_path,`/api/relations/people/${row.id}/photo`));
  for(const row of resources.media_items)if(row.cover_url)add("media",row,routeExtension(row.cover_url,`/api/media/${row.id}/cover`));
  for(const row of resources.subscriptions)if(row.icon_path)add("subscription",row,String(row.icon_path));
  for(const row of resources.software_library)if(row.icon_path)add("software",row,String(row.icon_path));
  for(const subject of ["user","assistant"] as const){
    const avatar=avatars?.[subject];
    if(avatar&&(!["default","emoji","image"].includes(avatar.type)||typeof avatar.value!=="string"||avatar.value.length>200))throw new Error("Invalid avatar preferences");
    if(avatar?.type==="image"){const ref={kind:"avatar" as const,id:subject,key:avatar.value};describeBusinessAsset(ref);refs.push(ref);}
  }
  // These legacy fields have no managed upload/recovery service. Never claim completeness.
  for(const row of resources.food_logs)if(row.attachment_id||row.image_url&&!(typeof row.image_url==="string"&&row.image_url.startsWith("data:image/")))throw new Error(`Food ${row.id} has an external image/attachment that cannot yet be included in a complete backup`);
  const keys=refs.map(businessAssetKey);
  if(new Set(keys).size!==keys.length)throw new Error("Duplicate image references");
  return refs;
}
