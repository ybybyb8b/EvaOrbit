"use client";

import { useLocale } from "@/components/locale-controller";
import { PaletteEditor } from "@/components/palette-settings";
import { SettingsDetail } from "@/components/settings-detail";

export default function ColorsPage() {
  const { english } = useLocale();
  return <SettingsDetail title={english ? "Custom colors" : "自定义配色"}><PaletteEditor /></SettingsDetail>;
}
