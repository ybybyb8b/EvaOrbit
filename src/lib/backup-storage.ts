export const BACKUP_STORAGE_BUCKETS = ["avatars","tracker-icons","media-covers"] as const;
export type BackupStoredFile = {bucket:string;objectPath:string;mime:string};
export function validateStoredFile(ref:BackupStoredFile){
 if(!ref||!(BACKUP_STORAGE_BUCKETS as readonly string[]).includes(ref.bucket)||typeof ref.objectPath!=="string"||ref.objectPath.length>1000||! /^[A-Za-z0-9_./-]+$/.test(ref.objectPath)||ref.objectPath.split('/').some(part=>!part||part==='.'||part==='..')||typeof ref.mime!=="string"||! /^[a-z0-9.+-]+\/[a-z0-9.+-]+$/i.test(ref.mime))throw new Error("Unsupported managed Storage object path/type");
 return `${ref.bucket}/${ref.objectPath}`;
}
