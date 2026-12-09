import { NextRequest, NextResponse } from "next/server";
import { apiError, parseId } from "@/lib/api";
import { getRepository } from "@/lib/repositories";
import { parseTrainingLibraryItem } from "@/lib/training-library";
import { HttpError } from "@/lib/errors";

export const runtime = "nodejs";

export async function GET() {
  try { return NextResponse.json(await (await getRepository()).listTrainingLibrary()); }
  catch (error) { return apiError(error); }
}
async function save(request: NextRequest, id: number | null) {
  const item = await (await getRepository()).saveTrainingLibraryItem(id, parseTrainingLibraryItem(await request.json()));
  if (!item) throw new HttpError("训练模板不存在",404);
  return NextResponse.json(item,{status:id === null ? 201 : 200});
}
export async function POST(request: NextRequest) {
  try { return await save(request,null); }
  catch (error) { return apiError(error); }
}
export async function PATCH(request: NextRequest) {
  try { return await save(request,parseId(request.nextUrl.searchParams.get("id") ?? "")); }
  catch (error) { return apiError(error); }
}
export async function DELETE(request: NextRequest) {
  try {
    if (!(await (await getRepository()).deleteTrainingLibraryItem(parseId(request.nextUrl.searchParams.get("id") ?? "")))) throw new HttpError("训练模板不存在",404);
    return NextResponse.json({ deleted:true });
  } catch (error) { return apiError(error); }
}
