export function dayKey(year:number,month:number,day:number){return [String(year).padStart(4,"0"),String(month).padStart(2,"0"),String(day).padStart(2,"0")].join("-");}
export function monthDays(year:number,month:number){return month===2?(year%4===0&&(year%100!==0||year%400===0)?29:28):[4,6,9,11].includes(month)?30:31;}
export function dateParts(key:string){const match=/^(\d{4})-(\d{2})-(\d{2})$/.exec(key);if(!match)return null;const [year,month,day]=match.slice(1).map(Number);return year>=1&&month>=1&&month<=12&&day>=1&&day<=monthDays(year,month)?{year,month,day}:null;}
export function monthOffset(firstDay:string){return new Date(`${firstDay}T12:00:00Z`).getUTCDay();}
