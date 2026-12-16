"use client";

import { ChoiceSelect } from "@/components/choice-select";
import { useState, useSyncExternalStore } from "react";
import { ErrorNotice } from "./error-notice";
import { showActionToast } from "./action-toast";
import { readDeviceFonts, subscribeDeviceFonts, updateDeviceFonts } from "@/lib/font-runtime";
import { CHINESE_FONTS, ENGLISH_FONTS, parseDeviceFontProfiles, type DeviceThemeFonts, type ChineseFont, type EnglishFont, type FontPair } from "@/lib/font-preferences";
import type { DesignTheme } from "@/lib/theme-runtime";
import styles from "./theme-font-settings.module.css";

const chineseNames: Record<ChineseFont, string> = {
  canger:"仓耳华新体", lxgw:"霞鹜文楷", alimama:"刻宋", ibm:"仓耳玄三", chiron:"昭源环方", zhisong:"霞鹜新致宋＋",
};
const englishNames: Record<EnglishFont, string> = {
  nunito:"Nunito", ibm:"August", polyamine:"Polyamine", cormorant:"Cormorant Garamond",
};
const emptySnapshot = () => null;

export function ThemeFontSettings({ theme, english, defaults }: { theme: DesignTheme; english: boolean; defaults: FontPair }) {
  const raw = useSyncExternalStore(subscribeDeviceFonts, readDeviceFonts, emptySnapshot);
  const profile = parseDeviceFontProfiles(raw)[theme] ?? {};
  const body = { ...defaults, ...profile.body };
  const themeLabel = theme === "spectrum" ? "Spectrum" : "Vintage";
  const [error, setError] = useState<{ theme: DesignTheme; message: string } | null>(null);
  const chineseLabel = english ? "Chinese typeface" : "中文字体";
  const englishLabel = english ? "English typeface" : "英文字体";
  const follow = english ? "Follow theme" : "跟随主题";
  const custom = english ? "Custom" : "自定义";
  const homeLabel = english ? "Greeting & weather" : "问候语与天气";

  function save(next: DeviceThemeFonts) {
    try {
      updateDeviceFonts(theme, next);
      setError(null);
      showActionToast(english ? "Fonts saved on this device" : "字体已保存到本机");
    } catch {
      setError({ theme, message: english ? "Could not save fonts. Try again." : "字体未保存，请重试。" });
    }
  }

  return <section className={styles.panel} aria-label={english ? `${themeLabel} fonts` : `${themeLabel} 字体`}>
    <header className={styles.heading}><h3>{english ? "Theme fonts" : "主题字体"}</h3><span>{themeLabel}</span></header>
    <div className={styles.columns}>
      <div role="group" aria-label={chineseLabel}>
        <p className={styles.label}>{chineseLabel}</p>
        <div className="appearance-option-grid font-options">{CHINESE_FONTS.map(value =>
          <button key={value} type="button" aria-pressed={body.chineseFont === value} className={body.chineseFont === value ? "active" : ""} onClick={() => save({ ...profile, body: { ...profile.body, chineseFont: value } })}>
            <b className={`font-sample font-sample-zh font-${value}`}>{chineseNames[value]}</b>
          </button>
        )}</div>
      </div>
      <div role="group" aria-label={englishLabel}>
        <p className={styles.label}>{englishLabel}</p>
        <div className="appearance-option-grid font-options">{ENGLISH_FONTS.map(value =>
          <button key={value} type="button" aria-pressed={body.englishFont === value} className={body.englishFont === value ? "active" : ""} onClick={() => save({ ...profile, body: { ...profile.body, englishFont: value } })}>
            <b className={`font-sample font-sample-en font-${value}`}>{englishNames[value]}</b>
          </button>
        )}</div>
      </div>
    </div>

    <div className={styles.home}>
      <div className={styles.heading}>
        <h3>{homeLabel}</h3>
        <div className="segmented segmented-control" role="group" aria-label={homeLabel}>
          <button type="button" aria-pressed={!profile.customHome} className={!profile.customHome ? "active" : ""} onClick={() => { if (profile.customHome) save({ ...profile, customHome:false }); }}>{follow}</button>
          <button type="button" aria-pressed={Boolean(profile.customHome)} className={profile.customHome ? "active" : ""} onClick={() => { if (!profile.customHome) save({ ...profile, customHome:true }); }}>{custom}</button>
        </div>
      </div>
      {profile.customHome && <div className={styles.homeFields}>
        <label className="field"><span>{chineseLabel}</span>
          <ChoiceSelect presentation="dropdown" value={profile.home?.chineseFont ?? ""} onChange={event => save({ ...profile, home: { ...profile.home, chineseFont: (event.target.value || undefined) as ChineseFont | undefined } })}>
            <option value="">{follow}</option>
            {CHINESE_FONTS.map(value => <option value={value} key={value}>{chineseNames[value]}</option>)}
          </ChoiceSelect>
        </label>
        <label className="field"><span>{englishLabel}</span>
          <ChoiceSelect presentation="dropdown" value={profile.home?.englishFont ?? ""} onChange={event => save({ ...profile, home: { ...profile.home, englishFont: (event.target.value || undefined) as EnglishFont | undefined } })}>
            <option value="">{follow}</option>
            {ENGLISH_FONTS.map(value => <option value={value} key={value}>{englishNames[value]}</option>)}
          </ChoiceSelect>
        </label>
      </div>}
    </div>
    {error?.theme === theme && <ErrorNotice>{error.message}</ErrorNotice>}
  </section>;
}
