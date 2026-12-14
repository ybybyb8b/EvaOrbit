import { applyDeviceFonts } from "./font-runtime";
import { normalizeVintageColorway, type AppearanceMode, type VintageColorway } from "./theme";

export const APPEARANCE_MODE_STORAGE_KEY = "evaorbit.appearanceMode";
export const VINTAGE_COLORWAY_STORAGE_KEY = "evaorbit.vintageColorway";
export function resolveAppearanceMode(mode: AppearanceMode): "light" | "dark" {
  if (mode !== "system") return mode;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function applyAppearance(appearanceMode: AppearanceMode, vintageColorway?: VintageColorway) {
  const resolvedMode = resolveAppearanceMode(appearanceMode);
  const root = document.documentElement;
  root.dataset.appearance = appearanceMode;
  root.dataset.mode = resolvedMode;
  root.dataset.designTheme = readDesignTheme();
  root.dataset.theme = root.dataset.designTheme;
  applyDeviceFonts();
  root.dataset.vintageColorway = normalizeVintageColorway(vintageColorway ?? root.dataset.vintageColorway);
  root.style.colorScheme = resolvedMode;
  window.evaPalette?.apply();
  const color = getComputedStyle(root).getPropertyValue("--browser-theme-color").trim();
  if (color) document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.setAttribute("content", color);
  window.dispatchEvent(new CustomEvent("evaorbit:appearance-applied", { detail: { appearanceMode, resolvedMode } }));
}

export type DesignTheme = "vintage" | "spectrum";
const designThemeKey = "evaorbit.localDesignTheme";

export function readDesignTheme(): DesignTheme {
  try { return localStorage.getItem(designThemeKey) === "spectrum" ? "spectrum" : "vintage"; }
  catch { return "vintage"; }
}

export function subscribeDesignTheme(notify: () => void) {
  window.addEventListener("storage", notify);
  window.addEventListener("evaorbit:design-theme", notify);
  return () => {
    window.removeEventListener("storage", notify);
    window.removeEventListener("evaorbit:design-theme", notify);
  };
}

export function saveDesignTheme(value: DesignTheme) {
  localStorage.setItem(designThemeKey, value);
  window.dispatchEvent(new Event("evaorbit:design-theme"));
}
