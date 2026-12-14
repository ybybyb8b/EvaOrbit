import test from "node:test";
import assert from "node:assert/strict";
import {emptyTrackerState,prepareTrackerBatch,type TrackerLocalState} from "./tracker-local-store.ts";
import {restoreTrackerBackup,validateNativeBackup,nativeBackupMissing,portablePreferences,HEALTH_LOCAL_TABLES} from "./backup-native.ts";

test("Tracker restoration preserves both states, create/edit/delete/conflict queues and mutation identity while blocking network replay",async()=>{
 const account="10000000-0000-4000-8000-000000000001",legacy=emptyTrackerState(account),replica=emptyTrackerState(account);
 replica.records=[{id:"parent",resourceType:"tracker",serverId:1,version:3,payload:{name:"Offline tracker"}},{id:"created",resourceType:"tracker_entry",payload:{trackerLocalId:"parent",value:"offline"}},{id:"edited",resourceType:"tracker_entry",serverId:2,version:1,payload:{trackerId:1,value:"changed"}},{id:"deleted",resourceType:"tracker_entry",serverId:3,version:1,payload:{trackerId:1}},{id:"conflict",resourceType:"tracker_entry",status:"conflict",serverId:4,version:1,payload:{trackerId:1,value:"mine"},remote:{resourceType:"tracker_entry",serverId:4,version:2,payload:{value:"theirs"}}}];
 replica.outbox=[{mutationId:"new",localId:"created",resourceType:"tracker_entry",operation:"create",payload:{trackerLocalId:"parent",value:"offline"}},{mutationId:"edit",localId:"edited",resourceType:"tracker_entry",operation:"update",payload:{value:"changed"}},{mutationId:"delete",localId:"deleted",resourceType:"tracker_entry",operation:"delete",payload:{}},{mutationId:"conflicted",localId:"conflict",resourceType:"tracker_entry",operation:"update",payload:{value:"mine"}}];
 legacy.records=[{id:"legacy",resourceType:"tracker",payload:{name:"Legacy-only"}}];legacy.outbox=[{mutationId:"legacy-new",localId:"legacy",resourceType:"tracker",operation:"create",payload:{name:"Legacy-only"}}];
 const document={format:"eo-trackers-export-v2",accountId:account,legacy,replica,images:{},missingImages:["parent"]};let saved:TrackerLocalState|null=null;
 const storage={async read(){return saved;},async commit(revision:number,next:TrackerLocalState){assert.equal(revision,0);saved=next;return true;}};
 const result=await restoreTrackerBackup(storage,document,account);assert.equal(result.pending,4);assert.equal(result.legacyPending,1);assert(result.syncPaused);assert.deepEqual(saved!.outbox,replica.outbox);assert.deepEqual(saved!.recoveredLegacy,legacy);assert.deepEqual(saved!.recoveryBackup,document);assert.throws(()=>prepareTrackerBatch(saved!),/paused/);
 await assert.rejects(restoreTrackerBackup(storage,document,account),/not empty/);await assert.rejects(restoreTrackerBackup(storage,document,"other"),/account|账户/);assert.equal(nativeBackupMissing("tracker.json",document).length,1);
});
test("phone preferences and Health portable allowlists reject credentials, anchors, foreign accounts and unsupported tables",()=>{
 const account="10000000-0000-4000-8000-000000000001";
 const preferences=portablePreferences({getItem:key=>key==="evaorbit.uiLanguage"?"en":key==="token"?"secret":null});assert.deepEqual(preferences.values,{"evaorbit.uiLanguage":"en"});
 assert.throws(()=>validateNativeBackup("preferences.json",{...preferences,values:{token:"secret"}},account),/Unsupported/);
 const health={format:"evaorbit-health-local",version:1,accountId:account,sourceScope:"device",tables:Object.fromEntries(HEALTH_LOCAL_TABLES.map(table=>[table,[]]))};validateNativeBackup("health-local.json",health,account);
 assert.throws(()=>validateNativeBackup("health-local.json",{...health,tables:{...health.tables,anchors:[]}},account),/coverage|anchors/);
 assert.throws(()=>validateNativeBackup("health-local.json",health,"other"),/Invalid/);
 const parlor={format:"parlor-native-backup",version:4,payload:{accountId:account,providers:[{apiKey:"secret"}],personas:[],conversations:[],messages:[],memories:[]}};assert.throws(()=>validateNativeBackup("parlor.json",parlor,account),/Credentials/);
});
