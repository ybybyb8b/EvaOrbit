"use client";

import { SettingsDetail } from "@/components/settings-detail";
import { useLocale } from "@/components/locale-controller";
import { AppearanceThemeSettings } from "./appearance-theme-settings";

export function SettingsView() {
  const { english } = useLocale();

  return <SettingsDetail title={english ? "App & Appearance" : "应用与外观"} description={english ? "Adjust your display and quick access on this device." : "调整显示效果与本机快捷入口。"}>
    <AppearanceThemeSettings />
  </SettingsDetail>;
}
