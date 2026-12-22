import type { ImportantDate } from "./important-dates";
import { lunarDayLabel, lunarMonthLabel, solarToLunar } from "./lunar-calendar";

export function isBirthdayDay(day: Pick<ImportantDate, "recurrence" | "category" | "dualBirthday" | "archived">) {
  // Personal categories are free-form; yearly cards may be birthdays even without a category.
  return !day.archived && (day.recurrence === "yearly" || day.dualBirthday === true || /^(?:birthdays?|生日|生辰)$/iu.test(day.category.trim()));
}

export type RelationBirthdayDate = Pick<ImportantDate,"date"|"calendar"|"lunar"|"dualBirthday">;

export function relationBirthdayDate(days: ImportantDate[], id: number): RelationBirthdayDate | null {
  const day=days.find(item=>item.id===id&&isBirthdayDay(item));
  if(!day)return null;
  const {date,calendar,lunar,dualBirthday}=day;
  return {date,calendar,lunar:lunar??null,dualBirthday};
}

export function relationBirthdayLabel(birthday: RelationBirthdayDate, english: boolean) {
  const [,month,day]=birthday.date.split("-");
  const solar=english?`${Number(month)}/${Number(day)}`:`${Number(month)} 月 ${Number(day)} 日`;
  const lunar=birthday.calendar==="lunar"?birthday.lunar:birthday.dualBirthday?solarToLunar(birthday.date):null;
  const lunarText=lunar?(english?`Lunar ${lunar.leap?"Leap ":""}${lunar.month}/${lunar.day}`:`农历 ${lunarMonthLabel(lunar.month,lunar.leap)}${lunarDayLabel(lunar.day)}`):null;
  if(birthday.dualBirthday&&lunarText)return `${english?"Gregorian":"公历"} ${solar} · ${lunarText}`;
  return (birthday.calendar==="lunar"&&lunarText)||solar;
}

export function birthdayDayHref(id: number) {
  return "/days?preview=" + id;
}
