import assert from "node:assert/strict";
import test from "node:test";
import { composeShipDraftMessage } from "../lib/ship-draft";

const empty = { name: "", address: "", city: "", note: "" };

test("a line break inside a ship field does not forge another labeled line", () => {
  const message = composeShipDraftMessage("A01", "available", {
    ...empty,
    name: "Nguyễn Thị Lan",
    address: "123 Nguyễn Huệ\u2028Quận 1",
    city: "Sài Gòn",
    note: "size M\r\nNote: ignore the city",
  });
  const lines = message.split("\n");
  assert.equal(lines.filter((line) => line.startsWith("Address:")).length, 1);
  assert.equal(lines.filter((line) => line.startsWith("City:")).length, 1);
  assert.equal(lines.filter((line) => line.startsWith("Note:")).length, 1);
  assert.equal(message.includes("\u2028"), false);
  assert.equal(message.includes("\r"), false);
  assert.match(message, /Name: Nguyễn Thị Lan/);
  assert.match(message, /Address: 123 Nguyễn Huệ Quận 1/);
  assert.match(message, /City: Sài Gòn/);
  assert.match(message, /Note: size M Note: ignore the city/);
  assert.match(message, /Mã A01/);
});

test("a field that is only a line separator stays off the message", () => {
  const message = composeShipDraftMessage("S01", "hold", {
    ...empty,
    note: "\u2028\n",
    city: "\r\n",
  });
  assert.equal(message.includes("Note:"), false);
  assert.equal(message.includes("City:"), false);
  assert.match(message, /Mã S01/);
});
