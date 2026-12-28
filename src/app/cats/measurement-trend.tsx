import type {CatMeasurement} from "@/lib/types";
import {catRecordDate} from "@/lib/cat-care-status";
import styles from "./care-status.module.css";

export function MeasurementTrend({series,english}:{series:CatMeasurement[];english:boolean}) {
  if(series.length<2)return null;
  const values=series.map(item=>item.value);
  const min=Math.min(...values),max=Math.max(...values);
  const points=values.map((value,i)=>[3+94*i/(values.length-1),min===max?17:30-26*(value-min)/(max-min)]);
  const label=english?"Last "+series.length+" readings":"最近 "+series.length+" 次";
  const history=series.map(item=>catRecordDate(item.occurredAt)+" · "+item.value+" "+item.unit).join(", ");
  return <span className={styles.trend} data-measurement-trend>
    <svg viewBox="0 0 100 34" role="img" aria-label={history}>
      <polyline points={points.map(([x,y])=>x+","+y).join(" ")} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round"/>
      {points.map(([cx,cy],index)=><circle key={series[index].id} cx={cx} cy={cy} r={index===points.length-1?2.7:1.9} fill="currentColor"/>)}
    </svg>
    <small>{label} · {min===max?min:min+"–"+max} {series[0].unit}</small>
  </span>;
}
