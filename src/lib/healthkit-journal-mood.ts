import {captureNativeSessionGuard,getNativeHostInfo,hostSupports,nativeCall} from "./native-bridge.ts";

export const journalMoodSyncMethod="healthkit.syncJournalMood";
type JournalMoodSyncResult={status:"checked"|"needsAccess"|"running";written:number;pending:number};

export async function flushPendingJournalMood(){
 const requireCurrent=captureNativeSessionGuard();
 const info=await getNativeHostInfo();
 requireCurrent();
 if(!hostSupports(info,journalMoodSyncMethod))return null;
 const result=await nativeCall<JournalMoodSyncResult>(journalMoodSyncMethod);
 requireCurrent();
 return result;
}
