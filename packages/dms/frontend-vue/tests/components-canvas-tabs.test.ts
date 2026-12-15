// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { nextTick, ref, shallowRef } from "vue";
import { useComponentsCanvas } from "../layers/dms-ui/app/entries/composables/block-preview/useComponentsCanvas";
import { buildCanvasCards } from "../layers/dms-ui/app/entries/utils/designComposition";
import type { MockupMode } from "../layers/dms-ui/app/entries/utils/mockupModes";
import { CANVAS_BLOCKS } from "./helpers/component-blocks";
import { openComponents, settle } from "./helpers/components-focus";
import { stubObservers } from "./helpers/fake-observers";
import type { MountedViewer } from "./helpers/mockup-runtime";

const TABLE = "block:TableView";
const FORM = "block:Form";

const tab = (type: string, id: string, label: string, loading?: true) => ({
  kind: "block",
  type,
  id,
  label,
  ...(loading && { loading }),
  tree: { type, options: {} },
  fixtures: {},
});

const SAMPLES = [
  tab("TableView", "default", "Table"),
  tab("TableView", "kanban", "Kanban"),
  tab("TableView", "loading", "Loading", true),
  tab("Form", "default", "Flat"),
  tab("Form", "sections", "Sections"),
];

const TABS = new Map([
  [TABLE, [{ id: "default" }, { id: "kanban" }, { id: "loading" }]],
  [FORM, [{ id: "default" }, { id: "sections" }]],
]);

let viewer: MountedViewer | undefined;
let route: { query: Record<string, string> };

async function open(component?: string): Promise<void> {
  stubObservers();
  const opened = await openComponents(
    { name: "demo", page: "orders", ...(component && { component }) },
    SAMPLES,
  );
  ({ viewer } = opened);
  ({ route } = opened.runtime);
}

const card = (id: string) =>
  viewer?.host.querySelector<HTMLElement>(`[data-dms-component-card="${id}"]`);
const tabButton = (id: string, label: string) =>
  card(id)?.querySelector<HTMLElement>(
    `[data-dms-component-card-tabs] [role="radio"][aria-label="${label}"]`,
  );
const shown = (id: string) =>
  card(id)
    ?.querySelector('[data-dms-component-card-tabs] [aria-checked="true"]')
    ?.getAttribute("aria-label");
const selectedCard = () =>
  viewer?.host.querySelector<HTMLElement>(
    "[data-dms-component-card][data-selected]",
  )?.dataset.dmsComponentCard;

afterEach(() => {
  viewer?.unmount();
  viewer = undefined;
  vi.unstubAllGlobals();
});

describe("the tabs of a block card on the Design system canvas", () => {
  it("selects the card on the tab a click picks, shows that tab and writes it to ?component= (fails when a click on a tab leaves the card unselected, the first tab shown, or the tab out of the URL)", async () => {
    await open();
    expect(shown(TABLE)).toBe("Table");

    tabButton(TABLE, "Kanban")?.click();
    await settle();

    expect(selectedCard()).toBe(TABLE);
    expect(shown(TABLE)).toBe("Kanban");
    expect(route.query.component).toBe(`${TABLE}/kanban`);
  });

  it("shows the tab ?component= names on load, on its card selected (fails when a reload drops the tab and shows the first one)", async () => {
    await open(`${TABLE}/kanban`);

    expect(selectedCard()).toBe(TABLE);
    expect(shown(TABLE)).toBe("Kanban");
    expect(route.query.component).toBe(`${TABLE}/kanban`);
  });

  it("keeps the tab of a card the selection leaves, and shows each card its own (fails when one tab is shared by every card, or a card goes back to its first tab once let go of)", async () => {
    await open();
    tabButton(TABLE, "Kanban")?.click();
    await settle();

    tabButton(FORM, "Sections")?.click();
    await settle();

    expect(selectedCard()).toBe(FORM);
    expect(route.query.component).toBe(`${FORM}/sections`);
    expect(shown(TABLE)).toBe("Kanban");
    expect(shown(FORM)).toBe("Sections");
  });
});

describe("the selection of a block card's tab", () => {
  function makeCanvas(component: string, tabs = shallowRef(new Map())) {
    vi.stubGlobal("useDmsState", <T>(_key: string, init: () => T) =>
      ref(init()),
    );
    const key = ref<string | undefined>(component);
    const canvas = useComponentsCanvas({
      name: "shop",
      mode: ref<MockupMode>("design"),
      cards: shallowRef(buildCanvasCards(CANVAS_BLOCKS, [])),
      tabs,
      component: key,
    });
    return { canvas, tabs, key };
  }

  it("waits for the tabs before restoring a tab from the URL, and restores it once they are read (fails when the tab is dropped, and the URL rewritten, before the samples load)", async () => {
    const { canvas, tabs, key } = makeCanvas(`${TABLE}/kanban`);
    expect(canvas.selected.value).toBeUndefined();
    expect(key.value).toBe(`${TABLE}/kanban`);

    tabs.value = TABS;
    await nextTick();

    expect(canvas.selected.value).toEqual({ card: TABLE, sample: "kanban" });
    expect(canvas.shown.value.get(TABLE)).toBe("kanban");
  });

  it("keeps only a tab its card has: a tab it lacks falls back to its first, a card with one tab keeps none (fails when a stale tab id stays selected)", () => {
    const { canvas } = makeCanvas(TABLE, shallowRef(TABS));

    canvas.select({ card: TABLE, sample: "gone" });
    expect(canvas.selected.value).toEqual({ card: TABLE, sample: "default" });

    canvas.select({ card: "block:KpiCard", sample: "kanban" });
    expect(canvas.selected.value).toEqual({ card: "block:KpiCard" });
  });
});
