// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp, defineComponent, h, nextTick, ref, type App } from "vue";
import MockupDrawer from "../layers/dms-ui/app/entries/components/block-preview/MockupDrawer";
import {
  DRAWERS,
  type DrawerSide,
  useDrawerLayout,
} from "../layers/dms-ui/app/entries/composables/block-preview/useDrawerLayout";
import { defined } from "./helpers/defined";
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
              closeLabel: "close",
              icon: "i-ph-pencil-simple",
              shortLabel: "Edition",
              shortcut: side === "left" ? "left_panel" : "right_panel",
              resizeLabel: "resize",
            },
            {
              default: () => [h("p", { "data-content": "" }, "content")],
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
  find(root, "[data-dms-drawer-body]").style.width;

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

describe("a drawer's resize edge", () => {
  it.each([
    ["left", "-end-1"],
    ["right", "-start-1"],
  ] as const)(
    "sits outside the rail, on the edge of the %s drawer that faces the canvas, and is no part of the panel's content (fails when the edge stays inside the body, between the rail and the panel)",
    async (side, offset) => {
      const root = await mount(side);
      const aside = find(root, "[data-dms-drawer]");
      const edge = find(root, "[data-dms-drawer-resize]");

      expect(edge.parentElement).toBe(aside);
      expect(edge.closest("[data-dms-drawer-body]")).toBeNull();
      expect(edge.classList.contains(offset)).toBe(true);
      const rail = defined(aside.firstElementChild);
      expect(rail.contains(find(root, "[data-dms-drawer-toggle]"))).toBe(true);
      expect(rail.contains(edge)).toBe(false);
    },
  );

  it("leaves a folded drawer with its rail alone (fails when a folded drawer keeps an edge to resize nothing)", async () => {
    const root = await mount("right");
    find(root, "[data-dms-drawer-toggle]").click();
    await nextTick();

    expect(root.querySelector("[data-dms-drawer-resize]")).toBeNull();
  });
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

  it.each([
    [
      "folds",
      (root: HTMLElement) => find(root, "[data-dms-drawer-toggle]").click(),
    ],
    ["goes away", () => app?.unmount()],
  ])(
    "ends the drag and keeps its width when the drawer %s during it (fails when only the edge, which is gone by then, ends a drag)",
    async (_how, leave) => {
      const root = await mount("left");
      const edge = find(root, "[data-dms-drawer-resize]");
      pointer(edge, "pointerdown", 300);
      pointer(edge, "pointermove", 340);

      leave(root);
      await nextTick();

      expect(localStorage.getItem("dms-mockup-left-panel-width")).toBe("296");
    },
  );
});

const rail = (root: HTMLElement) => find(root, "[data-dms-drawer-toggle]");
const caretOf = (root: HTMLElement) =>
  rail(root).querySelector("[name^='i-ph-caret']")?.getAttribute("name");

async function click(root: HTMLElement): Promise<void> {
  rail(root).click();
  await nextTick();
  await nextTick();
}

describe("a drawer's fold", () => {
  it.each(["left", "right"] as const)(
    "keeps its rail while open, folds on a click of it and opens again on a second, on the %s (fails when the open drawer has no rail, or the rail is a second element that takes the click's place)",
    async (side) => {
      const root = await mount(side);
      const button = rail(root);
      expect(root.querySelector("[data-content]")).not.toBeNull();
      expect(root.querySelectorAll("[data-dms-drawer-toggle]")).toHaveLength(1);
      expect(root.querySelector("[data-dms-drawer-rail]")).toBeNull();

      await click(root);
      expect(root.querySelector("[data-content]")).toBeNull();
      expect(
        root.querySelector(`[data-dms-drawer-rail="${side}"]`),
      ).not.toBeNull();
      expect(rail(root)).toBe(button);

      await click(root);
      expect(root.querySelector("[data-content]")).not.toBeNull();
      expect(root.querySelector(`[data-dms-drawer="${side}"]`)).not.toBeNull();
      expect(rail(root)).toBe(button);
    },
  );

  it("keeps the focus on the rail through a fold and an unfold (fails when the focus drops to the body, or moves to a button that replaces the rail)", async () => {
    const root = await mount("left");
    const button = rail(root);
    button.focus();
    await click(root);
    expect(document.activeElement).toBe(button);
    await click(root);
    expect(document.activeElement).toBe(button);
  });

  it("puts the rail on the edge facing the canvas: the end of a left drawer, the start of a right one (fails when both rails sit on the same side)", async () => {
    const left = await mount("left");
    const leftAside = find(left, "[data-dms-drawer]");
    expect(leftAside.className).toContain("flex-row-reverse");
    expect(leftAside.firstElementChild?.contains(rail(left))).toBe(true);

    const right = await mount("right");
    const rightAside = find(right, "[data-dms-drawer]");
    expect(rightAside.className).not.toContain("flex-row-reverse");
    expect(rightAside.firstElementChild?.contains(rail(right))).toBe(true);
  });

  it.each([
    ["left", "i-ph-caret-right", "i-ph-caret-left"],
    ["right", "i-ph-caret-left", "i-ph-caret-right"],
  ] as const)(
    "flips the %s rail's caret, aria-expanded, name, tooltip and hook between folded and open (fails when the caret keeps pointing one way, or the open rail keeps the folded name)",
    async (side, folded, open) => {
      const root = await mount(side);
      expect(caretOf(root)).toBe(open);
      expect(rail(root).getAttribute("aria-expanded")).toBe("true");
      expect(rail(root).getAttribute("aria-label")).toBe("close");
      expect(find(root, "[data-tip]").dataset.tip).toBe("close");
      expect(rail(root).dataset.dmsMockupPanelClose).toBe(side);
      expect(rail(root).dataset.dmsMockupPanelOpen).toBeUndefined();
      expect(find(root, "[data-dms-drawer]").getAttribute("aria-label")).toBe(
        "panel",
      );

      await click(root);
      expect(caretOf(root)).toBe(folded);
      expect(rail(root).getAttribute("aria-expanded")).toBe("false");
      expect(rail(root).getAttribute("aria-label")).toBe("open");
      expect(find(root, "[data-tip]").dataset.tip).toBe("open");
      expect(rail(root).dataset.dmsMockupPanelOpen).toBe(side);
      expect(rail(root).dataset.dmsMockupPanelClose).toBeUndefined();
    },
  );

  it("folds to one button that fills the rail, names the drawer vertically and tips its shortcut (fails when only a small icon at the top of the rail opens it, the rail has no tooltip, or the button shows the arrow cursor)", async () => {
    const root = await mount("left");
    await click(root);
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

describe("when browser storage is denied", () => {
  it("mounts, toggles and resizes without error when accessing window.localStorage throws", async () => {
    const original = Object.getOwnPropertyDescriptor(window, "localStorage");
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      get() {
        throw new Error("storage denied");
      },
    });
    try {
      const root = await mount("left");
      expect(width(root)).toBe("256px");
      await key(root, "ArrowRight", 1);
      expect(width(root)).toBe("272px");
      find(root, "[data-dms-drawer-toggle]").click();
      await nextTick();
      expect(
        root.querySelector('[data-dms-drawer-rail="left"]'),
      ).not.toBeNull();
    } finally {
      if (original) Object.defineProperty(window, "localStorage", original);
    }
  });
});
