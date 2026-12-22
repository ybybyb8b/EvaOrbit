export const BACKUP_STORAGE_BUCKETS = ["avatars","tracker-icons","media-covers","r2-days"] as const;
export type BackupStoredFile = {bucket:string;objectPath:string;mime:string};
export function validateStoredFile(ref:BackupStoredFile){
 if(!ref||!(BACKUP_STORAGE_BUCKETS as readonly string[]).includes(ref.bucket)||typeof ref.objectPath!=="string"||ref.objectPath.length>1000||! /^[A-Za-z0-9_./-]+$/.test(ref.objectPath)||ref.objectPath.split('/').some(part=>!part||part==='.'||part==='..')||typeof ref.mime!=="string"||! /^[a-z0-9.+-]+\/[a-z0-9.+-]+$/i.test(ref.mime))throw new Error("Unsupported managed Storage object path/type");
 if(ref.bucket==="r2-days"&&!/^days\/[a-f0-9]{64}\.(jpg|png|webp|thumb\.jpg)$/.test(ref.objectPath))throw new Error("Invalid Days R2 backup path");
 return `${ref.bucket}/${ref.objectPath}`;
}
