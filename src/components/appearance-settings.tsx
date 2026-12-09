"use client";
import { Disclosure } from "./disclosure";
import { SettingsSection } from "./settings-detail";
import { readDesignTheme, saveDesignTheme, subscribeDesignTheme } from "@/lib/theme-runtime";
import { useState, useSyncExternalStore } from "react";
import { ErrorNotice } from "@/components/error-notice";
import { ToastNotice } from "@/components/action-toast";
import { useLocale } from "@/components/locale-controller";
import { type AppearancePreferences } from "@/lib/appearance-preferences";
import { APPEARANCE_MODES, VINTAGE_COLORWAYS } from "@/lib/theme";
import { UI_LANGUAGES } from "@/lib/locale";
import { CHINESE_FONTS, ENGLISH_FONTS } from "@/lib/font-preferences";
import { useFloatingBallPreference } from "./floating-ball-preference";

export function AppearanceSettings({ localOnly = false }: { localOnly?: boolean }) {
  const { english, language, appearanceMode, vintageColorway, chineseFont, englishFont, loadFailed, setPreferences } = useLocale();
  const designTheme = useSyncExternalStore(subscribeDesignTheme, readDesignTheme, () => "vintage");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const { visible, setVisible } = useFloatingBallPreference();
  const visibleError = error || (loadFailed ? english ? "Could not load appearance settings. Your local settings are retained." : "读取主题设置失败，已保留本机设置。" : "");
  async function save(change: Partial<AppearancePreferences>) {
    const next = { appearanceMode, vintageColorway, uiLanguage: language, chineseFont, englishFont, ...change };
    const nextEnglish = next.uiLanguage === "en";
    setSaving(true); setNotice(""); setError("");
    try {
      setPreferences(next);
      if (localOnly || Object.keys(change).every(key => key === "vintageColorway")) { setNotice(nextEnglish ? "Appearance saved on this device." : "外观已保存到本机。"); return; }
      const response = await fetch("/api/preferences/appearance", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(next) });
      if (!response.ok) throw new Error(nextEnglish ? "Could not save appearance settings" : "保存主题设置失败");
      setNotice(nextEnglish ? "Appearance updated." : "外观已经更新。");
    } catch (reason) { setError(reason instanceof Error ? reason.message : nextEnglish ? "Could not save appearance settings" : "保存主题设置失败"); }
    finally { setSaving(false); }
  }
  return <section className="appearance-theme-settings settings-appearance">
    <SettingsSection title={english ? "Display" : "显示"} description={localOnly ? (english ? "Saved on this device." : "保存在本机。") : (english ? "Colorway and floating ball are local; other settings sync." : "配色、悬浮球仅本机；其余外观随账号保存。")}>
    <div className="appearance-setting-group">
      <strong>{english ? "Theme on this device" : "本机主题"}</strong>
      <div className="appearance-option-grid">{(["vintage", "spectrum"] as const).map(value =>
        <button key={value} type="button" className={designTheme === value ? "active" : ""} aria-pressed={designTheme === value} onClick={() => {
          try { saveDesignTheme(value); setError(""); }
          catch { setError(english ? "Could not save the theme on this device." : "无法在本机保存主题。"); }
        }}>{value === "vintage" ? "Vintage" : "Spectrum · 光谱"}</button>
      )}</div>
    </div>
    <div className="appearance-setting-group">
      <div className="appearance-option-grid">{APPEARANCE_MODES.map(value => <button type="button" key={value} className={appearanceMode === value ? "active" : ""} aria-pressed={appearanceMode === value} disabled={saving} onClick={() => void save({ appearanceMode: value })}><span className={`appearance-mode-preview ${value}`} aria-hidden="true"><i /><i /></span><b>{english ? ({ light: "Light", dark: "Dark", system: "System" } as const)[value] : ({ light: "浅色", dark: "深色", system: "跟随系统" } as const)[value]}</b><small className="sr-only">{english ? ({ light: "Always use the light appearance", dark: "Use a neutral dark appearance", system: "Match the device appearance" } as const)[value] : ({ light: "始终使用明亮界面", dark: "使用中性黑灰背景", system: "随设备外观自动切换" } as const)[value]}</small></button>)}</div>
    </div>
    </SettingsSection>
    {designTheme === "vintage" && <Disclosure className="settings-help" title={english ? "Colorway" : "界面配色"} description={vintageColorway === "oat-plum" ? "Oat & Plum" : "Mauve & Ivory"}>
    <div className="appearance-setting-group">
      <div className="appearance-option-grid colorway-options">{VINTAGE_COLORWAYS.map(value => <button type="button" key={value} className={vintageColorway === value ? "active" : ""} aria-pressed={vintageColorway === value} disabled={saving} onClick={() => void save({ vintageColorway: value })}><span className="appearance-colorway-preview" data-colorway={value} aria-hidden="true"><i/><i/><i/><i/><i/></span><b>{value === "oat-plum" ? "Oat & Plum" : "Mauve & Ivory"}</b><small className="sr-only">{english ? "Saved on this device" : "保存到本机"}</small></button>)}</div>
    </div>
    </Disclosure>}
    <Disclosure className="settings-help" title={english ? "Language & type" : "语言与字体"} description={language === "en" ? "English" : "中文"}>
    <p className="muted">{english ? "Font choices are independent of interface language." : "中英文字体独立于界面语言。"}</p>
    <div className="appearance-setting-group">
      <strong>{english ? "Language" : "界面语言"}</strong>
      <div className="appearance-option-grid language-options">{UI_LANGUAGES.map(uiLanguage => <button type="button" key={uiLanguage} aria-pressed={language === uiLanguage} className={language === uiLanguage ? "active" : ""} disabled={saving} onClick={() => void save({ uiLanguage })}><b>{uiLanguage === "en" ? "English" : "中文"}</b><small className="sr-only">{uiLanguage === "en" ? "English interface" : "中文界面"}</small></button>)}</div>
    </div>
    <div className="appearance-setting-group">
      <strong>{english ? "Chinese typeface" : "中文字体"}</strong>
      <div className="appearance-option-grid font-options">{CHINESE_FONTS.map(value => <button type="button" key={value} className={chineseFont === value ? "active" : ""} aria-pressed={chineseFont === value} disabled={saving} onClick={() => void save({ chineseFont: value })}><b className={`font-sample font-sample-zh font-${value}`}>{({ canger: "仓耳华新体", lxgw: "霞鹜文楷", alimama: "刻宋", ibm: "仓耳玄三", chiron: "昭源环方", zhisong: "霞鹜新致宋＋" } as const)[value]}</b><small className="sr-only">{english ? "Chinese text in any interface" : "所有界面中的中文"}</small></button>)}</div>
    </div>
    <div className="appearance-setting-group">
      <strong>{english ? "English typeface" : "英文字体"}</strong>
      <div className="appearance-option-grid font-options">{ENGLISH_FONTS.map(value => <button type="button" key={value} className={englishFont === value ? "active" : ""} aria-pressed={englishFont === value} disabled={saving} onClick={() => void save({ englishFont: value })}><b className={`font-sample font-sample-en font-${value}`}>{({ zen: "ZEN Serif", ibm: "August", polyamine: "Polyamine", cormorant: "Cormorant Garamond" } as const)[value]}</b><small className="sr-only">{english ? "English text in any interface" : "所有界面中的英文"}</small></button>)}</div>
    </div>
    </Disclosure>
    <Disclosure className="settings-help" title={english ? "Font licenses & original IPA font" : "字体许可与 IPA 原始字体"}>
      <p>Chiron GoRound TC · 昭源环方 © Adobe / Tamcy · <a href="/licenses/chiron-goround-OFL.txt" target="_blank" rel="noreferrer">SIL Open Font License 1.1</a> · <a href="https://github.com/chiron-fonts/chiron-go-round-tc/tree/v1.000" target="_blank" rel="noreferrer">{english ? "Source" : "来源"}</a></p>
      <p>LXGW Neo ZhiSong Plus · 霞鹜新致宋＋ © LXGW / IPA · <a href="/licenses/lxgw-neo-zhisong-IPA.txt" target="_blank" rel="noreferrer">IPA Font License 1.0</a> · <a href="https://github.com/lxgw/LxgwNeoZhiSong/releases/tag/v1.066" target="_blank" rel="noreferrer">{english ? "Font and source" : "字体与源文件"}</a></p>
      <p>{english ? "You may replace Neo ZhiSong with the original IPAmj Mincho. Download the original font from the IPA page below. In the EvaOrbit source, replace src/app/fonts/lxgw-neo-zhisong-plus.ttf with that TTF (retain the filename), then rebuild Web or rebuild and re-sign the Native Host using the existing installation process. Keep the IPA license with the font. No records or preferences need to be cleared." : "可自愿将新致宋替换为原始 IPAmj 明朝字体。从下方 IPA 页面下载原版，在 EvaOrbit 源码中以原版 TTF 替换 src/app/fonts/lxgw-neo-zhisong-plus.ttf（保留文件名），重新构建 Web；本地壳则按原安装流程重新构建、签名并覆盖安装。保留 IPA 许可证，无需清空记录或偏好。"}</p>
      <p><a href="https://moji.or.jp/mojikiban/font/" target="_blank" rel="noreferrer">{english ? "IPA original font download" : "IPA 原始字体下载"}</a></p>
    </Disclosure>
    <SettingsSection title={english ? "Quick access" : "快捷入口"}>
    <div className="appearance-setting-group">
      <label className="appearance-floating-toggle" htmlFor="show-floating-ball"><input id="show-floating-ball" role="switch" className="toggle-switch" type="checkbox" checked={visible} aria-describedby="floating-ball-description" onChange={event => {
        setError(""); setNotice("");
        try { setVisible(event.target.checked); setNotice(english ? "Saved on this device." : "已保存到本机。"); }
        catch { setError(english ? "Could not save. Allow browser storage and try again." : "无法保存，请允许浏览器存储后重试。"); }
      }} /><strong>{english ? "Show floating ball" : "显示悬浮球"}</strong></label>
      <p id="floating-ball-description" className="sr-only">{english ? "Show the Parlor shortcut and activity ball on this device. When hidden, conversations keep running and Parlor remains available in navigation." : "在本机显示 Parlor 快捷入口及活动悬浮球。隐藏后会话继续运行，仍可从导航进入 Parlor。"}</p>
      <p className="muted" aria-hidden="true">{english ? "Hidden on this device; chats keep running." : "仅本机隐藏，对话继续运行。"}</p>
    </div>
    </SettingsSection>
    {visibleError && <ErrorNotice>{visibleError}</ErrorNotice>}{notice && <ToastNotice message={notice} onShown={() => setNotice("")} />}
  </section>;
}
