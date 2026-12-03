// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { reactive, ref } from "vue";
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

type Query = Record<string, string>;

function fakeRouter(query: Query) {
  const route = reactive({ path: "/mockup", query });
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

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the editor's mode in the URL", () => {
  it("reads the mode and the Components selection from the URL, Pages when it names none or an unknown one (fails when a reload drops the mode)", () => {
    fakeRouter({ name: "shop", mode: "components", component: "buttons" });
    const kept = useMockupRoutePage();
    expect(kept.mode.value).toBe("components");
    expect(kept.component.value).toBe("buttons");

    fakeRouter({ name: "shop", mode: "anything" });
    expect(useMockupRoutePage().mode.value).toBe("pages");
  });

  it("writes a mode by replacing the entry, and leaves Pages out of the URL (fails when a mode switch adds a history entry)", () => {
    const navigations = fakeRouter({ name: "shop", page: "orders" });
    const { mode } = useMockupRoutePage();

    mode.value = "design";
    mode.value = "pages";

    expect(navigations).toEqual([
      {
        how: "replace",
        query: { name: "shop", page: "orders", mode: "design" },
      },
      { how: "replace", query: { name: "shop", page: "orders" } },
    ]);
  });

  it("composes what one tick writes: a mode then a page, a mode then a selection (fails when the second navigation drops the first's key)", () => {
    const navigations = fakeRouter({ name: "shop", mode: "components" });
    const route = useMockupRoutePage();

    route.mode.value = "pages";
    route.open("orders");
    route.mode.value = "components";
    route.component.value = "buttons/button:neutral-ghost";

    expect(navigations.at(1)).toEqual({
      how: "push",
      query: { name: "shop", page: "orders" },
    });
    expect(navigations.at(-1)?.query).toEqual({
      name: "shop",
      page: "orders",
      mode: "components",
      component: "buttons/button:neutral-ghost",
    });
  });
});

describe("the Components selection in the URL", () => {
  it("names a card, or a card and its variant, and reads back only what the canvas has (fails when an unknown card is selected)", () => {
    const variant = { atom: "button" as const, variant: "neutral-ghost" };
    expect(componentKey({ card: "buttons", variant })).toBe(
      "buttons/button:neutral-ghost",
    );
    expect(selectionOfKey("buttons/button:neutral-ghost")).toEqual({
      card: "buttons",
      variant,
      state: "rest",
    });
    expect(selectionOfKey("table_view")).toEqual({ card: "table_view" });
    expect(selectionOfKey("nothing")).toBeUndefined();
    expect(selectionOfKey("buttons/script:x")).toEqual({ card: "buttons" });
  });

  it("selects what the URL names when the canvas is made, and writes each selection back (fails when a reload loses the selected variant)", () => {
    vi.stubGlobal("useDmsState", <T>(_key: string, init: () => T) =>
      ref(init()),
    );
    const mode = ref<MockupMode>("components");
    const component = ref<string | undefined>("buttons/button:neutral-ghost");
    const canvas = useComponentsCanvas({ name: "shop", mode, component });

    expect(canvas.selected.value).toEqual({
      card: "buttons",
      variant: { atom: "button", variant: "neutral-ghost" },
      state: "rest",
    });

    canvas.select({ card: "table_view" });
    expect(component.value).toBe("table_view");
    canvas.select(undefined);
    expect(component.value).toBeUndefined();
  });
});

describe("the modes the workbench draws", () => {
  it("draws only Pages until it is mounted in the browser, then every mode opened (fails when the server renders the Components canvas, which needs the DOM)", () => {
    const opened = new Set<MockupMode>(["components"]);
    expect(drawnModes(opened, false)).toEqual([]);
    expect(drawnModes(new Set<MockupMode>(["pages", "design"]), false)).toEqual(
      ["pages"],
    );
    expect(drawnModes(opened, true)).toEqual(["components"]);
  });
});
