import { describe, expect, it } from "vitest";
import type { JsonValue } from "../layers/dms-core/app/types/json";
import {
  parsePreviewOutboundMessage,
  PREVIEW_CHANNEL,
} from "../layers/dms-ui/app/entries/utils/blockPreviewMessages";
import {
  buildCanvasCards,
  cardUsages,
} from "../layers/dms-ui/app/entries/utils/designComposition";
import { CANVAS_BLOCKS } from "./helpers/component-blocks";
import {
  designRungs,
  registryVariantOf,
  tunerTarget,
} from "../layers/dms-ui/app/entries/utils/designTuner";
import {
  type AtomUsage,
  compositionPlaces,
  type MockupAtomUsage,
  mockupSketches,
  parseCodeUsages,
  requestNote,
  withConvertedSketches,
} from "../layers/dms-ui/app/entries/utils/mockupAtomUsage";
import type { MockupSpecDocument } from "../layers/dms-ui/app/entries/utils/mockupSpec";

const code = (variant: string, line = 1): AtomUsage => ({
  kind: "code",
  atom: "button",
  variant,
  file: "frontend-vue/app/components/Card.vue",
  line,
});

const mockup = (variant: string): MockupAtomUsage => ({
  kind: "mockup",
  atom: "button",
  variant,
  page: "orders",
  pageTitle: "Orders",
  block: "orders-table",
  blockType: "TableView",
  pointer: "/pages/0/tree/0",
});

const t = (key: string) => key;

describe("usages from the project's code", () => {
  it("reads the dev server's answer, and nothing from an answer naming an atom the canvas does not draw (fails when an unchecked answer reaches the counts)", () => {
    const usage = {
      atom: "button",
      variant: "neutral-ghost",
      file: "frontend-vue/app/A.vue",
      line: 4,
    };
    expect(parseCodeUsages({ usages: [usage], files: 1 })).toEqual([
      { kind: "code", ...usage },
    ]);
    expect(
      parseCodeUsages({ usages: [usage, { ...usage, atom: "script" }] }),
    ).toEqual([]);
    expect(parseCodeUsages("<html>")).toEqual([]);
  });

  it("counts lines of code beside places of the mockup, and a role bound to an expression only under the whole atom (fails when `?` is read as a role)", () => {
    const target = tunerTarget("button", "neutral-ghost", {});
    const rungs = designRungs({
      target,
      usages: [mockup("neutral-ghost"), code("neutral-ghost"), code("?-ghost")],
      settings: {},
      t,
      te: () => false,
    });

    expect(rungs.map((rung) => [rung.id, rung.count])).toEqual([
      ["variant", 2],
      ["role", 2],
      ["atom", 3],
    ]);
  });

  it("leaves code out of a composed card's places, which are blocks of the mockup (fails when a line of code counts as a page)", () => {
    const table = buildCanvasCards(CANVAS_BLOCKS, []).byId("block:TableView");
    if (!table) throw new Error("no table view card");

    expect(cardUsages(table, [mockup("neutral-ghost"), code("x")])).toEqual([
      mockup("neutral-ghost"),
    ]);
  });
});

describe("what is left to create", () => {
  it("lists each sketch of every page with its caption, else its id (fails when a sketch nested in a block is missed)", () => {
    const spec: MockupSpecDocument = {
      version: 1,
      pages: [
        {
          id: "home",
          title: "Home",
          tree: [
            {
              type: "Grid",
              children: [
                {
                  type: "sketch",
                  options: { html: "<p>", caption: "Loyalty banner" },
                },
              ],
            },
          ],
        },
        {
          id: "levels",
          title: "Levels",
          tree: [
            { type: "KpiCard" },
            { type: "sketch", id: "tiers", options: { html: "<p>" } },
          ],
        },
      ],
    };

    expect(mockupSketches(spec)).toEqual([
      {
        page: "home",
        pageTitle: "Home",
        pointer: "/pages/0/tree/0/children/0",
        label: "Loyalty banner",
      },
      {
        page: "levels",
        pageTitle: "Levels",
        pointer: "/pages/1/tree/1",
        label: "tiers",
      },
    ]);
  });
});

describe("a sketch converted into a reusable component", () => {
  const linked = (id: string) => ({
    type: "sketch",
    id,
    options: {
      html: "<p>",
      component: { name: "loyalty-banner", sketch: "a".repeat(64) },
    },
  });
  const spec: MockupSpecDocument = {
    version: 1,
    pages: [
      {
        id: "home",
        title: "Home",
        tree: [linked("first"), { type: "sketch", options: { html: "<p>" } }],
      },
      { id: "levels", title: "Levels", tree: [linked("second")] },
    ],
  };
  const pending = {
    name: "loyalty-banner",
    props: {},
    atoms: [],
    pending: true,
    usedIn: [],
  };

  it("leaves what is left to create, is a place of its component, and lists it once as pending until the project lists it (fails when a converted sketch stays to create, shows nowhere, or shows twice)", () => {
    expect(mockupSketches(spec).map(({ pointer }) => pointer)).toEqual([
      "/pages/0/tree/1",
    ]);
    expect(
      compositionPlaces(spec, "loyalty-banner").map(({ pointer }) => pointer),
    ).toEqual(["/pages/0/tree/0", "/pages/1/tree/0"]);
    expect(withConvertedSketches([], spec)).toEqual([pending]);
    const listed = [
      { ...pending, pending: undefined, atoms: ["DmsCardPanel"] },
    ];
    expect(withConvertedSketches(listed, spec)).toBe(listed);
  });
});

describe("Tune from a page", () => {
  it("lands a button drawn in the default fill on the registry's row of that role, and any other fill on its own (fails when the reported fill misses the row)", () => {
    expect(registryVariantOf("button", "primary-solid", {})).toBe(
      "primary-default",
    );
    expect(registryVariantOf("button", "neutral-ghost", {})).toBe(
      "neutral-ghost",
    );
    const outlined = { button: { "*": { fill: "outline" } } };
    expect(registryVariantOf("button", "primary-outline", outlined)).toBe(
      "primary-default",
    );
    expect(registryVariantOf("button", "primary-solid", outlined)).toBe(
      "primary-solid",
    );
    expect(registryVariantOf("button", "primary-soft", outlined)).toBe(
      "primary-soft",
    );
  });

  it("takes the atom a select names when it is well formed, and the select alone otherwise (fails when a malformed atom drops the select or passes through)", () => {
    const select = (atom: JsonValue) =>
      parsePreviewOutboundMessage({
        channel: PREVIEW_CHANNEL,
        type: "select",
        path: "block-0",
        atom,
      });

    expect(select({ atom: "button", variant: "neutral-ghost" })).toEqual({
      channel: PREVIEW_CHANNEL,
      type: "select",
      path: "block-0",
      atom: { atom: "button", variant: "neutral-ghost" },
    });
    expect(select({ atom: "button", variant: "<img>" })).toEqual({
      channel: PREVIEW_CHANNEL,
      type: "select",
      path: "block-0",
    });
  });
});

describe("a request to the agent", () => {
  const spec: MockupSpecDocument = {
    version: 1,
    pages: [
      { id: "home", title: "Home", tree: [] },
      { id: "orders", title: "Orders", tree: [{ type: "TableView" }] },
    ],
  };

  it("pins on the first place of the mockup it is about, past any line of code, else on the first page (fails when a code usage or nothing at all decides the page)", () => {
    expect(
      requestNote(
        {
          subject: "Neutral, ghost buttons",
          text: "Rounder",
          places: [code("neutral-ghost"), mockup("neutral-ghost")],
        },
        spec,
      ),
    ).toEqual({
      pageTitle: "Orders",
      draft: {
        page: "orders",
        path: "/pages/0/tree/0",
        offset: { x: 0.5, y: 0.5 },
        text: "Neutral, ghost buttons: Rounder",
      },
    });
    expect(
      requestNote({ subject: "Card", text: "Flatter", places: [] }, spec),
    ).toEqual({
      pageTitle: "Home",
      draft: {
        page: "home",
        offset: { x: 0.5, y: 0.5 },
        text: "Card: Flatter",
      },
    });
    expect(
      requestNote(
        { subject: "Card", text: "Flatter", places: [] },
        { version: 1, pages: [] },
      ),
    ).toBeUndefined();
  });

  it("pins on the first page, as a whole, when the place it is about names a page the spec no longer has (fails when the request is dropped)", () => {
    expect(
      requestNote(
        {
          subject: "Neutral, ghost buttons",
          text: "Rounder",
          places: [{ ...mockup("neutral-ghost"), page: "removed" }],
        },
        spec,
      ),
    ).toEqual({
      pageTitle: "Home",
      draft: {
        page: "home",
        offset: { x: 0.5, y: 0.5 },
        text: "Neutral, ghost buttons: Rounder",
      },
    });
  });
});
