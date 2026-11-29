import { NextRequest, NextResponse } from "next/server";
import { apiError } from "@/lib/api";
import { HttpError } from "@/lib/errors";
import { getClientCacheScope } from "@/lib/services/home-cache-scope";
import { getWeatherToday, getWeatherForecast } from "@/lib/services/weather";
import { weatherPositionSchema } from "@/lib/weather";

export const runtime = "nodejs";
export async function GET(request: NextRequest, context: { params: Promise<{kind: string}> }) {
  try {
    if (!await getClientCacheScope()) throw new HttpError("Unauthorized", 401);
    const {kind} = await context.params;
    if (kind !== "today" && kind !== "forecast") throw new HttpError("Not found", 404);
    const params = request.nextUrl.searchParams;
    const latitude=params.get("latitude"),longitude=params.get("longitude");
    if (!latitude?.trim() || !longitude?.trim()) throw new HttpError("Location required", 400);
    const result=weatherPositionSchema.safeParse({latitude:Number(latitude),longitude:Number(longitude)});
    if (!result.success) throw new HttpError("Invalid location", 400);
    const data=kind === "today" ? await getWeatherToday(result.data) : await getWeatherForecast(result.data);
    return NextResponse.json(data,{headers:{"Cache-Control":"private, no-store"}});
  } catch (error) { return apiError(error); }
}
