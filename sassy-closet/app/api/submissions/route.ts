import { NextResponse } from "next/server";
import { saveFromForm } from "@/lib/form-save";
import { intakeDirectJson, withIntakeDirectLinkHeaders } from "@/lib/intake-direct-link";
import { intakeCatalog } from "@/lib/kinds";
import { scheduleNewMaWebhookFromRow } from "@/lib/newMaWebhook";
import { listSubmissions, storeHealth } from "@/lib/store";
import { storeUnavailableResponse } from "@/lib/store-unavailable";

// Direct link, no session, reads and writes. noindex, not in nav.
export async function GET() {
  let submissions;
  try {
    submissions = await listSubmissions();
  } catch (error) {
    return withIntakeDirectLinkHeaders(storeUnavailableResponse(error));
  }
  return intakeDirectJson({
    submissions,
    storage: storeHealth(),
    catalog: intakeCatalog(),
  });
}

export async function POST(request: Request) {
  // A direct link answers anyone. A JSON or empty body is not a submission form,
  // and `request.formData()` throws on it, so answer 400 instead of letting the
  // throw fall through to the store-outage 503 (same fix as /api/find-ma).
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return withIntakeDirectLinkHeaders(badBodyResponse());
  }
  try {
    const submission = await saveFromForm(form);
    scheduleNewMaWebhookFromRow("create", submission);
    return withIntakeDirectLinkHeaders(NextResponse.json({ submission }));
  } catch (error) {
    return withIntakeDirectLinkHeaders(saveErrorResponse(error));
  }
}

function badBodyResponse(): NextResponse {
  return NextResponse.json({ error: "Chưa lưu được, thử lại nha." }, { status: 400 });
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
