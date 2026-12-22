import test from "node:test";
import assert from "node:assert/strict";
import {readRelationsSnapshot,type RelationsReadonlySnapshot} from "./relations-readonly.ts";
test("offline journal relation link finds exact exchange without mutation",async()=>{
 const snapshot={details:[{person:{id:1},events:[{id:12,title:"A"},{id:13,title:"B"}]}],people:[]} as unknown as RelationsReadonlySnapshot;
 const response=readRelationsSnapshot(snapshot,"/api/relations/events/13");
 assert.equal(response.status,200);assert.equal((await response.json()).title,"B");
 assert.equal(readRelationsSnapshot(snapshot,"/api/relations/events/22").status,404);
 assert.throws(()=>readRelationsSnapshot(snapshot,"/api/relations/events/13",{method:"DELETE"}),/refused a write/);
});
