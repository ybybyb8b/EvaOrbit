import { NextRequest, NextResponse } from "next/server";
import { apiError } from "@/lib/api";
import { HttpError } from "@/lib/errors";
import { getClientCacheScope } from "@/lib/services/home-cache-scope";
import { getRepository } from "@/lib/repositories";
import { normalizeNavigationOrder } from "@/lib/navigation-order";
import { ValidationError } from "@/lib/validation";

export const runtime = "nodejs";
async function assertNavigationScope(request: NextRequest) {
  const expected = request.headers.get("X-EvaOrbit-Navigation-Scope");
  if (expected && expected !== await getClientCacheScope()) throw new HttpError("Navigation account changed", 409);
}
export async function GET(request: NextRequest) {
  try {
    await assertNavigationScope(request);
    return NextResponse.json({ order: await (await getRepository()).getNavigationOrder() }, { headers: { "Cache-Control": "no-store" } }); }
  catch (error) { return apiError(error); }
}
export async function PATCH(request: NextRequest) {
  try {
    await assertNavigationScope(request);
    const order = (await request.json())?.order;
    if (!Array.isArray(order) || order.length > 256 || order.some(id => typeof id !== "string" || id.length > 80 || !/^\/[a-z0-9/-]*$/.test(id))) throw new ValidationError("Invalid navigation order");
    return NextResponse.json({ order: await (await getRepository()).updateNavigationOrder(normalizeNavigationOrder(order)) });
  } catch (error) { return apiError(error); }
}
