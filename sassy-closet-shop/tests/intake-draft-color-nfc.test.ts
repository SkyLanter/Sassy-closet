import assert from "node:assert/strict";
import test from "node:test";
import { intakeToPrefill, sanitizeIntakeSubmission, type IntakeSubmission } from "../lib/intake-import";

function submission(over: Record<string, unknown>): IntakeSubmission {
  const parsed = sanitizeIntakeSubmission({
    id: 1,
    ma: "A30",
    kind: "A",
    size: "M",
    color: "",
    color_note: "",
    pieces: [],
    link: "",
    price: "",
    cost_cny: "",
    cost_usd: "",
    cost_currency: "",
    sell_cny: "",
    sell_usd: "",
    sell_currency: "",
    blurb: "",
    photo_paths: [],
    photo_hashes: [],
    status: "staged",
    square: "not_square",
    created_at: "",
    updated_at: "",
    caption_vi: "",
    caption_en: "",
    blurb_suggested: "",
    photo_link: "",
    ...over,
  });
  assert.ok(parsed);
  return parsed;
}

test("NFC and NFD spellings of the same Vietnamese color are one draft chip", () => {
  const composed = "Đỏ";
  const decomposed = composed.normalize("NFD");
  assert.notEqual(composed, decomposed);
  const prefill = intakeToPrefill(
    submission({
      color: decomposed,
      pieces: [
        {
          id: "1",
          photos: [],
          suggested: [composed],
          color: "",
          note: "",
        },
      ],
    }),
  );
  assert.equal(prefill.colors.length, 1);
  assert.equal(prefill.colors[0]?.name, composed);
  assert.equal(prefill.colors[0]?.name.normalize("NFC"), composed);
  assert.equal(prefill.colors[0]?.truth, "confirmed");
});

test("Đỏ and Đen stay two colors, and Đỏ does not fold into Do", () => {
  const prefill = intakeToPrefill(
    submission({
      color: "Đỏ",
      pieces: [
        { id: "1", photos: [], suggested: [], color: "Đen", note: "" },
        { id: "2", photos: [], suggested: ["Do"], color: "", note: "" },
      ],
    }),
  );
  assert.deepEqual(
    prefill.colors.map((color) => color.name),
    ["Đỏ", "Đen", "Do"],
  );
});
