import assert from "node:assert/strict";
import test from "node:test";
import {
  messengerAskHref,
  messengerAskSentence,
  messengerSizeAskHref,
  messengerSizeAskSentence,
} from "../lib/messenger-ask";

const PAGE = "https://m.me/61594312648057";

function textParam(href: string): string {
  const query = href.split("?text=")[1] ?? "";
  return decodeURIComponent(query);
}

test("a Vietnamese order ask uses %20 so decodeURIComponent keeps the spaces", () => {
  const sentence = messengerAskSentence("A15", "M", "Đen");
  assert.equal(sentence, "Chị ơi, còn A15 size M màu Đen không ạ?");
  const href = messengerAskHref(PAGE, "A15", "M", "Đen");
  assert.equal(textParam(href), sentence);
  assert.equal(href.includes("+"), false);
  assert.equal(new URL(href).searchParams.get("text"), sentence);
});

test("the size ask uses the same percent-encoding", () => {
  const sentence = messengerSizeAskSentence("A01", "M", "Hồng");
  const href = messengerSizeAskHref(PAGE, "A01", "M", "Hồng");
  assert.equal(textParam(href), sentence);
  assert.equal(href.includes("+"), false);
  assert.match(sentence, /Hồng/);
});

test("a broken surrogate in a color name does not throw and still encodes the ask", () => {
  const color = `Đỏ${String.fromCharCode(0xd800)}`;
  assert.doesNotThrow(() => messengerAskHref(PAGE, "D03", null, color));
  const href = messengerAskHref(PAGE, "D03", null, color);
  const sentence = textParam(href);
  assert.match(sentence, /màu Đỏ/);
  assert.equal(sentence.includes("\uD800"), false);
  assert.equal(new URL(href).origin + new URL(href).pathname, "https://m.me/61594312648057");
});
