import assert from "node:assert/strict";
import test from "node:test";
import {dateParts,dayKey,monthDays,monthOffset} from "./date-picker-calendar.ts";
import {lunarToSolar,lunarMonths} from "./lunar-calendar.ts";
test("calendar arithmetic is stable for old years, leap years and timezone-neutral offsets",()=>{
  assert.equal(dayKey(100,1,1),"0100-01-01");
  assert.equal(monthDays(1900,2),28);
  assert.equal(monthDays(2000,2),29);
  assert.deepEqual(dateParts("2000-02-29"),{year:2000,month:2,day:29});
  assert.equal(dateParts("1900-02-29"),null);
  assert.equal(dateParts("2025-04-31"),null);
  assert.equal(dateParts("2025-00-01"),null);
  assert.equal(monthOffset("2026-12-01"),2);
});
test("regular and leap lunar months use different days and offsets",()=>{
  const regular=lunarToSolar({year:2025,month:6,day:1,leap:false});
  const leap=lunarToSolar({year:2025,month:6,day:1,leap:true});
  assert.ok(regular&&leap&&regular<leap);
  assert.equal(lunarMonths(2025).filter(m=>m.month===6).length,2);
  assert.equal(lunarToSolar({year:2026,month:6,day:1,leap:true}),null);
});
