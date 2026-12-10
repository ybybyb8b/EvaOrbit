import type { BusinessRequest } from "./business-request.ts";
import type { ImportantDate } from "./important-dates.ts";
import { responseError } from "./response-error.ts";

export const DAYS_WIDGET_PATH = "/api/important-dates";
class DaysWidgetTimeout extends Error {}

export async function readDaysWidgetSource(reader: BusinessRequest, deadline: number, timeoutMessage = "Days took too long to load.") {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new DaysWidgetTimeout(timeoutMessage));
          controller.abort();
        }, deadline);
      }),
      (async () => {
        const response = await reader(DAYS_WIDGET_PATH, { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error(await responseError(response, "Could not load Days."));
        const rows: unknown = await response.json();
        if (!Array.isArray(rows) || rows.some(row => !row || typeof row.id !== "number")) {
          throw new Error("Could not read the Days list.");
        }
        return rows as ImportantDate[];
      })(),
    ]);
  } finally { clearTimeout(timer); }
}

export async function loadDaysWidget(
  request: BusinessRequest,
  fallback?: BusinessRequest,
  timeoutMs = 8_000,
  timeoutMessage = "Days took too long to load.",
): Promise<ImportantDate[]> {
  try { return await readDaysWidgetSource(request, timeoutMs, timeoutMessage); }
  catch (error) {
    // A Native bridge promise can stay pending even after its JS signal aborts.
    if (error instanceof DaysWidgetTimeout && fallback && fallback !== request) {
      try { return await readDaysWidgetSource(fallback, Math.min(timeoutMs, 2_000), timeoutMessage); }
      catch { /* Keep the network timeout, not a misleading empty list. */ }
    }
    throw error;
  }
}
