import { z } from "zod";

export const weatherPositionSchema = z.object({ latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180) });
export type WeatherPosition = z.infer<typeof weatherPositionSchema>;
const range = z.object({ date: z.string(), min: z.number(), max: z.number() });
export const dailyWeatherSchema = z.object({
  status: z.literal("ok"), temperature: z.array(range).min(1),
  skycon: z.array(z.object({ date: z.string(), value: z.string() })).default([]),
  astro: z.array(z.object({ date: z.string(), sunrise: z.object({ time: z.string() }), sunset: z.object({ time: z.string() }) })).default([]),
});
export const realtimeWeatherSchema = z.object({
  status: z.literal("ok"), temperature: z.number(), skycon: z.string(),
  apparent_temperature: z.number().nullish(), humidity: z.number().nullish(),
  wind: z.object({ speed: z.number(), direction: z.number() }).nullish(),
  precipitation: z.object({ local: z.object({ intensity: z.number().nullish() }).nullish() }).nullish(),
  air_quality: z.object({ aqi: z.object({ chn: z.number().nullish() }).nullish(), pm25: z.number().nullish() }).nullish(),
});
export const hourlyWeatherSchema = z.object({
  status: z.literal("ok"), description: z.string().optional(),
  temperature: z.array(z.object({ datetime: z.string(), value: z.number() })),
  skycon: z.array(z.object({ datetime: z.string(), value: z.string() })).default([]),
});
export type WeatherToday = { position: WeatherPosition; capturedAt: string; timezone: string; realtime: z.infer<typeof realtimeWeatherSchema>; daily: z.infer<typeof dailyWeatherSchema> | null; dailyUnavailable: boolean };
export type WeatherForecast = { capturedAt: string; daily: z.infer<typeof dailyWeatherSchema>; hourly: z.infer<typeof hourlyWeatherSchema> };

const conditions: Record<string, [string, string]> = {
  CLEAR_DAY: ["晴", "Clear"], CLEAR_NIGHT: ["晴", "Clear"], PARTLY_CLOUDY_DAY: ["多云", "Partly cloudy"], PARTLY_CLOUDY_NIGHT: ["多云", "Partly cloudy"], CLOUDY: ["阴", "Cloudy"],
  LIGHT_HAZE: ["轻度霾", "Light haze"], MODERATE_HAZE: ["中度霾", "Haze"], HEAVY_HAZE: ["重度霾", "Heavy haze"],
  LIGHT_RAIN: ["小雨", "Light rain"], MODERATE_RAIN: ["中雨", "Rain"], HEAVY_RAIN: ["大雨", "Heavy rain"], STORM_RAIN: ["暴雨", "Storm"],
  LIGHT_SNOW: ["小雪", "Light snow"], MODERATE_SNOW: ["中雪", "Snow"], HEAVY_SNOW: ["大雪", "Heavy snow"], STORM_SNOW: ["暴雪", "Snowstorm"],
  FOG: ["雾", "Fog"], DUST: ["浮尘", "Dust"], SAND: ["沙尘", "Sand"], WIND: ["大风", "Windy"],
};
export function weatherLabel(code: string, english: boolean) { return conditions[code]?.[english ? 1 : 0] ?? (english ? "Weather" : "天气"); }
export function weatherDay(now = new Date()) { return `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,"0")}-${String(now.getDate()).padStart(2,"0")}`; }

/** GPS uses WGS84; Caiyun expects GCJ-02 on mainland China. HK/Macao/Taiwan keep WGS84. */
export function caiyunPosition(position: WeatherPosition): WeatherPosition {
  const { latitude: lat, longitude: lon } = position;
  if (lon < 72.004 || lon > 137.8347 || lat < 0.8293 || lat > 55.8271 ||
      (lon >= 119.3 && lon <= 122.1 && lat >= 21.8 && lat <= 25.5) ||
      (lon >= 113.8 && lon <= 114.5 && lat >= 22.1 && lat <= 22.57) ||
      (lon >= 113.5 && lon <= 113.6 && lat >= 22.1 && lat <= 22.22)) return position;
  const x=lon-105,y=lat-35,pi=Math.PI;
  const waves=(a:number,b:number,c:number,d:number)=> (a*Math.sin(b*pi)+c*Math.sin(d*pi))*2/3;
  let dlat=-100+2*x+3*y+.2*y*y+.1*x*y+.2*Math.sqrt(Math.abs(x));
  dlat+=waves(20,6*x,20,2*x)+waves(20,y,40,y/3)+waves(160,y/12,320,y/30);
  let dlon=300+x+2*y+.1*x*x+.1*x*y+.1*Math.sqrt(Math.abs(x));
  dlon+=waves(20,6*x,20,2*x)+waves(20,x,40,x/3)+waves(150,x/12,300,x/30);
  const rad=lat*pi/180,magic=1-.00669342162296594323*Math.sin(rad)**2,root=Math.sqrt(magic);
  return { latitude: lat+dlat*180/(6378245*(1-.00669342162296594323)/(magic*root)*pi), longitude:lon+dlon*180/(6378245/root*Math.cos(rad)*pi) };
}
