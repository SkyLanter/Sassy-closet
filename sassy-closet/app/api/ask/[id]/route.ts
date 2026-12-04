import { NextResponse } from "next/server";
import { getAsk, publicAsk } from "@/lib/ask-store";
import { storeUnavailableResponse } from "@/lib/store-unavailable";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  let record;
  try {
    record = await getAsk(id);
  } catch (error) {
    return storeUnavailableResponse(error);
  }
  if (!record) {
    return NextResponse.json({ error: "Ask id không có." }, { status: 404 });
  }
  return NextResponse.json(publicAsk(record));
}
