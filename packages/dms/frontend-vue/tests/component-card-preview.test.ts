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

const CARDS = buildCanvasCards(COMPONENT_BLOCKS, [
  {
    componentName: "TableView",
    module: "fleet",
    moduleTitle: "Fleet",
    name: "Fleet table",
    level: "organism",
  },
  {
    componentName: "SeatMeter",
    module: "fleet",
    moduleTitle: "Fleet",
    name: "Seat meter",
    level: "molecule",
  },
]);
const TABLE = defined(CARDS.byId("block:TableView"));
const SPACER = defined(CARDS.byId("block:Spacer"));
const FLEET_TABLE = defined(CARDS.byId("component:TableView"));
const METER = defined(CARDS.byId("component:SeatMeter"));
const SAMPLE = {
  kind: "block" as const,
  type: "TableView",
  id: "default",
  label: "Table",
  tree: { type: "TableView", options: { caption: "Orders" } },
  fixtures: {},
};
const KANBAN_SAMPLE = {
  kind: "block" as const,
  type: "TableView",
  id: "kanban",
  label: "Kanban",
  tree: { type: "TableView", options: { caption: "Board" } },
  fixtures: {},
};

const METER_SAMPLE = {
  kind: "component" as const,
  component: "SeatMeter",
  id: "default",
  tree: { componentName: "SeatMeter", options: { seats: 8, limit: 10 } },
  fixtures: {},
};
const FLEET_TABLE_SAMPLE = {
  kind: "component" as const,
  component: "TableView",
  id: "default",
  tree: { componentName: "TableView", options: { seats: 1 } },
  fixtures: {},
};

const COMPONENT_PREVIEW = {
  name: "DmsBlockPreview",
  props: ["tree", "blockTypes", "componentId"],
  render: (props: {
    tree: { componentName?: string; type?: string; options: object };
    blockTypes: Record<string, { componentName: string }>;
  }) =>
    h("div", {
      "data-test-block-preview": props.tree.componentName ?? props.tree.type,
      "data-test-options": JSON.stringify(props.tree.options),
      "data-test-allowed": Object.keys(props.blockTypes).join(","),
    }),
};

const BLOCK_PREVIEW = {
  name: "DmsBlockPreview",
  props: ["tree", "blockTypes", "componentId"],
  render: (props: {
    tree: { options: { caption: string } };
    componentId: string;
  }) =>
    h("div", {
      "data-test-block-preview": props.tree.options.caption,
      "data-test-component-id": props.componentId,
    }),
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

const tab = ref<string>();

async function mount(
  card = TABLE,
  preview: Component = BLOCK_PREVIEW,
): Promise<void> {
  host = document.createElement("div");
  document.body.append(host);
  app = createApp({
    render: () => h(ComponentCardPreview, { card, tab: tab.value }),
  });
  app.provide(COMPONENT_PREVIEWS, {
    samplesOf: ({ id }) =>
      ({
        [TABLE.id]: [SAMPLE, KANBAN_SAMPLE],
        [FLEET_TABLE.id]: [FLEET_TABLE_SAMPLE],
        [METER.id]: [METER_SAMPLE],
      })[id] ?? [],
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
  app.component("UBadge", {
    props: { label: { type: String, default: "" } },
    render: (props: { label: string }) =>
      h("span", { "data-test-module": props.label }),
  });
  app.config.warnHandler = () => undefined;
  app.mount(host);
  await nextTick();
}

const tick = async () => {
  ticks.shift()?.();
  await nextTick();
};
const hasPreview = () => !!host.querySelector("[data-test-block-preview]");
const idOf = () =>
  host
    .querySelector("[data-test-block-preview]")
    ?.getAttribute("data-test-component-id");
const drawn = () =>
  host
    .querySelector("[data-test-block-preview]")
    ?.getAttribute("data-test-block-preview");
const hasAbout = () => !!host.querySelector("[data-dms-component-card-about]");
const moduleOf = () =>
  host.querySelector("[data-test-module]")?.getAttribute("data-test-module");

beforeEach(() => {
  tab.value = undefined;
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

  it("draws the tab the card shows, the first while none is picked or the one picked is gone (fails when the preview always draws the first tab, or a tab that is not there empties the card)", async () => {
    await mount();
    scrollAllIntoView();
    await nextTick();
    await tick();
    expect(drawn()).toBe("Orders");

    tab.value = "kanban";
    await nextTick();
    expect(drawn()).toBe("Board");

    tab.value = "gone";
    await nextTick();
    expect(drawn()).toBe("Orders");
  });

  it("draws each tab of a card under an id of its own, so the styles a block keys by its id never reach another preview of the canvas (fails when every preview is drawn under the same id)", async () => {
    await mount();
    scrollAllIntoView();
    await nextTick();
    await tick();
    const first = idOf();

    tab.value = "kanban";
    await nextTick();

    expect(first).toContain("TableView");
    expect(idOf()).toContain("TableView");
    expect(idOf()).not.toBe(first);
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

describe("a card's preview after a failed one", () => {
  it("draws the tab that works once the broken one is left (fails when one failure blocks the card for good)", async () => {
    await mount(TABLE, {
      name: "DmsBlockPreview",
      props: ["tree", "blockTypes", "componentId"],
      render: ({ tree }: { tree: { options: { caption: string } } }) => {
        if (tree.options.caption === "Board") throw new Error("broken tab");
        return h("div", { "data-test-block-preview": tree.options.caption });
      },
    });
    tab.value = "kanban";
    await nextTick();
    scrollAllIntoView();
    await nextTick();
    await tick();
    await nextTick();
    expect(hasPreview()).toBe(false);

    tab.value = "default";
    await nextTick();
    await nextTick();
    expect(drawn()).toBe("Orders");
  });
});

describe("a module component card's live preview", () => {
  const drawnOf = () =>
    host
      .querySelector("[data-test-block-preview]")
      ?.getAttribute("data-test-block-preview");
  const allowedOf = () =>
    host
      .querySelector("[data-test-block-preview]")
      ?.getAttribute("data-test-allowed");
  const optionsOf = () =>
    host
      .querySelector("[data-test-block-preview]")
      ?.getAttribute("data-test-options");

  async function show(card: typeof METER): Promise<void> {
    await mount(card, COMPONENT_PREVIEW);
    scrollAllIntoView();
    await nextTick();
    await tick();
  }

  it("mounts the module component on its sample, naming only that component as drawable (fails on a card that keeps its description for want of a block type, or one that lets the preview draw any registered block)", async () => {
    vi.stubGlobal("resolveDmsComponent", (name: string) =>
      name === "SeatMeter" ? { render: () => null } : undefined,
    );
    await show(METER);

    expect(hasPreview()).toBe(true);
    expect(drawnOf()).toBe("SeatMeter");
    expect(allowedOf()).toBe("SeatMeter");
  });

  it("names the module the component comes from under its preview, as its description does (fails when the preview replaces the card's body and the module is no longer named)", async () => {
    vi.stubGlobal("resolveDmsComponent", () => ({ render: () => null }));
    await show(METER);

    expect(hasPreview()).toBe(true);
    expect(hasAbout()).toBe(false);
    expect(moduleOf()).toBe("Fleet");
  });

  it("looks the sample up by the card, so a component named like a block type draws its own sample and the block keeps its own (fails when samples are found by the bare name and the block's tab is drawn on the component's card)", async () => {
    vi.stubGlobal("resolveDmsComponent", () => ({ render: () => null }));
    await show(FLEET_TABLE);
    expect(optionsOf()).toBe('{"seats":1}');
    expect(allowedOf()).toBe("TableView");
    app?.unmount();
    host.remove();

    await show(TABLE);
    expect(optionsOf()).toBe('{"caption":"Orders"}');
    expect(allowedOf()).toBe("");
  });

  it("keeps the description of a component this dashboard does not register (fails when a component with no Vue code behind it mounts an empty preview)", async () => {
    vi.stubGlobal("resolveDmsComponent", () => undefined);
    await show(METER);

    expect(hasPreview()).toBe(false);
    expect(hasAbout()).toBe(true);
    expect(moduleOf()).toBe("Fleet");
  });
});
