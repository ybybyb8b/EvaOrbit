import styles from "@/app/home-calendar-timeline.module.css";

const weekdays = {
  en: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
  zh: ["一", "二", "三", "四", "五", "六", "日"],
};

export function HomeDatePill({ english, weekday, day, hasRecord }: {
  english: boolean; weekday: number; day: number; hasRecord: boolean;
}) {
  return <span className={`${styles.pill} home-date-pill`}>
    <span className={`${styles.weekday} home-date-weekday`}>{weekdays[english ? "en" : "zh"][weekday]}</span>
    <strong>{day}</strong>
    <span className="home-calendar-indicator" aria-hidden="true">{hasRecord && <i />}</span>
  </span>;
}
