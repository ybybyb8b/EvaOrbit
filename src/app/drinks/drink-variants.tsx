import {ChoiceSelect} from "@/components/choice-select";
import {DRINK_TEMPERATURES,SUGAR_LEVELS,type DrinkVariant} from "@/lib/types";
import {temperatureLabels} from "@/lib/drink-record-labels";
import styles from "./drink-variants.module.css";

export type VariantDraft=Omit<DrinkVariant,"kcal"|"sugarLevel"|"temperature">&{
  kcal:number|null;sugarLevel:DrinkVariant["sugarLevel"]|"";temperature:DrinkVariant["temperature"]|"";
};
const sugars=["Unsweetened","Light","Half","Less","Regular","Extra"];
const ice=["Regular ice","Less ice","No ice","Room temp","Hot"];
const sources={official:["官方","Official"],package_label:["包装","Package"],manual:["手动","Manual"],estimated:["估算","Estimate"]};
const confidence={low:["低","Low"],medium:["中","Medium"],high:["高","High"]};
const numeric={kcal:["整杯 kcal","Cup kcal"],servingMl:["整杯 ml","Cup ml"],kcalMin:["下限 kcal","Min kcal"],kcalMax:["上限 kcal","Max kcal"]};

export function VariantFields({rows,onChange,english}:{rows:VariantDraft[];onChange:(rows:VariantDraft[])=>void;english:boolean}){
  const lang=Number(english);
  function patch(i:number,next:Partial<VariantDraft>){onChange(rows.map((row,index)=>i===index?{...row,...next}:row));}
  return <div className={styles.list} data-variant-fields>
    {rows.map((row,i)=><div className={styles.row} key={i}>
      <label className="field">{english?"Sugar":"糖度"}<ChoiceSelect presentation="dropdown" aria-label={english?"Sugar":"糖度"} required value={row.sugarLevel} onChange={e=>patch(i,{sugarLevel:e.target.value as VariantDraft["sugarLevel"]})}>
        <option value="">—</option>{SUGAR_LEVELS.map((s,j)=><option key={s} value={s}>{english?sugars[j]:s}</option>)}
      </ChoiceSelect></label>
      <label className="field">{english?"Ice":"冰量"}<ChoiceSelect presentation="dropdown" aria-label={english?"Ice":"冰量"} required value={row.temperature} onChange={e=>patch(i,{temperature:e.target.value as VariantDraft["temperature"]})}>
        <option value="">—</option>{DRINK_TEMPERATURES.map((s,j)=><option key={s} value={s}>{english?ice[j]:temperatureLabels[s]}</option>)}
      </ChoiceSelect></label>
      {(Object.keys(numeric) as (keyof typeof numeric)[]).map(key=><label key={key} className="field">{numeric[key][lang]}
        <input type="number" inputMode="decimal" step="any" required={key==="kcal"} min={key==="servingMl"?0.01:0} max={key==="servingMl"?10000:100000}
          value={row[key]??""} onChange={e=>patch(i,{[key]:e.target.value===""?null:e.target.valueAsNumber})}/>
      </label>)}
      <label className="field">{english?"Source":"来源"}<ChoiceSelect presentation="dropdown" aria-label={english?"Source":"来源"} value={row.dataSource} onChange={e=>patch(i,{dataSource:e.target.value as DrinkVariant["dataSource"]})}>
        {Object.entries(sources).map(([key,label])=><option key={key} value={key}>{label[lang]}</option>)}
      </ChoiceSelect></label>
      <label className="field">{english?"Confidence":"可信度"}<ChoiceSelect presentation="dropdown" aria-label={english?"Confidence":"可信度"} value={row.confidence} onChange={e=>patch(i,{confidence:e.target.value as DrinkVariant["confidence"]})}>
        {Object.entries(confidence).map(([key,label])=><option key={key} value={key}>{label[lang]}</option>)}
      </ChoiceSelect></label>
      <button type="button" className="text-button" data-form-change onClick={()=>onChange(rows.filter((_,j)=>j!==i))}>{english?"Remove":"移除"}</button>
    </div>)}
    <button type="button" className="text-button" data-form-change disabled={rows.length>=30}
      onClick={()=>onChange([...rows,{sugarLevel:"",temperature:"",kcal:null,kcalMin:null,kcalMax:null,servingMl:null,dataSource:"manual",confidence:"low"}])}>
      {english?"+ Sugar & ice variant":"+ 添加糖度与冰量规格"}
    </button>
  </div>;
}

export function VariantPicker({rows,english,selected,choose}:{rows:DrinkVariant[];english:boolean;selected:number;choose:(row:DrinkVariant)=>void}){
  return <div className={styles.list} data-variant-picker>
    {rows.map((row,i)=><button type="button" className={styles.pick} key={i} data-form-change aria-pressed={i===selected} onClick={()=>choose(row)}>
      {english?sugars[SUGAR_LEVELS.indexOf(row.sugarLevel)]:row.sugarLevel} · {english?ice[DRINK_TEMPERATURES.indexOf(row.temperature)]:temperatureLabels[row.temperature]} · {row.kcal} kcal
      <small>{[sources[row.dataSource][Number(english)],row.servingMl&&row.servingMl+" ml",row.kcalMin!=null&&row.kcalMax!=null&&row.kcalMin+"–"+row.kcalMax+" kcal"].filter(Boolean).join(" · ")}</small>
    </button>)}
  </div>;
}
