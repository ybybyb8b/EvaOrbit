"use client";

import { useEffect } from "react";
import { useLocale } from "./locale-controller";
import { applyAppearance, subscribeDesignTheme } from "@/lib/theme-runtime";
import type { NativeHostInfo } from "@/lib/native-bridge";
import { launchPalettes } from "@/lib/launch-palette";

/** Both shells use the same system appearance and native loading integration. */
export function ThemeController() {
  const { appearanceMode, vintageColorway } = useLocale();
  useEffect(() => {
    let revision = 0;
    const sync = async () => {
      const bridge = window.EvaOrbitNative;
      const root = document.documentElement;
      const api = window.evaPalette;
      const local = root.dataset.localAppearance === "true";
      if (!bridge && !local) return;
      const request = ++revision;
      const palettes = api && launchPalettes(api);
      const launchArtwork = root.dataset.designTheme === "spectrum" ? "spectrum" : "classic";
      if (local && palettes) {
        const active = root.dataset.mode === "dark" ? palettes.dark : palettes.light;
        root.style.setProperty("--local-loading-orbit",active.launchOrbit);
        root.style.setProperty("--local-loading-planet",active.launchPlanet);
      }
      if (!bridge) return;
      // This device preference uses the core bridge, even before sign-in.
      const response = await bridge.call<NativeHostInfo>("host.getInfo");
      if (request !== revision || bridge !== window.EvaOrbitNative || !response.ok) return;
      const info = response.result;
      if (!info.methods?.includes("appearance.setPreference")) return;
      await bridge.call("appearance.setPreference", {
        appearanceMode,
        ...(info.launchPaletteVersion === 1 && palettes ? { palettes } : {}),
        ...(info.launchArtworkVersion === 1 && palettes ? { launchArtwork } : {}),
      });
    };
    const save = () => { void sync().catch(() => undefined); };
    const apply = () => {
      applyAppearance(appearanceMode, vintageColorway);
      save();
    };
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const unsubscribe = subscribeDesignTheme(apply);
    apply();
    media.addEventListener("change", apply);
    window.addEventListener("evaorbit:native-ready", apply);
    window.addEventListener("evaorbit:palette-saved", save);
    return () => {
      revision++;
      unsubscribe();
      media.removeEventListener("change", apply);
      window.removeEventListener("evaorbit:native-ready", apply);
      window.removeEventListener("evaorbit:palette-saved", save);
    };
  }, [appearanceMode, vintageColorway]);
  return null;
}
