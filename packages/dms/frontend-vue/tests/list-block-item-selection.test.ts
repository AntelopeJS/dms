// @vitest-environment jsdom
/**
 * While a mockup page is inspected, a click inside a StatGroup cell or a
 * KeyValueList row picks that item: the block's layout path with the item's
 * place in its `items` option. A click on the block's own chrome, on an item a
 * route answered, or on a block an item holds picks no item; the hovered item
 * is outlined in place of its block; and the preview reports where each
 * static item sits apart from where the blocks sit.
 *
 * @packageDocumentation
 */
import {
  createApp,
  defineComponent,
  h,
  nextTick,
  ref,
  type Component,
  type ComponentPublicInstance,
  type VNode,
} from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";
import type { JsonValue } from "../layers/dms-core/app/types/json";
import { engine, type ApiAnswer } from "./helpers/api-data-runtime";
import {
  extraRuntime,
  provideExtraRuntime,
  registerTextBoundaries,
} from "./helpers/chart-extra-runtime";
import { defined } from "./helpers/defined";
import { BLOCK_ITEM_ATTRIBUTE } from "../layers/dms-ui/app/entries/utils/blockItems";
import type { BlockItemAddress } from "../layers/dms-ui/app/entries/utils/blockItems";
import { registerBlockAnchor } from "../layers/dms-ui/app/entries/composables/page/blockAnchors";
import {
  blockRects,
  itemRects,
} from "../layers/dms-ui/app/entries/composables/block-preview/previewGeometry";
import { useBlockInspector } from "../layers/dms-ui/app/entries/composables/block-preview/useBlockInspector";

const i18n = createI18n({
  legacy: false,
  locale: "en",
  fallbackLocale: "en",
  missingWarn: false,
  fallbackWarn: false,
  messages: {},
});

const StatGroupBlock = (
  await import("../layers/dms-ui/app/components/blocks/StatGroupBlock.vue")
).default;
const KeyValueListBlock = (
  await import("../layers/dms-ui/app/components/blocks/KeyValueListBlock.vue")
).default;
const ActivityFeed = (
  await import("../layers/dms-ui/app/components/activity-feed/ActivityFeed.vue")
).default;
const NavCardGridBlock = (
  await import("../layers/dms-ui/app/components/blocks/NavCardGridBlock.vue")
).default;

interface Selection {
  path: string;
  item?: BlockItemAddress;
}

const CELLS = [
  { eyebrow: "Members", value: 8 },
  { eyebrow: "Overdue", value: 3 },
  { eyebrow: "Plan", value: "Pro" },
];
const ROWS = [
  { label: "Region", value: "eu-west" },
  { label: "Seats", value: 4 },
  { label: "Owner", value: "Ada" },
];

const SETTLE_MS = 50;
const settle = () => new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
const mounted: Array<{ unmount: () => void }> = [];
const selections: Selection[] = [];
let fetchedItems: ApiAnswer[] = [];

function anchored(
  anchor: string,
  component: Component,
  props: Record<string, JsonValue> = {},
  children?: () => VNode[],
): VNode {
  return h(
    component,
    {
      ...props,
      ref: (instance: Element | ComponentPublicInstance | null) =>
        registerBlockAnchor(
          anchor,
          instance instanceof Element ? null : instance,
        ),
    },
    children,
  );
}

/** Mounts `content` as the page and starts inspecting it. */
async function inspectPage(content: () => VNode[]): Promise<HTMLElement> {
  const enabled = ref(false);
  const Page = defineComponent({
    setup() {
      useBlockInspector({
        enabled,
        onSelect: (path, _atom, item) => selections.push({ path, item }),
      });
      return () => h("main", content());
    },
  });
  const root = document.createElement("div");
  document.body.append(root);
  const app = createApp(Page);
  const runtime = provideExtraRuntime(app);
  await engine.installDmsPlugins(app, i18n.global, runtime, async () => ({}), [
    "en",
  ]);
  registerTextBoundaries(app);
  app.mount(root);
  mounted.push({
    unmount: () => {
      app.unmount();
      root.remove();
    },
  });
  enabled.value = true;
  return root;
}

function click(element: Element): void {
  element.dispatchEvent(
    new MouseEvent("click", { bubbles: true, cancelable: true }),
  );
}

function hover(element: Element): void {
  element.dispatchEvent(new MouseEvent("pointerover", { bubbles: true }));
}

const outlined = (root: HTMLElement) =>
  [...root.querySelectorAll("[data-dms-inspect-target]")].map(
    (element) => element.className,
  );

const gridCells = (root: HTMLElement) => [
  ...defined(root.querySelector(".grid")).children,
];
const listRows = (root: HTMLElement) => [...root.querySelectorAll("dl > div")];

const ITEMS = (index: number): BlockItemAddress => ({ option: "items", index });

beforeEach(async () => {
  fetchedItems = [];
  await extraRuntime(async () => ({ items: fetchedItems }));
  vi.stubGlobal("useI18n", () => ({
    t: i18n.global.t,
    locale: i18n.global.locale,
  }));
  selections.length = 0;
});

afterEach(() => {
  mounted.splice(0).forEach((page) => page.unmount());
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("a click in a StatGroup", () => {
  it("picks the cell it landed in, by the cell's place among the group's items (fails when the click picks the whole group)", async () => {
    const root = await inspectPage(() => [
      anchored("block-0", StatGroupBlock, { items: CELLS }),
    ]);

    const third = defined(gridCells(root)[2]);
    click(defined(third.querySelector("b")));
    click(defined(gridCells(root)[0]));

    expect(selections).toEqual([
      { path: "block-0", item: ITEMS(2) },
      { path: "block-0", item: ITEMS(0) },
    ]);
  });

  it("picks the group alone on a click that lands on its chrome, outside every cell (fails when any click inside the group picks a cell)", async () => {
    const root = await inspectPage(() => [
      anchored("block-0", StatGroupBlock, { items: CELLS }),
    ]);

    click(defined(root.querySelector(".grid")));
    click(defined(root.querySelector(".dms-card")));

    expect(selections).toEqual([
      { path: "block-0", item: undefined },
      { path: "block-0", item: undefined },
    ]);
  });

  it("picks no item of the cells a route answered, which no spec holds (fails when a fetched cell is addressed by its place in the answer)", async () => {
    fetchedItems = [
      { eyebrow: "Live", value: 1 },
      { eyebrow: "Late", value: 2 },
    ];
    const root = await inspectPage(() => [
      anchored("block-0", StatGroupBlock, { fetchUrl: "/api/stats" }),
    ]);
    await settle();

    expect(gridCells(root)).toHaveLength(2);
    expect(root.querySelector(`[${BLOCK_ITEM_ATTRIBUTE}]`)).toBeNull();
    click(defined(gridCells(root)[1]));
    expect(selections).toEqual([{ path: "block-0", item: undefined }]);
  });
});

describe("a click in a KeyValueList", () => {
  it("picks the row it landed in and nothing but the list on its chrome, through the same attribute as a StatGroup (fails when only StatGroup cells are addressed)", async () => {
    const root = await inspectPage(() => [
      anchored("block-0", KeyValueListBlock, { items: ROWS, card: false }),
    ]);

    click(defined(listRows(root)[1]?.querySelector("dd")));
    click(defined(listRows(root)[2]?.querySelector("dt")));
    click(defined(root.querySelector("dl")));

    expect(selections).toEqual([
      { path: "block-0", item: ITEMS(1) },
      { path: "block-0", item: ITEMS(2) },
      { path: "block-0", item: undefined },
    ]);
  });
});

describe("a click where a block sits inside a block's item or beside a block's items", () => {
  const ItemHost = defineComponent({
    setup:
      (_, { slots }) =>
      () =>
        h("section", { class: "host", [BLOCK_ITEM_ATTRIBUTE]: "items:0" }, [
          slots.default?.(),
        ]),
  });
  const Frame = defineComponent({
    setup:
      (_, { slots }) =>
      () =>
        h("section", { class: "frame" }, [slots.default?.()]),
  });

  it("picks the inner block's own item, under the inner block's path, and the frame alone on the frame's chrome (fails when the item resolves against the outer block)", async () => {
    const root = await inspectPage(() => [
      anchored("block-0", Frame, {}, () => [
        anchored("block-0.inner", StatGroupBlock, { items: CELLS }),
      ]),
    ]);

    click(defined(gridCells(root)[1]));
    click(defined(root.querySelector(".frame")));

    expect(selections).toEqual([
      { path: "block-0.inner", item: ITEMS(1) },
      { path: "block-0", item: undefined },
    ]);
  });

  it("gives the item an inner block sits in to the block that drew it, never to the inner block (fails when the nearest item around the click is taken whoever drew it)", async () => {
    const root = await inspectPage(() => [
      anchored("block-0", ItemHost, {}, () => [
        anchored("block-0.inner", Frame, {}),
      ]),
    ]);

    click(defined(root.querySelector(".frame")));
    click(defined(root.querySelector(".host")));

    expect(selections).toEqual([
      { path: "block-0.inner", item: undefined },
      { path: "block-0", item: ITEMS(0) },
    ]);
  });
});

describe("a click in an ActivityFeed or a NavCardGrid", () => {
  const ENTRIES = [
    { title: "Second day, early", date: "2026-11-02T08:00:00Z" },
    { title: "First day", date: "2026-11-01T08:00:00Z" },
    { title: "Second day, late", date: "2026-11-02T20:00:00Z" },
  ];

  it("picks an entry by its place in the feed's items, not by its place under its day (fails when the feed addresses the entries in the order the days group them)", async () => {
    const root = await inspectPage(() => [
      anchored("block-0", ActivityFeed, { items: ENTRIES, card: false }),
    ]);
    const entry = (title: string) =>
      defined(
        [...root.querySelectorAll("span")].find(
          (element) => element.textContent === title,
        ),
      );

    click(entry("Second day, late"));
    click(entry("First day"));

    expect(selections).toEqual([
      { path: "block-0", item: ITEMS(2) },
      { path: "block-0", item: ITEMS(1) },
    ]);
  });

  it("picks a card by its place among the grid's items (fails when the cards carry no address)", async () => {
    const root = await inspectPage(() => [
      anchored("block-0", NavCardGridBlock, {
        items: [
          { title: "Members", icon: "i-ph-users", to: "/members" },
          { title: "Billing", icon: "i-ph-wallet", to: "/billing" },
        ],
      }),
    ]);

    click(defined(root.querySelectorAll("h3")[1]));

    expect(selections).toEqual([{ path: "block-0", item: ITEMS(1) }]);
  });
});

describe("hovering a list block while inspecting", () => {
  it("outlines the item under the pointer in place of the block, and the block again on its chrome (fails when the whole block stays outlined over an item)", async () => {
    const root = await inspectPage(() => [
      anchored("block-0", StatGroupBlock, { items: CELLS }),
    ]);
    const cells = gridCells(root);

    hover(defined(cells[1]?.querySelector("b")));
    expect(
      cells.map((cell) => cell.hasAttribute("data-dms-inspect-target")),
    ).toEqual([false, true, false]);
    expect(
      root.querySelector(".dms-card")?.hasAttribute("data-dms-inspect-target"),
    ).toBe(false);

    hover(defined(root.querySelector(".grid")));
    expect(outlined(root)).toHaveLength(1);
    expect(
      root.querySelector(".dms-card")?.hasAttribute("data-dms-inspect-target"),
    ).toBe(true);
  });
});

describe("the geometry a preview reports", () => {
  it("lists each static item's box by its block and place, apart from the blocks' own boxes (fails when items land among the blocks, where a drop would hit them, or when a fetched item is listed)", async () => {
    fetchedItems = [{ eyebrow: "Live", value: 1 }];
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
      function boxOf(this: Element) {
        const place = this.getAttribute(BLOCK_ITEM_ATTRIBUTE)?.split(":")[1];
        return place === undefined
          ? new DOMRect(0, 0, 400, 100)
          : new DOMRect(10 * Number(place), 5, 100, 20);
      },
    );
    await inspectPage(() => [
      anchored("block-0", StatGroupBlock, { items: CELLS }),
      anchored("block-1", KeyValueListBlock, { items: ROWS, card: false }),
      anchored("block-2", StatGroupBlock, { fetchUrl: "/api/stats" }),
    ]);
    await settle();
    await nextTick();

    expect(blockRects().map((block) => block.path)).toEqual([
      "block-0",
      "block-1",
      "block-2",
    ]);
    const boxes = itemRects();
    expect(
      boxes.map(({ path, option, index }) => [path, option, index]),
    ).toEqual([
      ["block-0", "items", 0],
      ["block-0", "items", 1],
      ["block-0", "items", 2],
      ["block-1", "items", 0],
      ["block-1", "items", 1],
      ["block-1", "items", 2],
    ]);
    expect(boxes[1]?.rect).toEqual({ x: 10, y: 5, width: 100, height: 20 });
  });
});
