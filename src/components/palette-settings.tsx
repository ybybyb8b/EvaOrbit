"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { contrast, hex, importPalette, paletteGroups, paletteTemplate, type Palette } from "@/lib/palette";
import { currentPaletteTheme, launchBase, launchColors } from "@/lib/launch-palette";
import { useLocale } from "./locale-controller";
import { Icon } from "./icons";
import { HomeDatePill } from "./home-date-pill";
import { VintageNavGlass } from "./vintage-nav-glass";
import navigation from "./bottom-navigation.module.css";
import vintage from "@/app/home-vintage.module.css";
import calendar from "@/app/home-calendar-timeline.module.css";
import health from "@/app/health/health-overview.module.css";
import styles from "./palette-settings.module.css";

type Mode = "light" | "dark";
type API = NonNullable<Window["evaPalette"]>;
function subscribe(notify: () => void) {
  window.addEventListener("evaorbit:appearance-applied", notify);
  return () => window.removeEventListener("evaorbit:appearance-applied", notify);
}
function useScope() {
  return useSyncExternalStore(subscribe, () => {
    return currentPaletteTheme() + "/" + document.documentElement.dataset.mode;
  }, () => "");
}

export function ThemeSwatches({ theme }: {theme:string}) {
  const scope = useScope();
  const mode = scope.endsWith("/dark") ? "dark" : "light";
  if (!scope || !window.evaPalette) return <span className={styles.swatches}/>;
  return <Swatches key={theme+mode} api={window.evaPalette} theme={theme} mode={mode}/>;
}

function Swatches({ api, theme, mode }: {api:API;theme:string;mode:Mode}) {
  const [colors] = useState(() => ({...api.defaults(mode,theme),...api.read(mode,theme)}));
  return <span aria-hidden="true" className={styles.swatches}>
    {["canvas","card","tint","accent","text"].map(key=><i key={key} style={{background:colors[key]}}/>)}
  </span>;
}

export function PaletteSettings({ english,onOpen }: { english:boolean;onOpen:()=>void }) {
  const scope = useScope();
  return <button type="button" className={styles.entry} onClick={onOpen}>
    <span>{english ? "Custom colors" : "自定义配色"}</span>
    <ThemeSwatches theme={scope.split("/")[0]} /><Icon name="chevronDown"/>
  </button>;
}

export function PaletteEditor({embedded=false}:{embedded?:boolean}) {
  const {english} = useLocale();
  const current = useScope();
  const [editing,setEditing] = useState<Mode>();
  const page = useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const viewport = window.visualViewport;
    if (!viewport || embedded) return;
    const place = () => {
      const inset = Math.max(0,window.innerHeight-viewport.height-viewport.offsetTop);
      page.current?.style.setProperty("--keyboard-inset",inset+"px");
    };
    place();
    viewport.addEventListener("resize",place);
    viewport.addEventListener("scroll",place);
    return ()=>{viewport.removeEventListener("resize",place);viewport.removeEventListener("scroll",place);};
  },[embedded,current]);
  if (!current) return null;
  const api = window.evaPalette;
  if (!api) return <p>{english ? "Reload to try again." : "请刷新后再试。"}</p>;
  const theme = current.split("/")[0];
  const mode = editing ?? (current.endsWith("/dark") ? "dark" : "light");
  return <div ref={page} className={styles.page} data-embedded={embedded}>
    <div className={styles.mode}>
      <strong>{theme === "spectrum" ? "Spectrum" : theme === "rose-garden" ? (english ? "Rose Garden" : "玫瑰花园") : "Vintage"}</strong>
      <div className="appearance-modes" role="group" aria-label={english?"Editing mode":"编辑模式"}>
        {(["light","dark"] as const).map(value=><button key={value} type="button" aria-pressed={value===mode} onClick={()=>setEditing(value)}>
          {value==="light" ? english?"Light":"浅色" : english?"Dark":"深色"}
        </button>)}
      </div>
    </div>
    <Editor key={theme+mode} {...{theme,mode,api,english}}/>
  </div>;
}

function PalettePreview({ english,theme,mode,colors,draft,api }: {
  english:boolean; theme:string; mode:Mode; colors:Palette; draft:Palette; api:API;
}) {
  const spectrum = theme === "spectrum";
  const dark = mode === "dark";
  const variables = api.variables?.(draft);
  return <div className={`${styles.preview} ${vintage.vintage}`} inert aria-hidden="true"
    data-launch-sample={theme} data-mode={mode} style={{...variables,colorScheme:mode}}>
    <div className={styles.head}>
      <strong>EvaOrbit</strong>
      <b style={{background:colors.accent,color:colors.ink}}>＋ {english ? "Log" : "记录"}</b>
    </div>
    <div className={`${calendar.capsules} home-calendar`}>
      <div className="home-calendar-grid">
        {[12,13,14,15,16,17,18].map((day,index)=>
          <button key={day} type="button" tabIndex={-1} data-before-today={index<2} className={index===2?"selected":""}>
            <HomeDatePill english={english} weekday={index} day={day} hasRecord={index===1}/>
          </button>)}
      </div>
    </div>
    <div className={styles.health}>{["sleep","weight","training","cycle"].map((k,i)=>{
      const label = (english?["Sleep","Weight","Training","Cycle"]:["睡眠","体重","训练","周期"])[i];
      if (dark && theme === "rose-garden" && !draft[k]) {
        return <span key={k} className={`${health.gardenSample} ${health[k]}`}>{label}</span>;
      }
      const background = dark && theme === "vintage" && !draft[k]
        ? `color-mix(in srgb,color-mix(in srgb,var(--health-shortcut-accent) ${i<2?65:60}%,${colors[k]}) var(--health-shortcut-mix),var(--health-shortcut-base))`
        : colors[k];
      return <span key={k} style={{background}}>{label}</span>;
    })}</div>
    <div className={styles.sample}>
      {english ? "Reminders" : "提醒"}<i style={{background:colors.switchOn}}><i style={{background:colors.thumb}}/></i>
    </div>
    <div className={`${styles.nav} ${spectrum ? styles.spectrum : navigation.glassPreview}`}>
      {!spectrum && <VintageNavGlass/>}
      <span style={spectrum ? {color:draft.navActive || (dark?"#f2f2f2":"#34383d"),background:draft.navSelection || (dark?"var(--surface-tint)":"#f7f8f7")} : undefined}>
        <Icon name="home" variant="nav"/>{english ? "Home" : "首页"}
      </span>
      <b style={spectrum ? {background:draft.log || (dark?"#dedede":"#30343a"),color:draft.ink || (dark?"#292929":"#fff")} : undefined}>
        <Icon name="plus"/>
      </b>
      <span style={spectrum ? {color:draft.navText || (dark?"#c4c4c4":"#596169")} : undefined}>
        <Icon name="settings" variant="nav"/>{english ? "Settings" : "设置"}
      </span>
    </div>
  </div>;
}

type Work = { draft:Palette; code:string; invalid:Palette };
function differs(a:Palette,b:Palette) {
  return Object.keys({...a,...b}).some(key=>a[key]!==b[key]);
}
function restore(key:string,scope:string,saved:Palette):Work {
  try {
    const data = JSON.parse(sessionStorage.getItem(key) || "null");
    if (data?.saved && !differs(data.saved,saved) && typeof data.code==="string" && data.invalid && typeof data.invalid==="object") {
      const draft = importPalette(JSON.stringify({format:"evaorbit.palette.v1",scope,colors:data.draft}),scope,{});
      return {draft,code:data.code,invalid:data.invalid};
    }
  } catch { /* A stale session must not prevent editing. */ }
  return {draft:saved,code:"",invalid:{}};
}

function Editor({theme,mode,api,english}:{theme:string;mode:Mode;api:API;english:boolean}) {
  const scope = theme+"/"+mode;
  const key = "evaorbit.colorDraft.v1."+scope;
  const [saved,setSaved] = useState(()=>api.read(mode));
  const [work,setWork] = useState(()=>restore(key,scope,saved));
  const {draft,code,invalid} = work;
  const [message,setMessage] = useState("");
  const [output,setOutput] = useState("");
  const [defaults] = useState(()=>api.defaults(mode,theme));
  const [base] = useState(()=>launchBase(theme,mode));
  const template = paletteTemplate(scope,defaults);
  const launch = launchColors(base,draft);
  const colors:Palette = {...template,...draft,...launch};
  const t = (zh:string,en:string)=>english?en:zh;
  const advanced = paletteGroups(scope).filter(group => !("accent" in group[2]));
  const changed = (next:Palette)=>differs(saved,next);
  const dirty = changed(draft);
  const pending = Boolean(code.trim());
  const invalidHex = Object.keys(invalid).length>0;
  const unreadable = ["canvas","card","soft"].some(k=>contrast(colors.text,colors[k])<3);
  const low = [["text","canvas"],["text","card"],["muted","card"],["ink","accent"],["ink","hover"],
    ["launchText","launchBackground"],["launchMuted","launchBackground"],["launchInk","launchButton"],
    ...["sleep","weight","training","cycle"].filter(k=>draft[k]).map(k=>["text",k])]
    .some(([a,b])=>contrast(colors[a],colors[b])<4.5);

  function update(next:Work,notice="") {
    setWork(next);
    setMessage(notice);
    setOutput("");
    try {
      if (changed(next.draft)||next.code||Object.keys(next.invalid).length) sessionStorage.setItem(key,JSON.stringify({...next,saved}));
      else sessionStorage.removeItem(key);
    } catch { setMessage(t("仅在本页保留草稿。","Draft available on this page only.")); }
  }
  function apply() {
    try {
      if (currentPaletteTheme()!==theme || changed(api.read(mode))) {
        setMessage(t("配色已在其他页面更改，请重新打开。","Colors changed elsewhere. Reopen the editor."));return;
      }
      api.save(draft,mode);
      setSaved(draft);
      setOutput("");
      setMessage(t(mode==="light"?"浅色配色已保存":"深色配色已保存",mode==="light"?"Light colors saved":"Dark colors saved"));
      try {sessionStorage.removeItem(key);} catch { /* Saved state takes precedence. */ }
    } catch {setMessage(t("保存失败，请允许本机存储后重试。","Allow device storage and retry."));}
  }
  async function copy(value:object) {
    const json=JSON.stringify(value,null,2);
    setOutput(json);
    try {await navigator.clipboard.writeText(json);setMessage(t("代码已复制","Code copied"));}
    catch {setMessage(t("请从导出框复制代码","Copy from the export field"));}
  }
  function field(name:string,label:string) {
    const color=hex(colors[name]);
    function change(value?:string,typing=false) {
      const next={...draft}, errors={...invalid};
      delete errors[name];
      if(value===undefined) delete next[name];
      else if(hex(value) && !(typing && value.length===4)) next[name]=hex(value);
      else errors[name]=value;
      update({...work,draft:next,invalid:errors});
    }
    return <div className={styles.row} key={name}>
      <label><input type="color" value={color} onChange={e=>change(e.target.value)}/>{label}</label>
      <input type="text" aria-label={label+t("色号"," hex")} aria-invalid={name in invalid} autoComplete="off" spellCheck={false}
        value={invalid[name]??color} onFocus={e=>e.target.select()} onChange={e=>change(e.target.value.trim(),true)}
        onBlur={()=>{if (name in invalid && hex(invalid[name])) change(invalid[name]);}}/>
      <button type="button" aria-label={t("恢复","Reset ")+label} disabled={!draft[name]&&!(name in invalid)}
        onClick={()=>change()}>{t("恢复","Reset")}</button>
    </div>;
  }
  const blocked=invalidHex || pending || unreadable;
  const hint=invalidHex?t("请补全色号，比如 #52796F","Enter a valid hex color, e.g. #52796F")
    :pending?t("请先预览或清空导入代码","Preview or clear the import first")
    :unreadable?t("正文与底色对比度需达到 3:1","Increase text contrast to 3:1")
    :dirty&&low?t("部分文字对比度偏低","Some text has low contrast"):"";
  return <div className={styles.work}>
    <div className={styles.editor}>
    <div className={styles.left}>
      <PalettePreview {...{english,theme,mode,colors,draft,api}} />
      <div className={styles.panel}>
        {field("accent",t("主色","Accent"))}
        <button type="button" className={styles.generate} disabled={invalidHex||pending}
          onClick={()=>update({...work,draft:importPalette(colors.accent,scope,draft)},t("已生成预览","Preview ready"))}>{t("用主色生成整套配色","Generate from accent")}</button>
      </div>
    </div>
    <div className={styles.right}>
      <h2>{t("高级配色","Fine-tune colors")}</h2>
      <div className={styles.panel}>
      {advanced.map(([zh,en,fields])=>{
        const keys=Object.keys(fields);
        const count=keys.filter(k=>draft[k]).length;
        return <details key={en}>
          <summary>{t(zh,en)}{count>0&&<small>{count} {t("项修改","edited")}</small>}
            <span>{keys.slice(0,4).map(k=><i key={k} style={{background:colors[k]}}/>)}</span></summary>
      {"launchOrbit" in fields && <div className={styles.launch} style={{background:launch.launchBackground,color:launch.launchText}}>
        <svg viewBox="0 0 180 88" aria-hidden="true">
          <g stroke={launch.launchOrbit} fill="none">
            <ellipse cx="90" cy="44" rx="74" ry="23" transform="rotate(-14 90 44)" />
            <ellipse cx="90" cy="44" rx="68" ry="32" transform="rotate(14 90 44)" />
          </g>
          <circle cx="162" cy="26" r="5" fill={launch.launchPlanet} />
          <path d="M30 14l2 5 5 2-5 2-2 5-2-5-5-2 5-2Z" fill={draft.launchStars || launch.launchPlanet} />
          <path d="M148 60l2 4 4 2-4 2-2 4-2-4-4-2 4-2Z" fill={launch.launchStars} />
        </svg>
        <strong>EvaOrbit</strong>
      </div>}

          {Object.entries(fields).map(([name,labels])=>field(name,labels[english?1:0]))}
        </details>;
      })}
      </div>
      <h2>{t("主题管理","Manage colors")}</h2>
      <div className={styles.panel}>
        <details>
          <summary>{t("导入配色","Import colors")}{pending&&<small>{t("待预览","Pending")}</small>}</summary>
          <textarea aria-label={t("配色代码","Palette code")} value={code} spellCheck={false} maxLength={8192}
            placeholder={t('粘贴色号、JSON 或备份','Paste a hex color, JSON or backup')} onChange={e=>update({...work,code:e.target.value})}/>
          <div className={styles.tools}>
            <button type="button" onClick={()=>update({...work,code:""})}>{t("清空","Clear")}</button>
            <button type="button" disabled={!pending} onClick={()=>{
              try {update({draft:importPalette(code,scope,draft),invalid:{},code:""},t("已导入预览","Import preview ready"));}
              catch {setMessage(t("请检查主题、模式、字段和色号","Check theme, mode, fields and colors"));}
            }}>{t("导入预览","Preview code")}</button>
          </div>
        </details>
        <details>
          <summary>{t("导出与备份","Export & backup")}</summary>
          <div className={styles.tools}>
            <button type="button" onClick={()=>void copy({...template,...draft})}>{t("复制编辑模板","Copy template")}</button>
            <button type="button" onClick={()=>void copy({format:"evaorbit.palette.v1",scope,colors:saved})}>{t("备份已保存配色","Back up saved colors")}</button>
          </div>
          {output&&<textarea readOnly value={output} onFocus={e=>e.target.select()} aria-label={t("导出代码","Export code")}/>}
        </details>
        <button type="button" className={styles.reset} onClick={()=>update({draft:{},code:"",invalid:{}},t("已预览默认色","Default colors previewed"))}>{t("恢复本模式默认色","Restore mode defaults")}</button>
      </div>
    </div>
    </div>
    <div className={styles.actions} hidden={!dirty&&!pending&&!invalidHex&&!message}>
      <span role="status">{(unreadable||invalidHex?hint:message||hint)||t("未保存","Unsaved")}</span>
      <button type="button" disabled={!dirty&&!invalidHex&&!pending} onClick={()=>update({draft:saved,code:"",invalid:{}})}>{t("取消","Cancel")}</button>
      <button type="button" disabled={!dirty||blocked} onClick={apply}>{t("应用","Apply")}</button>
    </div>
  </div>;
}
