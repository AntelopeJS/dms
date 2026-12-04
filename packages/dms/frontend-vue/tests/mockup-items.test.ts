/**
 * The pure rules behind the inspector's item mode: which fields an item of a
 * list option gets, how an edit rewrites the list around that one item, and
 * what the editor calls the item.
 *
 * @packageDocumentation
 */
import { describe, expect, it } from "vitest";
import type { MockupBlockType } from "../layers/dms-ui/app/entries/utils/mockupCatalog";
import {
  itemAt,
  itemFields,
  itemLabel,
  withItemField,
} from "../layers/dms-ui/app/entries/utils/mockupItems";
import type { MockupSpecNode } from "../layers/dms-ui/app/entries/utils/mockupSpec";

const CARDS: MockupBlockType = {
  type: "Cards",
  componentName: "dms-cards",
  meta: { name: "Cards" },
  config: {
    entries: {
      type: "array",
      ui: { label: "Entries", group: "content" },
      items: {
        type: "object",
        properties: {
          secret: {
            type: "string",
            ui: { label: "Secret", widget: "text", advanced: true },
          },
          link: { type: "string", ui: { label: "Link", widget: "url" } },
          shown: {
            type: "string",
            ui: { label: "Hidden", widget: "text", hidden: true },
          },
          title: {
            type: "union",
            ui: { label: "Title", widget: "text", order: 2 },
          },
          kind: {
            type: "string",
            enum: ["a", "b"],
            optional: true,
            ui: { label: "Kind", widget: "select", order: 1 },
          },
          big: { type: "boolean", optional: true, ui: { widget: "switch" } },
          lines: { type: "array", optional: true, ui: { label: "Lines" } },
        },
      },
    },
    flat: { type: "string", ui: { label: "Flat" } },
  },
  defaults: {},
};

const NODE: MockupSpecNode = {
  type: "Cards",
  options: {
    flat: "x",
    entries: [
      { title: "One", kind: "a", link: "/one" },
      { title: { key: "k" }, lines: ["a"] },
      "not an object",
    ],
  },
};

const AT = (index: number) => ({ option: "entries", index });

describe("the fields of an item", () => {
  it("are the properties a control edits, by ui.order then declaration, none that is advanced, hidden or edits an address (fails when every property is offered)", () => {
    const item = itemAt(NODE, AT(0));
    const fields = itemFields(CARDS, AT(0), item ?? {});

    expect(fields.map((field) => field.key)).toEqual(["kind", "title", "big"]);
    expect(fields[0]?.choices).toEqual([
      { value: "a", label: "a" },
      { value: "b", label: "b" },
    ]);
    expect(fields.map((field) => field.label)).toEqual([
      "Kind",
      "Title",
      "big",
    ]);
  });

  it("leave out a property whose value is not a text, a number or a switch (fails when a composed text is offered as a text box)", () => {
    const item = itemAt(NODE, AT(1));
    const fields = itemFields(CARDS, AT(1), item ?? {});

    expect(fields.map((field) => field.key)).toEqual(["kind", "big"]);
  });

  it("are none for an option that holds no element shape", () => {
    expect(itemFields(CARDS, { option: "flat", index: 0 }, {})).toEqual([]);
    expect(itemFields(CARDS, { option: "missing", index: 0 }, {})).toEqual([]);
  });
});

describe("the item at an address", () => {
  it("is the object at that place of that option, nothing for another kind of entry, a missing option or a position past the end", () => {
    expect(itemAt(NODE, AT(0))).toEqual({
      title: "One",
      kind: "a",
      link: "/one",
    });
    expect(itemAt(NODE, AT(2))).toBeUndefined();
    expect(itemAt(NODE, AT(3))).toBeUndefined();
    expect(itemAt(NODE, { option: "flat", index: 0 })).toBeUndefined();
    expect(itemAt(NODE, { option: "nope", index: 0 })).toBeUndefined();
    expect(itemAt(undefined, AT(0))).toBeUndefined();
  });
});

describe("rewriting a list around one item", () => {
  it("sets the field in place of its old value and leaves the other items and fields as they were (fails when the list is replaced or the field moves to the end)", () => {
    const list = withItemField(NODE, AT(0), "title", "Two");

    expect(list).toEqual([
      { title: "Two", kind: "a", link: "/one" },
      { title: { key: "k" }, lines: ["a"] },
      "not an object",
    ]);
    expect(Object.keys(list?.[0] ?? {})).toEqual(["title", "kind", "link"]);
  });

  it("adds a field the item lacked at its end, and removes one set to undefined", () => {
    expect(
      Object.keys(withItemField(NODE, AT(1), "big", true)?.[1] ?? {}),
    ).toEqual(["title", "lines", "big"]);
    expect(withItemField(NODE, AT(0), "kind", undefined)?.[0]).toEqual({
      title: "One",
      link: "/one",
    });
  });

  it("changes nothing when the node holds no item at the address", () => {
    expect(withItemField(NODE, AT(2), "title", "x")).toBeUndefined();
    expect(withItemField(NODE, AT(9), "title", "x")).toBeUndefined();
    expect(withItemField(undefined, AT(0), "title", "x")).toBeUndefined();
  });
});

describe("the name of an item", () => {
  it("is its option's label and its place counted from one, the option's key without a label or a block", () => {
    expect(itemLabel(CARDS, AT(1))).toBe("Entries #2");
    expect(itemLabel(CARDS, { option: "flat", index: 0 })).toBe("Flat #1");
    expect(itemLabel(CARDS, { option: "other", index: 4 })).toBe("other #5");
    expect(itemLabel(undefined, AT(0))).toBe("entries #1");
  });
});
