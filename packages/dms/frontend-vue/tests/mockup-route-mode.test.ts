// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { nextTick, reactive, ref, shallowRef } from "vue";
import {
  componentKey,
  selectionOfKey,
  useComponentsCanvas,
} from "../layers/dms-ui/app/entries/composables/block-preview/useComponentsCanvas";
import { useMockupRoutePage } from "../layers/dms-ui/app/entries/composables/block-preview/useMockupRoutePage";
import {
  drawnModes,
  type MockupMode,
} from "../layers/dms-ui/app/entries/utils/mockupModes";
import { buildCanvasCards } from "../layers/dms-ui/app/entries/utils/designComposition";
import { CANVAS_BLOCKS } from "./helpers/component-blocks";

const CARDS = buildCanvasCards(CANVAS_BLOCKS, []);

type Query = Record<string, string>;

function fakeRouter(query: Query) {
  const route = reactive({ path: "/studio/shop", query });
  const navigations: { how: "push" | "replace"; query: Query }[] = [];
  const navigate = (how: "push" | "replace") => (to: { query: Query }) => {
    navigations.push({ how, query: to.query });
    route.query = to.query;
    return Promise.resolve();
  };
  vi.stubGlobal("useDmsRoute", () => route);
  vi.stubGlobal("useDmsRouter", () => ({
    push: navigate("push"),
    replace: navigate("replace"),
  }));
  return navigations;
}

/** A router whose navigations land one by one, when the test lets each land, as the browser's do. */
function slowRouter(query: Query) {
  const route = reactive<{ path: string; query: Query }>({
    path: "/studio/shop",
    query,
  });
  const landings: (() => void)[] = [];
  const navigate = (to: { query: Query }) =>
    new Promise<void>((resolve) => {
      landings.push(() => {
        route.query = to.query;
        resolve();
      });
    });
  vi.stubGlobal("useDmsRoute", () => route);
  vi.stubGlobal("useDmsRouter", () => ({ push: navigate, replace: navigate }));
  return { route, landings };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the editor's mode in the URL", () => {
  it("reads the mode and the component selected from the URL, Pages when it names none or an unknown one (fails when a reload drops the mode)", () => {
    fakeRouter({ mode: "design", component: "buttons" });
    const kept = useMockupRoutePage();
    expect(kept.mode.value).toBe("design");
    expect(kept.component.value).toBe("buttons");

    fakeRouter({ mode: "anything" });
    expect(useMockupRoutePage().mode.value).toBe("pages");
  });

  it("reads the Components tab's old address as Pages, with no alias for it (fails when ?mode=components still opens a tab)", () => {
    fakeRouter({ mode: "components", component: "buttons" });

    expect(useMockupRoutePage().mode.value).toBe("pages");
  });

  it("writes a mode by replacing the entry, and leaves Pages out of the URL (fails when a mode switch adds a history entry)", () => {
    const navigations = fakeRouter({ page: "orders" });
    const { mode } = useMockupRoutePage();

    mode.value = "design";
    mode.value = "pages";

    expect(navigations).toEqual([
      {
        how: "replace",
        query: { page: "orders", mode: "design" },
      },
      { how: "replace", query: { page: "orders" } },
    ]);
  });

  it("composes what one tick writes: a mode then a page, a mode then a selection (fails when the second navigation drops the first's key)", () => {
    const navigations = fakeRouter({ mode: "design" });
    const route = useMockupRoutePage();

    route.mode.value = "pages";
    route.open("orders");
    route.mode.value = "design";
    route.component.value = "buttons/button:neutral-ghost";

    expect(navigations.at(1)).toEqual({
      how: "push",
      query: { page: "orders" },
    });
    expect(navigations.at(-1)?.query).toEqual({
      page: "orders",
      mode: "design",
      component: "buttons/button:neutral-ghost",
    });
  });
});

describe("the Design system Focus in the URL", () => {
  it("reads the node in focus and writes it by replacing the entry, the Overview leaving it out (fails when a reload loses Focus)", () => {
    const navigations = fakeRouter({
      mode: "design",
      focus: "composition:loyalty-banner",
    });
    const route = useMockupRoutePage();
    expect(route.focus.value).toBe("composition:loyalty-banner");

    route.focus.value = "block:TableView";
    route.focus.value = undefined;

    expect(navigations).toEqual([
      {
        how: "replace",
        query: { mode: "design", focus: "block:TableView" },
      },
      { how: "replace", query: { mode: "design" } },
    ]);
  });

  it("drops the node in focus once another mode is written, so Design system opens on its Overview (fails when the Diagram or Database tab leaves ?focus= behind)", () => {
    const navigations = fakeRouter({ mode: "design", focus: "buttons" });
    const route = useMockupRoutePage();

    route.mode.value = "pages";
    route.mode.value = "design";

    expect(navigations.map(({ query }) => query)).toEqual([
      {},
      { mode: "design" },
    ]);
    expect(route.focus.value).toBeUndefined();
  });

  it("keeps what one tick wrote while the router lands the queries one by one (fails when an echo of the first navigation undoes the second)", async () => {
    const { landings } = slowRouter({
      mode: "design",
      focus: "form",
    });
    const page = useMockupRoutePage();

    page.component.value = "kpi_row";
    page.focus.value = "kpi_row";
    landings.shift()?.();
    await nextTick();

    expect(page.focus.value).toBe("kpi_row");
    expect(page.component.value).toBe("kpi_row");
    landings.shift()?.();
    await nextTick();
    expect(page.focus.value).toBe("kpi_row");
  });

  it("follows a navigation it did not ask for, such as back (fails when the pending queries hide the browser's own)", async () => {
    const { route } = slowRouter({ mode: "design" });
    const page = useMockupRoutePage();

    page.focus.value = "kpi_row";
    route.query = { mode: "design", focus: "form" };
    await nextTick();

    expect(page.focus.value).toBe("form");
  });

  it("leaves Focus when Pages lands on an atom's card (fails when Tune opens behind Focus)", () => {
    vi.stubGlobal("useDmsState", <T>(_key: string, init: () => T) =>
      ref(init()),
    );
    const mode = ref<MockupMode>("pages");
    const focus = ref<string | undefined>("block:TableView");
    const canvas = useComponentsCanvas({
      name: "shop",
      mode,
      focus,
      cards: shallowRef(CARDS),
    });

    canvas.land("button", "neutral-ghost");

    expect(mode.value).toBe("design");
    expect(focus.value).toBeUndefined();
    expect(canvas.selected.value?.card).toBe("buttons");
  });
});

describe("the component selected in the URL", () => {
  it("names a card, or a card and its variant, and reads back only what the canvas has (fails when an unknown card is selected)", () => {
    const variant = { atom: "button" as const, variant: "neutral-ghost" };
    expect(componentKey({ card: "buttons", variant })).toBe(
      "buttons/button:neutral-ghost",
    );
    expect(selectionOfKey("buttons/button:neutral-ghost", CARDS)).toEqual({
      card: "buttons",
      variant,
      state: "rest",
    });
    expect(selectionOfKey("block:TableView", CARDS)).toEqual({
      card: "block:TableView",
    });
    expect(selectionOfKey("nothing", CARDS)).toBeUndefined();
    expect(selectionOfKey("buttons/script:x", CARDS)).toEqual({
      card: "buttons",
    });
  });

  it("selects what the URL names when the canvas is made, and writes each selection back (fails when a reload loses the selected variant)", () => {
    vi.stubGlobal("useDmsState", <T>(_key: string, init: () => T) =>
      ref(init()),
    );
    const mode = ref<MockupMode>("design");
    const component = ref<string | undefined>("buttons/button:neutral-ghost");
    const canvas = useComponentsCanvas({
      name: "shop",
      mode,
      component,
      cards: shallowRef(CARDS),
    });

    expect(canvas.selected.value).toEqual({
      card: "buttons",
      variant: { atom: "button", variant: "neutral-ghost" },
      state: "rest",
    });

    canvas.select({ card: "block:TableView" });
    expect(component.value).toBe("block:TableView");
    canvas.select(undefined);
    expect(component.value).toBeUndefined();
  });
});

describe("the modes the workbench draws", () => {
  it("draws only Pages until it is mounted in the browser, then every mode opened (fails when the server renders the Design system canvas, which needs the DOM)", () => {
    const opened = new Set<MockupMode>(["design"]);
    expect(drawnModes(opened, false)).toEqual([]);
    expect(drawnModes(new Set<MockupMode>(["pages", "design"]), false)).toEqual(
      ["pages"],
    );
    expect(drawnModes(opened, true)).toEqual(["design"]);
  });
});
