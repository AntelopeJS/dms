// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp, defineComponent, h, nextTick, ref, type App } from "vue";
import MockupDrawer from "../layers/dms-ui/app/entries/components/block-preview/MockupDrawer";
import MockupDrawerToggle from "../layers/dms-ui/app/entries/components/block-preview/MockupDrawerToggle";
import {
  DRAWERS,
  type DrawerSide,
  useDrawerLayout,
} from "../layers/dms-ui/app/entries/composables/block-preview/useDrawerLayout";
import { UButton, UIcon } from "./helpers/mockup-runtime";

/** Stands in for Nuxt UI's tooltip: its text and keys as attributes on a wrapper. */
const UTooltip = defineComponent({
  props: { text: String, kbds: Array<string> },
  setup(props, { slots }) {
    return () =>
      h(
        "span",
        {
          "data-tip": props.text,
          "data-tip-kbds": (props.kbds ?? []).join(" "),
        },
        slots.default?.(),
      );
  },
});

const DRAWER_OF: Record<DrawerSide, (typeof DRAWERS)[keyof typeof DRAWERS]> = {
  left: DRAWERS.pagesLeft,
  right: DRAWERS.pagesRight,
};

let app: App | undefined;
let host: HTMLElement | undefined;

async function mount(side: DrawerSide): Promise<HTMLElement> {
  app?.unmount();
  host?.remove();
  const root = document.createElement("div");
  host = root;
  document.body.append(root);
  app = createApp(
    defineComponent({
      setup() {
        const layout = useDrawerLayout(DRAWER_OF[side]);
        return () =>
          h(
            MockupDrawer,
            {
              side,
              layout,
              label: "panel",
              openLabel: "open",
              icon: "i-ph-pencil-simple",
              shortLabel: "Edition",
              shortcut: side === "left" ? "left_panel" : "right_panel",
              resizeLabel: "resize",
            },
            {
              default: () => [
                h("p", { "data-content": "" }, "content"),
                h(MockupDrawerToggle, { label: "fold" }),
              ],
            },
          );
      },
    }),
  );
  app.component("UButton", UButton);
  app.component("UIcon", UIcon);
  app.component("UTooltip", UTooltip);
  app.mount(root);
  await nextTick();
  await nextTick();
  return root;
}

const find = (root: HTMLElement, selector: string): HTMLElement => {
  const found = root.querySelector<HTMLElement>(selector);
  if (!found) throw new Error(`nothing matches ${selector}`);
  return found;
};
const width = (root: HTMLElement) =>
  find(root, "[data-dms-drawer]").style.width;

async function key(root: HTMLElement, name: string, times = 1): Promise<void> {
  const edge = find(root, "[data-dms-drawer-resize]");
  for (let at = 0; at < times; at += 1) {
    edge.dispatchEvent(new KeyboardEvent("keydown", { key: name }));
  }
  await nextTick();
}

function pointer(edge: HTMLElement, type: string, clientX: number): void {
  edge.dispatchEvent(new MouseEvent(type, { clientX, bubbles: true }));
}

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("useDmsState", (_key: string, init: () => string) =>
    ref(init()),
  );
  vi.stubGlobal("useDmsCookie", () => ref("other"));
  vi.stubGlobal("isDmsHydrating", () => false);
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  host?.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("a drawer's width", () => {
  it("grows when its edge moves toward the canvas, by a drag or the arrows, on either side (fails when a right drawer shrinks as its edge is pulled into the canvas)", async () => {
    const left = await mount("left");
    const leftEdge = find(left, "[data-dms-drawer-resize]");
    pointer(leftEdge, "pointerdown", 300);
    pointer(leftEdge, "pointermove", 340);
    pointer(leftEdge, "pointerup", 340);
    await nextTick();
    expect(width(left)).toBe("296px");
    await key(left, "ArrowRight");
    expect(width(left)).toBe("312px");

    const right = await mount("right");
    const rightEdge = find(right, "[data-dms-drawer-resize]");
    pointer(rightEdge, "pointerdown", 900);
    pointer(rightEdge, "pointermove", 860);
    pointer(rightEdge, "pointerup", 860);
    await nextTick();
    expect(width(right)).toBe("360px");
    await key(right, "ArrowLeft");
    expect(width(right)).toBe("376px");
    await key(right, "ArrowRight", 2);
    expect(width(right)).toBe("344px");
  });

  it("stays within its bounds and is kept once a drag ends, not while it moves (fails when it leaves its bounds or writes the storage on every move)", async () => {
    const root = await mount("right");
    const edge = find(root, "[data-dms-drawer-resize]");
    const storageKey = "dms-mockup-right-panel-width";
    pointer(edge, "pointerdown", 900);
    pointer(edge, "pointermove", 0);
    await nextTick();
    expect(width(root)).toBe("480px");
    expect(localStorage.getItem(storageKey)).toBeNull();
    pointer(edge, "pointerup", 0);
    expect(localStorage.getItem(storageKey)).toBe("480");

    await key(root, "ArrowRight", 40);
    expect(width(root)).toBe("280px");
    expect(
      find(root, "[data-dms-drawer-resize]").getAttribute("aria-valuemin"),
    ).toBe("280");
  });
});

describe("a drawer's resize edge", () => {
  const line = (root: HTMLElement) =>
    find(root, "[data-dms-drawer-resize] [aria-hidden='true']");

  it("draws the Assistant panel's handle: a thin line that turns primary on hover and focus, an east-west cursor, and no tinted band (fails when the edge keeps its column cursor or its wide hover band)", async () => {
    const root = await mount("right");
    const edge = find(root, "[data-dms-drawer-resize]");

    expect(edge.className).toContain("cursor-ew-resize");
    expect(edge.className).toContain("touch-none");
    expect(edge.className).not.toContain("hover:bg-primary/30");
    expect(line(root).className).toContain("w-0.5");
    expect(line(root).className).toContain("group-hover/handle:bg-primary");
    expect(line(root).className).toContain(
      "group-focus-visible/handle:bg-primary",
    );
  });

  it("keeps the line primary for as long as a drag runs, and drops it when the drag ends (fails when the line only shows on hover, or stays lit after the pointer is released)", async () => {
    const root = await mount("right");
    const edge = find(root, "[data-dms-drawer-resize]");
    const lit = () => line(root).classList.contains("bg-primary");

    expect(lit()).toBe(false);
    pointer(edge, "pointerdown", 900);
    await nextTick();
    expect(lit()).toBe(true);
    pointer(edge, "pointermove", 860);
    await nextTick();
    expect(lit()).toBe(true);
    pointer(edge, "pointerup", 860);
    await nextTick();
    expect(lit()).toBe(false);
  });

  it("drops the line when the drag is cancelled (fails when only a release ends it)", async () => {
    const root = await mount("left");
    const edge = find(root, "[data-dms-drawer-resize]");

    pointer(edge, "pointerdown", 300);
    pointer(edge, "pointercancel", 300);
    await nextTick();

    expect(line(root).classList.contains("bg-primary")).toBe(false);
  });
});

describe("a drawer's fold", () => {
  it("folds to a rail from the toggle inside it, opens again from the rail's button, and hands the focus to the toggle that takes the place of the one clicked (fails when the rail cannot open it or the focus drops to the body)", async () => {
    const root = await mount("left");
    find(root, "[data-dms-drawer-toggle]").click();
    await nextTick();
    await nextTick();
    expect(root.querySelector("[data-content]")).toBeNull();
    const open = find(
      root,
      '[data-dms-drawer-rail="left"] [data-dms-drawer-toggle]',
    );
    expect(open.getAttribute("aria-label")).toBe("open");
    expect(document.activeElement).toBe(open);

    open.click();
    await nextTick();
    await nextTick();
    expect(root.querySelector("[data-content]")).not.toBeNull();
    expect(document.activeElement).toBe(
      find(root, "[data-dms-drawer] [data-dms-drawer-toggle]"),
    );
  });

  it("folds to one button that fills the rail, names the drawer vertically and tips its shortcut (fails when only a small icon at the top of the rail opens it, the rail has no tooltip, or the button shows the arrow cursor)", async () => {
    const root = await mount("left");
    find(root, "[data-dms-drawer-toggle]").click();
    await nextTick();
    await nextTick();
    const rail = find(root, '[data-dms-drawer-rail="left"]');
    const buttons = rail.querySelectorAll("button");
    expect(buttons).toHaveLength(1);
    const band = buttons[0];
    if (!band) throw new Error("no band");
    expect(band.className).toContain("flex-1");
    expect(band.className).toContain("cursor-pointer");
    expect(band.getAttribute("aria-expanded")).toBe("false");
    expect(
      band.querySelector("[data-dms-drawer-rail-label]")?.textContent,
    ).toBe("Edition");
    const tip = find(rail, "[data-tip]");
    expect(tip.dataset.tip).toBe("open");
    expect(tip.dataset.tipKbds).toBe("[");

    band.querySelector<HTMLElement>("[data-dms-drawer-rail-label]")?.click();
    await nextTick();
    await nextTick();
    expect(root.querySelector("[data-content]")).not.toBeNull();
  });

  it("keeps the fold and the width in this browser, under the drawer's own keys (fails when a reload opens a folded drawer, resets its width, or another drawer reads them)", async () => {
    let root = await mount("left");
    await key(root, "ArrowRight", 2);
    find(root, "[data-dms-drawer-toggle]").click();
    await nextTick();
    expect(localStorage.getItem("dms-mockup-left-panel-folded")).toBe("true");
    expect(localStorage.getItem("dms-mockup-left-panel-width")).toBe("288");

    root = await mount("left");
    expect(root.querySelector('[data-dms-drawer-rail="left"]')).not.toBeNull();
    find(root, "[data-dms-drawer-toggle]").click();
    await nextTick();
    expect(width(root)).toBe("288px");

    root = await mount("right");
    expect(root.querySelector("[data-dms-drawer]")).not.toBeNull();
    expect(width(root)).toBe("320px");
  });

  it("opens at its initial width when the storage cannot be read (fails when a refused storage breaks the drawer)", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("storage refused");
    });
    const root = await mount("left");
    expect(width(root)).toBe("256px");
  });

  it("gives every drawer its own storage key (fails when two drawers share a width or a fold)", () => {
    const keys = Object.values(DRAWERS).map((drawer) => drawer.key);
    expect(new Set(keys).size).toBe(keys.length);
  });
});
