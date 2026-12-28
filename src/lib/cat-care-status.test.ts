import assert from "node:assert/strict";
import test from "node:test";
import {careStatus, catRecordDate, measurementSeries} from "./cat-care-status.ts";
import type {CatMeasurement, CatRoutine, CatTimelineEntry} from "./types.ts";

const today="2026-12-26";
const event=(title:string,petId:number|null=1,day=today,eventType=petId===null?"cleaning":"care")=>
  ({kind:"event",petId,title,eventType,occurredAt:day,metadata:{}} as CatTimelineEntry);
const routine=(title:string,petId:number|null=1,day=today)=>
  ({scope:petId===null?"household":"cat",petId,title,nextDueDate:day,enabled:true} as CatRoutine);

test("Care uses exact activities within one subject and never infers a cadence",()=>{
  const events=[event("Nail trim",1,"2026-12-23"),event("剪指甲",2),event("剪指甲",null),
    event("剪指甲预约"),event("剪指甲",1,today,"note"),event("先不剪指甲"),event("洗澡",1,"2026-12-27"),
    {...event("Nail trim"),kind:"vet_visit" as const},event("日常护理")];
  const plans=[routine("Nail trim",2),routine("剪指甲",null),{...routine("剪指甲"),enabled:false},
    {...routine("Nail trim"),scope:"household" as const},routine("Nail trim later")];
  assert.deepEqual(careStatus(events,plans,1,today).map(r=>[r.last,r.next]),[["2026-12-23",null]]);
  assert.equal(careStatus(events,plans,2,today)[0].last,today);
  assert.equal(careStatus(events,plans,null,today)[0].next,today);
  assert.deepEqual(careStatus([],[],1,today),[]);
});

test("Only an actual completion counts, even after skipping, rescheduling or undo",()=>{
  const done={...event("刷牙",1,"2026-12-20"),metadata:{sourceType:"cat_routine",sourceId:3}};
  const skipped={...event("刷牙"),metadata:{action:"skipped"}};
  const plans=[{...routine("Oral care",1,"2027-01-04"),lastCompletedOn:today},routine("刷牙",1,"2026-12-25"),routine("洗澡")];
  const [oral,bath]=careStatus([skipped,done,event("刷牙",1,"2026-12-17")],plans,1,today);
  assert.equal(oral.last,"2026-12-20");assert.equal(oral.next,"2026-12-25");
  assert.equal(bath.next,today);assert.equal(bath.last,null);
  assert.equal(careStatus([skipped],plans,1,today)[0].last,null);
});

test("Typed deworming, distinct treatments, litter, missing fields and local date boundary",()=>{
  const events=[event("任意标题",1,today,"deworming"),event("内驱"),event("体外驱虫"),event("换砂",null),
    event("换砂",null,today,"shared_note"),event("洗澡",1,"2026-02-30"),{} as CatTimelineEntry];
  assert.equal(careStatus(events,[],1,today).length,3);
  assert.equal(careStatus(events,[routine("Litter change",null)],null,today)[0].last,today);
  assert.equal(catRecordDate("2026-12-25T16:00:00Z"),today);
  assert.equal(catRecordDate("2026-12-25T15:59:59Z"),"2026-12-25");
  assert.equal(catRecordDate(today),today);
  assert.equal(careStatus([], [{...routine("洗澡"), nextDueDate:"", nextDueAt:"2026-12-25T16:00:00Z"}],1,today)[0].next,today);
  assert.deepEqual(careStatus([event("洗澡",1,"")],[routine("洗澡",1,"")],1,today),[]);
});

test("Metric series preserve units, scope, chronological order and latest eight valid points",()=>{
  const measurement=(id:number,unit="kg",petId=1)=>({id,unit,petId,measurementType:"Weight",value:id,occurredAt:"2026-12-"+(10+id)} as CatMeasurement);
  const series=measurementSeries([measurement(9,"kg",2),measurement(2,"lb"),measurement(3,"Kg"),measurement(2,""),
    {...measurement(10),value:NaN},...Array.from({length:9},(_,i)=>measurement(9-i))],1);
  assert.deepEqual(series.map(items=>items.map(item=>item.value)),[[2,3,4,5,6,7,8,9],[3],[2]]);
  assert.deepEqual(measurementSeries([],2),[]);
});
