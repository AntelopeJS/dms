/**
 * What the preview posts about a picked item and the items' boxes: the
 * `select` message names the item next to the block, the `layout` message
 * lists the item boxes apart from the block boxes, and a parent reads both a
 * preview of before this protocol (no item, no item boxes) and a malformed
 * one without taking a wrong item for a right one.
 *
 * @packageDocumentation
 */
import { describe, expect, it } from "vitest";
import {
  parsePreviewOutboundMessage,
  previewLayoutMessage,
  previewSelectMessage,
  PREVIEW_CHANNEL,
} from "../layers/dms-ui/app/entries/utils/blockPreview";
import type { JsonValue } from "../layers/dms-core/app/types/json";
import {
  blockItemAttribute,
  parseBlockItemAttribute,
} from "../layers/dms-ui/app/entries/utils/blockItems";

const RECT = { x: 1, y: 2, width: 30, height: 40 };
const BLOCKS = [{ path: "block-0", rect: RECT }];

function read(type: string, fields: Record<string, JsonValue>) {
  return parsePreviewOutboundMessage({
    channel: PREVIEW_CHANNEL,
    type,
    ...fields,
  });
}

describe("the select message", () => {
  it("names the item next to the block, and only the option and the place of it", () => {
    const message = previewSelectMessage("block-0", undefined, {
      option: "items",
      index: 2,
    });

    expect(message).toEqual({
      channel: PREVIEW_CHANNEL,
      type: "select",
      path: "block-0",
      item: { option: "items", index: 2 },
    });
    expect(
      read("select", { path: "block-0", item: { option: "items", index: 2 } }),
    ).toEqual(message);
  });

  it("is read without an item, as a preview of before items sends it (fails when an item becomes required)", () => {
    expect(read("select", { path: "block-0" })).toEqual({
      channel: PREVIEW_CHANNEL,
      type: "select",
      path: "block-0",
    });
  });

  it("is dropped whole when its item is not an option and a place: a wrong item is not taken for the block (fails when a malformed item is read as no item)", () => {
    const malformed: JsonValue[] = [
      "items:1",
      null,
      { option: "items" },
      { option: "items", index: -1 },
      { option: "items", index: 1.5 },
      { option: "items", index: "1" },
      { option: 1, index: 1 },
    ];
    for (const item of malformed) {
      expect(read("select", { path: "block-0", item })).toBeUndefined();
    }
  });
});

describe("the layout message", () => {
  const ITEMS = [{ path: "block-0", option: "items", index: 1, rect: RECT }];

  it("lists the item boxes beside the block boxes, never among them", () => {
    const message = previewLayoutMessage(BLOCKS, 4, ITEMS);

    expect(message.blocks).toEqual(BLOCKS);
    expect(message.items).toEqual(ITEMS);
    expect(
      read("layout", { blocks: BLOCKS, renderId: 4, items: ITEMS }),
    ).toEqual(message);
  });

  it("carries no items when there are none, and is read without them (fails when an empty list is sent on every layout, or items become required)", () => {
    expect(previewLayoutMessage(BLOCKS, 4, [])).not.toHaveProperty("items");
    expect(read("layout", { blocks: BLOCKS })).toEqual(
      previewLayoutMessage(BLOCKS),
    );
  });

  it("is dropped whole when an item box is malformed (fails when a bad box is skipped and the rest kept)", () => {
    const bad: JsonValue[] = [
      "items",
      [{ path: "block-0", option: "items", rect: RECT }],
      [{ path: "block-0", option: "items", index: 0 }],
      [{ option: "items", index: 0, rect: RECT }],
      [{ path: "block-0", option: "items", index: 0, rect: { x: 1 } }],
    ];
    for (const items of bad) {
      expect(read("layout", { blocks: BLOCKS, items })).toBeUndefined();
    }
  });
});

describe("the attribute of an item", () => {
  it("is its option and its place, and reads back as such, the place after the last colon", () => {
    const address = { option: "a:b", index: 12 };
    expect(parseBlockItemAttribute(blockItemAttribute(address))).toEqual(
      address,
    );
    expect(parseBlockItemAttribute("items:3")).toEqual({
      option: "items",
      index: 3,
    });
    expect(parseBlockItemAttribute("a:b:12")).toEqual({
      option: "a:b",
      index: 12,
    });
  });

  it("names no item when the option or the place is missing or the place is not a whole number (fails when a stray attribute is taken for an item)", () => {
    for (const value of [
      null,
      undefined,
      "",
      "items",
      ":1",
      "items:",
      "items:-1",
      "items:1.5",
      "items:x",
    ]) {
      expect(parseBlockItemAttribute(value)).toBeUndefined();
    }
  });
});
