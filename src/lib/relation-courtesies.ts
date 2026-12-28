import type {RelationEvent} from "./types.ts";

export const courtesyLabels = {
  meal:["Meal","餐食"], drink:["Drink / dessert","饮品甜品"], gift:["Gift","礼物"], other:["Other","其他"]
} as const;
export type Courtesy = {
  personId:number;
  direction:"in"|"out";
  category:keyof typeof courtesyLabels;
  label:string;
  amountMinor:number|null;
};

export function validCourtesies(rows:unknown,people:(number|null)[]): rows is Courtesy[] {
  return Array.isArray(rows) && rows.length<=50 && rows.every(row=>
    row && Number.isSafeInteger(row.personId) && row.personId>0 && people.includes(row.personId) &&
    (row.direction==="in"||row.direction==="out") &&
    typeof row.category==="string" && Object.hasOwn(courtesyLabels,row.category) &&
    typeof row.label==="string" && row.label.trim() && row.label.length<=100 &&
    (row.amountMinor===null || (Number.isSafeInteger(row.amountMinor)&&row.amountMinor>=0)) &&
    Object.keys(row).every(key=>["personId","direction","category","label","amountMinor"].includes(key)));
}

export function courtesyText(row:Courtesy,name:string,english:boolean) {
  const fromMe=row.direction==="out";
  const gift=row.category==="gift",other=row.category==="other";
  const direction=english
    ? gift?(fromMe?"Gift to "+name:"Gift from "+name):other?(fromMe?"For "+name:"From "+name):(fromMe?"I treated "+name:name+" treated me")
    : gift?(fromMe?"我送"+name:name+"送我"):other?(fromMe?"我给"+name:name+"给我"):(fromMe?"我请"+name:name+"请我");
  const amount=row.amountMinor===null?"":" · ≈¥"+(row.amountMinor/100).toFixed(2);
  return direction+" · "+courtesyLabels[row.category][english?0:1]+" · "+row.label+amount;
}

// Retain each direction separately. Never net a coffee against a meal or a gift.
export function recentCourtesies(events:RelationEvent[],personId:number) {
  const seen=new Set<string>();
  return [...events].sort((a,b)=>Date.parse(b.occurredAt)-Date.parse(a.occurredAt)||b.id-a.id).flatMap(event=>{
    const keys=new Set<string>();
    const rows=(event.courtesies??[]).filter(row=>{
      const key=row.category+":"+row.direction;
      if(row.personId!==personId||seen.has(key))return false;
      keys.add(key);
      return true;
    });
    for(const key of keys)seen.add(key);
    return rows.length?[{event,rows}]:[];
  });
}
