import assert from "node:assert/strict";
import test from "node:test";
import {trackerBackup} from "./tracker-backup.ts";
import {emptyTrackerState} from "./tracker-local-store.ts";
import type {TrackerReadonlySnapshot} from "./tracker-readonly.ts";

test("Tracker exports preserve queues, include matching icons and list missing/stale images",()=>{
 const account="tracker-a",state=emptyTrackerState(account),stamp="2026-12-03T00:00:00Z";
 state.records=[{id:"first",serverId:1,resourceType:"tracker",payload:{iconType:"image",updatedAt:stamp}},{id:"second",serverId:2,resourceType:"tracker",payload:{iconType:"image",updatedAt:stamp}}];
 state.outbox=[{mutationId:"keep",localId:"first",resourceType:"tracker",operation:"update",payload:{name:"Pending edit"}}];
 const dataUrl="data:image/png;base64,iVBORw0KGgo=",snapshot={format:"eo-trackers-readonly-v1",accountId:account,capturedAt:stamp,details:[],images:{"1":{version:stamp,dataUrl},"2":{version:"old",dataUrl}}} as TrackerReadonlySnapshot;
 const backup=trackerBackup(account,null,state,snapshot);
 assert.equal(backup.replica,state);assert.deepEqual(backup.images,{"1":snapshot.images!["1"]});assert.deepEqual(backup.missingImages,["2"]);assert.deepEqual(backup.replica?.outbox,state.outbox);
 assert.deepEqual(trackerBackup(account,state,null,null).missingImages,["1","2"]);
 assert.throws(()=>trackerBackup("other",state,null,snapshot),/account|账户/);
 assert.throws(()=>trackerBackup(account,null,null,{...snapshot,accountId:"other"}),/account changed/);
});
