// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  type App,
  type Component,
  createApp,
  h,
  nextTick,
  ref,
  type Ref,
} from "vue";
import ComponentCardPreview from "../layers/dms-ui/app/entries/components/block-preview/design-system/components/ComponentCardPreview";
import { COMPONENT_PREVIEWS } from "../layers/dms-ui/app/entries/composables/block-preview/componentPreviews";
import { buildCanvasCards } from "../layers/dms-ui/app/entries/utils/designComposition";
import { createMountQueue } from "../layers/dms-ui/app/entries/utils/mountQueue";
import { COMPONENT_BLOCKS } from "./helpers/component-blocks";
import { defined } from "./helpers/defined";
import { scrollAllIntoView, stubObservers } from "./helpers/fake-observers";
import { UIcon } from "./helpers/mockup-runtime";

const CARDS = buildCanvasCards(COMPONENT_BLOCKS, []);
const TABLE = defined(CARDS.byId("block:TableView"));
const SPACER = defined(CARDS.byId("block:Spacer"));
const SAMPLE = {
  type: "TableView",
  tree: { type: "TableView", options: { caption: "Orders" } },
  fixtures: {},
};

const BLOCK_PREVIEW = {
  name: "DmsBlockPreview",
  props: ["tree", "blockTypes"],
  render: () => h("div", { "data-test-block-preview": "" }),
};
const BROKEN_PREVIEW = {
  name: "DmsBlockPreview",
  render: () => {
    throw new Error("needs real data");
  },
};

let app: App | undefined;
let host: HTMLElement;
let ticks: Array<() => void>;
let isTile: Ref<boolean>;

async function mount(
  card = TABLE,
  preview: Component = BLOCK_PREVIEW,
): Promise<void> {
  host = document.createElement("div");
  document.body.append(host);
  app = createApp({ render: () => h(ComponentCardPreview, { card }) });
  app.provide(COMPONENT_PREVIEWS, {
    sampleOf: (type) => (type === "TableView" ? SAMPLE : undefined),
    blockTypes: ref({}),
    root: ref(null),
    isTile,
    queue: createMountQueue((task) => {
      ticks.push(task);
      return () => (ticks = ticks.filter((entry) => entry !== task));
    }),
  });
  app.component("DmsBlockPreview", preview);
  app.component("UIcon", UIcon);
  app.component("UBadge", { render: () => null });
  app.config.warnHandler = () => undefined;
  app.mount(host);
  await nextTick();
}

const tick = async () => {
  ticks.shift()?.();
  await nextTick();
};
const hasPreview = () => !!host.querySelector("[data-test-block-preview]");
const hasAbout = () => !!host.querySelector("[data-dms-component-card-about]");

beforeEach(() => {
  ticks = [];
  isTile = ref(false);
  stubObservers();
  vi.stubGlobal("useI18n", () => ({ t: (key: string) => key }));
  vi.stubGlobal("useTranslation", () => ({
    processI18n: (text: string) => text,
  }));
});

afterEach(() => {
  app?.unmount();
  host.remove();
  vi.unstubAllGlobals();
});

describe("a block card's live preview", () => {
  it("mounts the real block once the card comes near the viewport, in its turn of the queue (fails when every card mounts its block at once, on screen or not)", async () => {
    await mount();
    await tick();
    expect(hasPreview()).toBe(false);
    expect(hasAbout()).toBe(true);

    scrollAllIntoView();
    await nextTick();
    expect(hasPreview()).toBe(false);
    await tick();
    expect(hasPreview()).toBe(true);
  });

  it("waits while the canvas draws name tiles (fails when zooming out mounts every preview)", async () => {
    isTile.value = true;
    await mount();
    scrollAllIntoView();
    await nextTick();
    await tick();
    expect(hasPreview()).toBe(false);

    isTile.value = false;
    await nextTick();
    await tick();
    expect(hasPreview()).toBe(true);
  });

  it("keeps the icon and description of a type with no sample, such as a Spacer (fails when a block that draws nothing alone gets an empty preview)", async () => {
    await mount(SPACER);
    scrollAllIntoView();
    await nextTick();
    await tick();
    expect(hasPreview()).toBe(false);
    expect(hasAbout()).toBe(true);
  });

  it("falls back to the icon and description when the block fails to draw (fails when one broken preview breaks the canvas)", async () => {
    await mount(TABLE, BROKEN_PREVIEW);
    scrollAllIntoView();
    await nextTick();
    await tick();
    await nextTick();
    expect(hasAbout()).toBe(true);
  });
});
