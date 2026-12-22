import { NextRequest, NextResponse } from "next/server";
import { apiError, optionalLimit } from "@/lib/api";
import { createChronicleEntry, listChronicle } from "@/lib/services/chronicle";
import { chronicleCursor } from "@/lib/chronicle";
import { parseNewChronicleEntry, ValidationError } from "@/lib/validation";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  try {
    const cursor = request.nextUrl.searchParams.get("before");
    const before = cursor === null ? undefined : chronicleCursor(cursor);
    if (cursor !== null && !before) throw new ValidationError("无效的纪事分页位置");
    return NextResponse.json(await listChronicle({
      before,
      query: request.nextUrl.searchParams.get("q")?.trim() || undefined,
      limit: optionalLimit(request.nextUrl.searchParams.get("limit"), { trimEmpty: true }),
    }));
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    return NextResponse.json(await createChronicleEntry(parseNewChronicleEntry(await request.json())), { status: 201 });
  } catch (error) {
    return apiError(error);
  }
}
