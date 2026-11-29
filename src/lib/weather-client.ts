import { getNativeHostInfo, hostSupports, nativeCall } from "./native-bridge";
import { responseError } from "./response-error";
import type { BusinessRequest } from "./business-request";
import { weatherDay, weatherPositionSchema, realtimeWeatherSchema, dailyWeatherSchema, type WeatherToday, type WeatherPosition } from "./weather";

const pending = new Map<string, Promise<WeatherToday>>();
const attempts = new Map<string, string>();
const snapshots = new Map<string, WeatherToday>();
const storageKey = (scope: string) => `eo:weather:v1:${scope}`;
export function weatherRefreshPending(scope: string) { return pending.has(scope); }
export function readWeather(scope: string): WeatherToday | null {
  if (snapshots.has(scope)) return snapshots.get(scope)!;
  try {
    const value = JSON.parse(localStorage.getItem(storageKey(scope)) ?? "null");
    if (!value || !Number.isFinite(Date.parse(value.capturedAt)) || typeof value.timezone !== "string" || typeof value.dailyUnavailable !== "boolean" ||
        !weatherPositionSchema.safeParse(value.position).success || !realtimeWeatherSchema.safeParse(value.realtime).success ||
        value.daily !== null && !dailyWeatherSchema.safeParse(value.daily).success) return null;
    new Intl.DateTimeFormat("en", {timeZone:value.timezone});
    snapshots.set(scope, value);
    return value;
  } catch { return null; }
}
export function weatherAttemptedToday(scope: string) {
  try { return (attempts.get(scope) ?? localStorage.getItem(`${storageKey(scope)}:attempt`)) === weatherDay(); }
  catch { return attempts.get(scope) === weatherDay(); }
}
async function locate(): Promise<WeatherPosition> {
  const info = await getNativeHostInfo();
  if (info) {
    if (!hostSupports(info, "location.current")) throw new Error("请更新 App 以启用定位 / Update the app to enable location.");
    return weatherPositionSchema.parse(await nativeCall("location.current"));
  }
  if (!navigator.geolocation) throw new Error("当前环境不支持定位 / Location is unavailable.");
  return new Promise((resolve, reject) => navigator.geolocation.getCurrentPosition(
    value => resolve({ latitude: value.coords.latitude, longitude: value.coords.longitude }),
    error => reject(new Error(error.code === 1 ? "请在系统或浏览器设置中允许定位，然后重试 / Allow location in Settings, then retry." : "暂时无法定位，请重试 / Could not locate you. Try again.")),
    { enableHighAccuracy: false, maximumAge: 0, timeout: 15000 },
  ));
}
export async function requestWeather<T>(request: BusinessRequest, kind: "today" | "forecast", position: WeatherPosition): Promise<T> {
  const params = new URLSearchParams({ latitude: String(position.latitude), longitude: String(position.longitude) });
  const response = await request(`/api/weather/${kind}?${params}`, { cache: "no-store" });
  if (!response.ok) throw new Error(await responseError(response, "天气暂不可用 / Weather unavailable"));
  return response.json();
}
export function refreshWeather(scope: string, request: BusinessRequest): Promise<WeatherToday> {
  const active = pending.get(scope);
  if (active) return active;
  const day = weatherDay();
  attempts.set(scope, day);
  try { localStorage.setItem(`${storageKey(scope)}:attempt`, day); } catch { /* In-memory guard still prevents repeated automatic calls. */ }
  const work = (async () => {
    if (!navigator.onLine) throw new Error("离线中，联网后点击重试 / Offline. Connect and tap to retry.");
    const position = await locate();
    const value = await requestWeather<WeatherToday>(request, "today", position);
    snapshots.set(scope, value);
    try { localStorage.setItem(storageKey(scope), JSON.stringify(value)); } catch { /* Weather remains usable without persistent storage. */ }
    return value;
  })().finally(() => pending.delete(scope));
  pending.set(scope, work);
  return work;
}
