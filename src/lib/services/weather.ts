import "server-only";
import { z } from "zod";
import { HttpError, ExternalApiError } from "../errors";
import { caiyunPosition, dailyWeatherSchema, hourlyWeatherSchema, realtimeWeatherSchema, type WeatherPosition, type WeatherToday, type WeatherForecast } from "../weather";

async function caiyun<T>(position: WeatherPosition, resource: string, schema: z.ZodType<T>, steps: string) {
  const token = process.env.CAIYUN_WEATHER_TOKEN?.trim();
  if (!token) throw new HttpError("彩云天气尚未配置 / Weather is not configured", 503);
  const { latitude, longitude } = caiyunPosition(position);
  const url = `https://api.caiyunapp.com/v2.6/${encodeURIComponent(token)}/${longitude.toFixed(5)},${latitude.toFixed(5)}/${resource}?lang=zh_CN&unit=metric&${steps}`;
  // Never log upstream URLs: the token is part of Caiyun's URL path.
  try {
    const response = await fetch(url, { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error();
    const body = z.object({ status: z.literal("ok"), timezone: z.string().default("Asia/Shanghai"), result: z.record(z.string(), z.unknown()) }).parse(await response.json());
    return { value: schema.parse(body.result[resource]), timezone: body.timezone };
  } catch { throw new ExternalApiError("天气请求失败，请稍后重试 / Weather unavailable. Try again."); }
}

export async function getWeatherToday(position: WeatherPosition): Promise<WeatherToday> {
  const [realtime, daily] = await Promise.allSettled([
    caiyun(position, "realtime", realtimeWeatherSchema, ""),
    caiyun(position, "daily", dailyWeatherSchema, "dailysteps=1"),
  ]);
  if (realtime.status === "rejected") throw realtime.reason;
  return { position, capturedAt: new Date().toISOString(), timezone: realtime.value.timezone, realtime: realtime.value.value, daily: daily.status === "fulfilled" ? daily.value.value : null, dailyUnavailable: daily.status === "rejected" };
}

export async function getWeatherForecast(position: WeatherPosition): Promise<WeatherForecast> {
  const [hourly, daily] = await Promise.all([
    caiyun(position, "hourly", hourlyWeatherSchema, "hourlysteps=24"),
    caiyun(position, "daily", dailyWeatherSchema, "dailysteps=3"),
  ]);
  return { capturedAt: new Date().toISOString(), hourly: hourly.value, daily: daily.value };
}
