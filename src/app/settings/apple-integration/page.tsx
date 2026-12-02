import type { Metadata } from "next";
import Link from "next/link";
import { SettingsDetail } from "@/components/settings-detail";
import { AppleIntegrationSection } from "./section";

export const metadata:Metadata={title:"Apple Integration"};
export default function Page(){return <SettingsDetail className="health-native-settings" title="Apple 日历与提醒事项" description="选择需要同步的日历与提醒事项列表。"><AppleIntegrationSection/><Link className="section-link" href="/settings/calendar-interpretation">日历解读 · 定义标题前缀与分类</Link></SettingsDetail>;}
