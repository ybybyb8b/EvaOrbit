"use client";

import { useEffect } from "react";
import { useLocale } from "./locale-controller";
import { applyAppearance, subscribeDesignTheme, syncAppearanceToNative } from "@/lib/theme-runtime";

/** Both shells use the same system appearance and native loading integration. */
export function ThemeController() {
  const { appearanceMode, vintageColorway } = useLocale();
  useEffect(() => {
    const apply = () => {
      applyAppearance(appearanceMode, vintageColorway);
      syncAppearanceToNative(appearanceMode);
    };
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const unsubscribe = subscribeDesignTheme(() => applyAppearance(appearanceMode, vintageColorway));
    apply();
    media.addEventListener("change", apply);
    window.addEventListener("evaorbit:native-ready", apply);
    return () => { unsubscribe(); media.removeEventListener("change", apply); window.removeEventListener("evaorbit:native-ready", apply); };
  }, [appearanceMode, vintageColorway]);
  return null;
}
