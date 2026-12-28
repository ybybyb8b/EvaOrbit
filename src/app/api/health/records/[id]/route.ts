import { NextRequest, NextResponse } from "next/server";
import { apiError, parseId } from "@/lib/api";
import { deleteHealthRecord, getHealthRecord, linkedHealthItems, updateHealthRecord } from "@/lib/services/health";
import { parseHealthRecordPatch } from "@/lib/validation";

export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, { params }: Context) {
  try {
    const item = await getHealthRecord(parseId((await params).id));
    if (item && request.nextUrl.searchParams.has("related")) return NextResponse.json(await linkedHealthItems(item));
    return item ? NextResponse.json(item) : NextResponse.json({ error: "Health record not found" }, { status: 404 });
  } catch (error) {
    return apiError(error);
  }
}

export async function PATCH(request: NextRequest, { params }: Context) {
  try {
    const body = await request.json();
    const input = body?.episodeAction !== undefined ? { episodeAction: body.episodeAction } : parseHealthRecordPatch(body);
    const item = await updateHealthRecord(parseId((await params).id), input, body?.expectedVersion);
    return item ? NextResponse.json(item) : NextResponse.json({ error: "Health record not found" }, { status: 404 });
  } catch (error) {
    return apiError(error);
  }
}

export async function DELETE(_: NextRequest, { params }: Context) {
  try {
    return await deleteHealthRecord(parseId((await params).id))
      ? new NextResponse(null, { status: 204 })
      : NextResponse.json({ error: "Health record not found" }, { status: 404 });
  } catch (error) {
    return apiError(error);
  }
}
