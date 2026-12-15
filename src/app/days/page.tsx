import { WebDays } from "./web-days";
import { listImportantDates } from "@/lib/services/important-dates";
export const dynamic = "force-dynamic";
export default async function DaysPage() { return <WebDays initial={await listImportantDates()} />; }
