"use client";

import { AppearanceSettings } from "@/components/appearance-settings";
import { useRouter } from "next/navigation";

export function AppearanceThemeSettings() {
  const router = useRouter();
  return <AppearanceSettings onColors={() => router.push("/settings/app-appearance/colors")} />;
}
