import { DEFAULT_CHINESE_FONT, DEFAULT_ENGLISH_FONT, normalizeChineseFont, normalizeEnglishFont, parseDeviceFontProfiles, type ChineseFont, type EnglishFont, type DeviceThemeFonts } from "./font-preferences";

export const CHINESE_FONT_STORAGE_KEY = "evaorbit.chineseFont";
export const ENGLISH_FONT_STORAGE_KEY = "evaorbit.englishFont";
export const DEVICE_FONTS_KEY = "evaorbit.themeFonts.v1";
const deviceFontsEvent = "evaorbit:theme-fonts";

export function readDeviceFonts() {
  try { return localStorage.getItem(DEVICE_FONTS_KEY); }
  catch { return null; }
}
export function subscribeDeviceFonts(listener: () => void) {
  const changed = (event: StorageEvent) => { if (event.key === DEVICE_FONTS_KEY || event.key === null) listener(); };
  window.addEventListener("storage", changed);
  window.addEventListener(deviceFontsEvent, listener);
  return () => {
    window.removeEventListener("storage", changed);
    window.removeEventListener(deviceFontsEvent, listener);
  };
}
export function applyDeviceFonts() {
  const root = document.documentElement;
  const theme = root.dataset.designTheme === "spectrum" ? "spectrum" : "vintage";
  const profile = parseDeviceFontProfiles(readDeviceFonts())[theme];
  root.dataset.chineseFont = profile?.body?.chineseFont ?? normalizeChineseFont(root.dataset.baseChineseFont);
  root.dataset.englishFont = profile?.body?.englishFont ?? normalizeEnglishFont(root.dataset.baseEnglishFont);
  if (profile?.customHome && profile.home?.chineseFont) root.dataset.homeChineseFont = profile.home.chineseFont;
  else delete root.dataset.homeChineseFont;
  if (profile?.customHome && profile.home?.englishFont) root.dataset.homeEnglishFont = profile.home.englishFont;
  else delete root.dataset.homeEnglishFont;
}
export function updateDeviceFonts(theme: "vintage" | "spectrum", value: DeviceThemeFonts) {
  const profiles = parseDeviceFontProfiles(readDeviceFonts());
  localStorage.setItem(DEVICE_FONTS_KEY, JSON.stringify({ ...profiles, [theme]: value }));
  applyDeviceFonts();
  window.dispatchEvent(new Event(deviceFontsEvent));
}

export function storedFonts() {
  if (typeof window === "undefined") return { chineseFont: DEFAULT_CHINESE_FONT, englishFont: DEFAULT_ENGLISH_FONT };
  return { chineseFont: normalizeChineseFont(window.localStorage.getItem(CHINESE_FONT_STORAGE_KEY)), englishFont: normalizeEnglishFont(window.localStorage.getItem(ENGLISH_FONT_STORAGE_KEY)) };
}

export function applyFonts(chineseFont: ChineseFont, englishFont: EnglishFont, persist = true) {
  const root = document.documentElement;
  root.dataset.baseChineseFont = chineseFont;
  root.dataset.baseEnglishFont = englishFont;
  applyDeviceFonts();
  if (persist) {
    window.localStorage.setItem(CHINESE_FONT_STORAGE_KEY, chineseFont);
    window.localStorage.setItem(ENGLISH_FONT_STORAGE_KEY, englishFont);
  }
}
