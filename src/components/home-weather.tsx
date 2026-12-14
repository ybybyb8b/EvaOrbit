"use client";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Sun, Moon, Cloud, CloudSun, MoonCloud, CloudRain, CloudFog, Snowflake, Wind } from "reicon-react";
import { FormSheet } from "./form-sheet";
import { useBusinessRequest } from "./business-request-context";
import { readWeather, refreshWeather, requestWeather, weatherAttemptedToday, weatherRefreshPending } from "@/lib/weather-client";
import { weatherLabel, type WeatherToday, type WeatherForecast } from "@/lib/weather";
import { weatherOutfit, type WarmthPreference } from "@/lib/weather-outfit";
import styles from "./home-weather.module.css";

function WeatherIcon({code, size=16}: {code: string; size?: number}) {
  const Icon=code.includes("SNOW")?Snowflake:code.includes("RAIN")?CloudRain:code.includes("HAZE")||code==="FOG"||code==="DUST"||code==="SAND"?CloudFog:code==="WIND"?Wind:code==="CLEAR_DAY"?Sun:code==="CLEAR_NIGHT"?Moon:code==="PARTLY_CLOUDY_DAY"?CloudSun:code==="PARTLY_CLOUDY_NIGHT"?MoonCloud:Cloud;
  return <Icon size={size} aria-hidden="true"/>;
}
function DotWeatherIcon({code}: {code:string}) {
  const pattern=code.includes("SNOW")?["....#....",".#..#..#.","..#.#.#..","...###...","#########","...###...","..#.#.#..",".#..#..#.","....#...."]:
    code.includes("RAIN")?[".........","...###...","..#####..",".#######.","#########",".........","..#..#.#.",".#..#.#..","........."]:
    code.includes("HAZE")||code==="FOG"||code==="DUST"||code==="SAND"?[".........","..#####..",".........","#########",".........",".#######.",".........","..#####..","........."]:
    code==="WIND"?[".....##..","......#..","#######..",".........","########.",".......#.",".#######.",".........","........."]:
    code==="CLEAR_DAY"?["....#....",".#.....#.","...###...","..#####..","#.#####.#","..#####..","...###...",".#.....#.","....#...."]:
    code==="CLEAR_NIGHT"?["...###...","..##.....",".##......",".##......",".##......",".###...#.","..######.","...####..","........."]:
    code.startsWith("PARTLY_CLOUDY")?["..#......","#...#....","..##.....",".####.##.","..#######",".########","#########",".........","........."]:
    [".........","...###...","..#...#..",".##...##.","#.......#","#.......#",".#######.",".........","........."];
  return <svg className="spectrum-weather-icon" viewBox="0 0 27 27" width="32" height="32" aria-hidden="true">{pattern.flatMap((row,y)=>[...row].map((cell,x)=>cell==="#"?<circle key={y*9+x} cx={x*3+1.5} cy={y*3+1.5} r="1" fill="currentColor"/>:null))}</svg>;
}
const degrees=(value: number | null | undefined)=>value==null?"—":`${Math.round(value)}°C`;
export function HomeWeather({cacheScope, english, spectrum=false}: {cacheScope: string; english: boolean; spectrum?: boolean}) {
  const request=useBusinessRequest(),[data,setData]=useState<WeatherToday|null>(null),[forecast,setForecast]=useState<WeatherForecast|null>(null);
  const [open,setOpen]=useState(false),[busy,setBusy]=useState(false),[forecastBusy,setForecastBusy]=useState(false),[error,setError]=useState(""),[forecastError,setForecastError]=useState("");
  const [warmth,setWarmth]=useState<WarmthPreference>("balanced");
  const [section,setSection]=useState<"weather"|"outfit">("weather");
  const [headerTarget,setHeaderTarget]=useState<HTMLElement|null>(null);
  const pagesId=useId(),carouselRef=useRef<HTMLDivElement>(null);
  const mounted=useRef(false),refreshing=useRef(false),forecasting=useRef(false),version=useRef(0);
  const t=(en:string,zh:string)=>english?en:zh;
  useEffect(()=>{
    const mobile=window.matchMedia("(max-width:720px)");
    const update=()=>setHeaderTarget(mobile.matches && document.documentElement.dataset.designTheme !== "spectrum"?document.querySelector<HTMLElement>("[data-home-weather-slot]"):null);
    window.addEventListener("evaorbit:appearance-applied",update);
    const frame=window.requestAnimationFrame(update);
    mobile.addEventListener("change",update);
    return()=>{window.removeEventListener("evaorbit:appearance-applied",update);window.cancelAnimationFrame(frame);mobile.removeEventListener("change",update);};
  },[]);
  const refresh=useCallback(async()=>{
    if(refreshing.current)return;
    refreshing.current=true;version.current++;setBusy(true);setError("");setForecast(null);setForecastError("");
    try { const value=await refreshWeather(cacheScope,request);if(mounted.current)setData(value); }
    catch(reason){if(mounted.current)setError(reason instanceof Error?reason.message:"Weather unavailable / 天气暂不可用");}
    finally {refreshing.current=false;if(mounted.current)setBusy(false);}
  },[cacheScope,request]);
  useEffect(()=>{
    mounted.current=true;
    const first=()=>{if(document.visibilityState!=="hidden"&&(weatherRefreshPending(cacheScope)||!weatherAttemptedToday(cacheScope)))void refresh();};
    const frame=window.requestAnimationFrame(()=>{
      setData(readWeather(cacheScope));
      try {const saved=localStorage.getItem(`eo:weather-warmth:${cacheScope}`);if(saved==="cold"||saved==="balanced"||saved==="hot")setWarmth(saved);}catch{/* Keep the default when device storage is unavailable. */}
      first();
    });
    document.addEventListener("visibilitychange",first);
    return()=>{mounted.current=false;window.cancelAnimationFrame(frame);document.removeEventListener("visibilitychange",first);};
  },[cacheScope,refresh]);
  async function loadForecast(){
    if(!data||forecasting.current||refreshing.current)return;
    forecasting.current=true;setForecastBusy(true);setForecastError("");const generation=version.current;
    try {const result=await requestWeather<WeatherForecast>(request,"forecast",data.position);if(mounted.current&&generation===version.current)setForecast(result);}
    catch(reason){if(mounted.current&&generation===version.current)setForecastError(reason instanceof Error?reason.message:"Forecast unavailable / 预报暂不可用");}
    finally{forecasting.current=false;if(mounted.current)setForecastBusy(false);}
  }
  const day=data?new Intl.DateTimeFormat("en-CA",{timeZone:data.timezone,year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date()):"";
  const range=data?.daily?.temperature.find(value=>value.date.slice(0,10)===day);
  const astro=data?.daily?.astro.find(value=>value.date.slice(0,10)===day);
  const stamp=(value:string)=>new Intl.DateTimeFormat(english?"en":"zh-CN",{month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit",timeZone:data?.timezone}).format(new Date(value));
  const stale=data&&new Intl.DateTimeFormat("en-CA",{timeZone:data.timezone,year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(data.capturedAt))!==day;
  const outfit=data?weatherOutfit(data,warmth,english,range):null;
  function chooseWarmth(value:WarmthPreference){
    setWarmth(value);
    try {localStorage.setItem(`eo:weather-warmth:${cacheScope}`,value);}catch{/* Preference still works for the current visit. */}
  }
  function selectSection(value:"weather"|"outfit"){
    setSection(value);
    const carousel=carouselRef.current;
    carousel?.scrollTo({left:value==="weather"?0:carousel.clientWidth});
  }
  const trigger=<button type="button" className={styles.trigger} data-home-weather-trigger onClick={()=>{setSection("weather");setOpen(true);void refresh();}} aria-haspopup="dialog" aria-label={t("Open weather and refresh","打开天气并刷新")} aria-busy={busy}>
      {!spectrum ? <WeatherIcon code={data?.realtime.skycon??"CLOUDY"} size={20}/> : !data ? <DotWeatherIcon code="CLOUDY"/> : null}
      {spectrum && data ? <span className="spectrum-weather-reading"><span className="spectrum-weather-main"><DotWeatherIcon code={data.realtime.skycon}/><strong>{degrees(data.realtime.temperature)}</strong></span><small>{weatherLabel(data.realtime.skycon,english)}{data.realtime.apparent_temperature!=null?` · ${t("Feels ","体感 ")}${degrees(data.realtime.apparent_temperature)}`:""}</small></span> : <span>{data?`${weatherLabel(data.realtime.skycon,english)} ${range?`${Math.round(range.min)}～${Math.round(range.max)}°C`:degrees(data.realtime.temperature)}`:busy?t("Locating · loading weather…","定位并获取天气…"):t("Tap for local weather","点击获取当地天气")}</span>}
      {data&&(error||stale)&&<span className={styles.cached}>{t("cached","缓存")}</span>}
    </button>;
  return <>
    {headerTarget?<><span className={styles.headerAnchor} data-weather-in-header aria-hidden="true"/>{createPortal(trigger,headerTarget)}</>:trigger}
    {open&&<FormSheet className={`centered-modal ${styles.sheet}`} title={t("Local weather","当地天气")} dirty={false} onClose={()=>setOpen(false)}>
      <div className={styles.content}>
        <div className={styles.carousel} ref={carouselRef} role="region" aria-roledescription={t("carousel","轮播")} aria-label={t("Weather and outfit","天气与穿搭")} tabIndex={0} onScroll={event=>{
          const element=event.currentTarget;
          setSection(Math.round(element.scrollLeft/element.clientWidth)===0?"weather":"outfit");
        }} onKeyDown={event=>{
          if(event.target!==event.currentTarget)return;
          if(!["ArrowLeft","ArrowRight","Home","End"].includes(event.key))return;
          event.preventDefault();
          selectSection(event.key==="Home"||event.key==="ArrowLeft"?"weather":"outfit");
        }}>
        <div className={styles.page} id={`${pagesId}-weather`} role="group" aria-label={t("Weather","天气")} aria-roledescription={t("slide","分页")} aria-hidden={section!=="weather"}><div className={styles.weatherColumn} inert={section!=="weather"}>
        <div className={styles.status} role="status">{busy?t("Updating your location and weather…","正在更新位置与天气…"):data?`${t("Updated","更新于")} ${stamp(data.capturedAt)}`:t("Weather uses your current location.","天气将使用你的当前位置。")}</div>
        {error&&<p className={styles.error} role="alert">{error}</p>}
        {data&&<>
          <div className={styles.summary}><WeatherIcon code={data.realtime.skycon} size={32}/><div><strong>{degrees(data.realtime.temperature)}</strong><span>{weatherLabel(data.realtime.skycon,english)}{range?` · ${Math.round(range.min)}～${Math.round(range.max)}°C`:""}</span></div></div>
          <p className={styles.status}>{t("Weather at","天气位置")} {data.position.latitude.toFixed(3)}, {data.position.longitude.toFixed(3)}{stale?` · ${t("Previous weather","上次天气")}`:""}</p>
          <dl className={styles.metrics}>
            <div><dt>{t("Feels like","体感")}</dt><dd>{degrees(data.realtime.apparent_temperature)}</dd></div>
            <div><dt>{t("Humidity","湿度")}</dt><dd>{data.realtime.humidity==null?"—":`${Math.round(data.realtime.humidity*100)}%`}</dd></div>
            <div><dt>{t("Wind","风速／风向")}</dt><dd>{data.realtime.wind?`${data.realtime.wind.speed.toFixed(1)} km/h · ${Math.round(data.realtime.wind.direction)}°`:"—"}</dd></div>
            <div><dt>{t("Air quality · AQI","空气质量 · AQI")}</dt><dd>{data.realtime.air_quality?.aqi?.chn??"—"}</dd></div>
            <div><dt>PM2.5</dt><dd>{data.realtime.air_quality?.pm25==null?"—":`${data.realtime.air_quality.pm25} μg/m³`}</dd></div>
            <div><dt>{t("Rain intensity","降水强度")}</dt><dd>{data.realtime.precipitation?.local?.intensity==null?"—":`${data.realtime.precipitation.local.intensity} mm/h`}</dd></div>
            {astro&&<><div><dt>{t("Sunrise","日出")}</dt><dd>{astro.sunrise.time}</dd></div><div><dt>{t("Sunset","日落")}</dt><dd>{astro.sunset.time}</dd></div></>}
          </dl>
          {data.dailyUnavailable&&<p className={styles.status}>{t("Today's range is unavailable. Current weather is shown.","当天温度范围暂不可用，当前显示实况。")}</p>}
        </>}
        <div className={styles.actions}><button type="button" className="button secondary" disabled={busy||forecastBusy} onClick={()=>void refresh()}>{t("Refresh weather","刷新天气")}</button><button type="button" className="button primary" disabled={!data||busy||forecastBusy} onClick={()=>void loadForecast()}>{forecastBusy?t("Loading forecast…","正在请求预报…"):forecast?t("Refresh forecast","刷新天气预报"):t("Request forecast","请求天气预报")}</button></div>
        {forecastError&&<p className={styles.error} role="alert">{forecastError}</p>}
        {forecast&&<ForecastView forecast={forecast} english={english} timezone={data?.timezone} stamp={stamp}/>}
        </div></div>
        <section className={styles.page} id={`${pagesId}-outfit`} role="group" aria-label={t("Outfit","穿搭")} aria-roledescription={t("slide","分页")} aria-hidden={section!=="outfit"}><div className={styles.outfit} inert={section!=="outfit"}>
          <div className={styles.outfitHeading}><h3>{t("What to wear","推荐穿搭")}</h3><span>{t("For you","按体感调整")}</span></div>
          <div className="choice-select"><div className={`choice-capsules ${styles.warmth}`} role="group" aria-label={t("Temperature preference","冷热偏好")}>
            {([['cold','Feel cold','怕冷'],['balanced','Balanced','适中'],['hot','Feel warm','怕热']] as const).map(([value,en,zh])=><button key={value} type="button" aria-pressed={warmth===value} onClick={()=>chooseWarmth(value)}>{t(en,zh)}</button>)}
          </div></div>
          {outfit?<>
            <div className={styles.outfitIntro}><p className={styles.outfitSummary}>{outfit.summary}</p><p className={styles.status}>{outfit.basis}{stale?` · ${t("Cached weather","缓存天气")}`:""}</p></div>
            <dl className={styles.outfitList}>{outfit.items.map(item=><div key={item.key}><dt>{item.label}</dt><dd>{item.text}</dd></div>)}</dl>
            <div className={styles.outfitNotes}><h4>{t("Adjust for your outing","出行调整")}</h4>{outfit.notes.map(note=><p key={note}>{note}</p>)}</div>
          </>:<p className={styles.status}>{t("Suggestions appear once local weather is available.","获取当地天气后，会自动生成穿搭建议。")}</p>}
        </div></section>
        </div>
        <div className={styles.footer}>
        <p className={styles.source}>{section==="weather"?t("Weather by Caiyun · Forecast loads only on request","彩云天气 · 未来预报仅在点击后请求"):t("Based on available weather · Adjust for your comfort","参考已获取天气 · 请按实际体感增减衣物")}</p>
        <div className={styles.dots} role="group" aria-label={t("Choose page","选择分页")}>
          {([['weather','Show weather','显示天气'],['outfit','Show outfit','显示穿搭']] as const).map(([value,en,zh])=><button key={value} type="button" aria-label={t(en,zh)} aria-current={section===value?"true":undefined} aria-controls={`${pagesId}-${value}`} onClick={()=>selectSection(value)}><span aria-hidden="true"/></button>)}
        </div>
        </div>
      </div>
    </FormSheet>}
  </>;
}

function ForecastView({forecast,english,timezone,stamp}:{forecast:WeatherForecast;english:boolean;timezone?:string;stamp:(value:string)=>string}){
  const t=(en:string,zh:string)=>english?en:zh;
  return <section className={styles.forecast} aria-label={t("Forecast","天气预报")}>
          <h3>{t("Next 24 hours","未来 24 小时")}</h3><div className={styles.hours} tabIndex={0}>
            {forecast.hourly.temperature.map(hour=><div key={hour.datetime}><time dateTime={hour.datetime}>{new Intl.DateTimeFormat(english?"en":"zh-CN",{hour:"2-digit",hourCycle:"h23",timeZone:timezone}).format(new Date(hour.datetime))}</time><WeatherIcon code={forecast.hourly.skycon.find(s=>s.datetime===hour.datetime)?.value??"CLOUDY"}/><span>{degrees(hour.value)}</span></div>)}
          </div>
          <h3>{t("Daily forecast","未来天气")}</h3><div className={styles.days}>{forecast.daily.temperature.map(day=><div key={day.date}><time dateTime={day.date}>{day.date.slice(5,10)}</time><span><WeatherIcon code={forecast.daily.skycon.find(s=>s.date===day.date)?.value??"CLOUDY"}/>{weatherLabel(forecast.daily.skycon.find(s=>s.date===day.date)?.value??"CLOUDY",english)}</span><span>{Math.round(day.min)}～{Math.round(day.max)}°C</span></div>)}</div>
          <p className={styles.status}>{t("Forecast updated","预报更新于")} {stamp(forecast.capturedAt)}</p>
        </section>;
}
