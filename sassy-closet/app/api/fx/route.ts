import { NextResponse } from "next/server";
import { getFx, setFx } from "@/lib/store";
import { storeUnavailableResponse } from "@/lib/store-unavailable";

const MIN_USD_CNY = 5;
const MAX_USD_CNY = 10;

export async function GET() {
  try {
    return NextResponse.json(await getFx());
  } catch (error) {
    return storeUnavailableResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    let usdCny = NaN;
    try {
      const body = (await request.json()) as { usd_cny?: number };
      usdCny = Number(body.usd_cny);
    } catch {
      usdCny = NaN;
    }
    if (!Number.isFinite(usdCny) || usdCny <= 0) {
      return NextResponse.json(
        { error: "Tỷ giá phải là số dương, vd 6.71" },
        { status: 400 },
      );
    }
    if (usdCny < MIN_USD_CNY || usdCny > MAX_USD_CNY) {
      return NextResponse.json(
        {
          error: `Tỷ giá phải nằm trong khoảng ${MIN_USD_CNY}–${MAX_USD_CNY} ¥ / 1 USD`,
        },
        { status: 400 },
      );
    }
    return NextResponse.json(await setFx(usdCny));
  } catch (error) {
    return saveErrorResponse(error);
  }
}

function saveErrorResponse(error: unknown): NextResponse {
  const status = (error as { status?: number }).status;
  if (status != null) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Chưa lưu được, thử lại nha." },
      { status },
    );
  }
  return storeUnavailableResponse(error);
}
