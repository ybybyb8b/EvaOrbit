import {configuredR2Store} from "@/lib/r2-store";
import {usesSupabase} from "@/lib/config";
import { NextRequest, NextResponse } from "next/server";
import { apiError } from "@/lib/api";
import { listImportantDates, saveImportantDate } from "@/lib/services/important-dates";
export const runtime = "nodejs";
export async function GET(request:NextRequest) {
  try { const dates=await listImportantDates();if(request.nextUrl.searchParams.has("photoStorage"))return NextResponse.json({r2:Boolean(usesSupabase()&&configuredR2Store())});return NextResponse.json(dates); } catch (error) { return apiError(error); }
}
export async function POST(request: NextRequest) {
  try { return NextResponse.json(await saveImportantDate(null, await request.json()), { status: 201 }); } catch (error) { return apiError(error); }
}
