import assert from "node:assert/strict";
import test from "node:test";
import {importantDateBirthdayDates,importantDateDisplay,importantDateReminderAt,importantDateToRow,sortImportantDates} from "./important-dates.ts";
import {parseImportantDate} from "./important-dates-validation.ts";

const base={title:"Sample birthday",date:"1996-12-26",recurrence:"yearly",reminderTime:"09:00"} as const;
const today="2026-12-15";
test("dual birthdays use one original birth date and display whichever calendar comes next",()=>{
  const primary=parseImportantDate(base),both=parseImportantDate({...base,dualBirthday:true});
  const display=importantDateBirthdayDates(both,today);
  assert.equal(display?.summary,"公历 12.26 · 农历 冬月十六");
  assert.deepEqual(display?.dates.map(row=>[row.calendar,row.date,row.days]),[["lunar","2026-12-24",9],["solar","2026-12-26",11]]);
  assert.deepEqual(importantDateDisplay(both,today),{value:9,ordinal:false,isToday:false,text:"9",unit:"天后 · 农历"});
  assert.equal(importantDateReminderAt(both,today),importantDateReminderAt(primary,today));
  assert.equal(importantDateReminderAt(both,today),"2026-12-26T01:00:00.000Z");
  const id=(input:typeof both,id:number)=>({...input,id,createdAt:"",updatedAt:""});
  assert.deepEqual(sortImportantDates([id(both,1),id(parseImportantDate({...base,date:"1996-12-25"}),2)],today).map(row=>row.id),[1,2]);
});
test("a lunar original still resolves both dates; a shared occurrence names both but counts only once",()=>{
  const lunar=parseImportantDate({...base,calendar:"lunar",lunar:{year:1996,month:11,day:16,leap:false},dualBirthday:true});
  assert.equal(importantDateBirthdayDates(lunar,today)?.nearest?.date,"2026-12-24");
  assert.equal(importantDateReminderAt(lunar,today),"2026-12-24T01:00:00.000Z");
  const both=parseImportantDate({...base,dualBirthday:true});
  assert.equal(importantDateDisplay(both,"1996-12-26").text,"今天");
  assert.equal(importantDateDisplay(both,"1996-12-26").unit,"公历／农历");
});
test("dual birthday settings validate yearly recurrence and keep compatibility for older records",()=>{
  assert.equal(importantDateToRow(parseImportantDate(base)).dual_birthday,undefined);
  assert.equal(importantDateToRow(parseImportantDate({...base,dualBirthday:false})).dual_birthday,false);
  assert.throws(()=>parseImportantDate({...base,dualBirthday:true,recurrence:"none"}));
  assert.throws(()=>parseImportantDate({...base,dualBirthday:true,date:"1850-01-01"}));
  assert.throws(()=>parseImportantDate({...base,dualBirthday:"true"}));
});
