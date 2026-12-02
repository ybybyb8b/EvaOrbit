import type { Metadata } from "next";
import { SettingsDetail } from "@/components/settings-detail";
import { AppleHealthSection } from "../../health/apple-health-section";

export const metadata: Metadata = { title: "Apple Health" };

export default function HealthNativePage() {
  return <SettingsDetail className="health-native-settings" title="Apple Health" description="管理 Apple 健康权限与数据同步。"><AppleHealthSection /></SettingsDetail>;
}
