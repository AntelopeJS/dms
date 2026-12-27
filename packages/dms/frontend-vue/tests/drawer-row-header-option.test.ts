// @vitest-environment jsdom
/**
 * A module opening a drawer on a row of its own list (`useDrawer`) asks for
 * the DMS's row header with `rowHeader`, rather than importing the layer's
 * header component: the row's title, its position, previous / next and J / K,
 * as on a row action's drawer, patched as the drawer steps.
 *
 * @packageDocumentation
 */
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type Mock,
} from "vitest";
import { defineComponent, type Component } from "vue";
import RowHeader from "../layers/dms-ui/app/entries/components/containers/row/RowHeader";
import type { RowNavigation } from "../layers/dms-ui/app/types/row-navigation";
import type { DrawerOptions } from "../layers/dms-ui/app/composables/containers/types";
import { defined } from "./helpers/defined";

const Editor = defineComponent({ name: "KeyEditor", render: () => null });

interface CreatedDrawer {
  props: DrawerOptions;
  patch: Mock<(update: Partial<DrawerOptions>) => void>;
  settle: () => void;
}

let created: CreatedDrawer[];

beforeEach(() => {
  created = [];
  vi.stubGlobal("markRaw", <T>(value: T) => value);
  vi.stubGlobal("useOverlay", () => ({
    create: (_component: Component, { props }: { props: DrawerOptions }) => {
      let settle!: () => void;
      const opened = new Promise<void>((resolve) => {
        settle = resolve;
      });
      const patch = vi.fn<(update: Partial<DrawerOptions>) => void>();
      created.push({ props, patch, settle });
      return { open: () => opened, close: vi.fn(), patch };
    },
  }));
});

afterEach(() => {
  created.forEach(({ settle }) => settle());
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

const navigation = (index: number): RowNavigation => ({
  index,
  total: 12,
  hasPrev: index > 0,
  hasNext: index < 11,
  prev: vi.fn(),
  next: vi.fn(),
});

async function openDrawer(options: Partial<DrawerOptions>) {
  const { useDrawer } =
    await import("../layers/dms-ui/app/composables/containers/useDrawer");
  return useDrawer().open({ title: "Key", component: Editor, ...options });
}

/** What Reka renders for an open drawer, modal or confirmation. */
function drawDialog(): HTMLElement {
  const dialog = document.createElement("div");
  dialog.setAttribute("role", "dialog");
  dialog.setAttribute("data-dismissable-layer", "");
  dialog.dataset.state = "open";
  document.body.append(dialog);
  return dialog;
}

const pressKey = (key: string) =>
  window.dispatchEvent(new KeyboardEvent("keydown", { key }));

describe("useDrawer's row header", () => {
  it("draws the DMS's row header with the row's title and position", async () => {
    const steps = navigation(3);
    await openDrawer({
      rowHeader: {
        title: "billing.invoice.title",
        positionLabel: "$lang.keys.position",
        navigation: steps,
      },
    });
    const [{ props }] = created;
    expect(props.headerComponent).toBe(RowHeader);
    expect(props.headerComponentOptions).toMatchObject({
      part: "dms-row-drawer",
      heading: "billing.invoice.title",
      positionLabel: "$lang.keys.position",
      navigation: steps,
    });
    expect(props.rowHeader).toBeUndefined();
  });

  it("passes the title's look, the subtitle and the component", async () => {
    const Pills: Component = { name: "KeyPills", render: () => null };
    const drawer = await openDrawer({
      rowHeader: {
        title: "billing.invoice.title",
        titleClass: "font-mono",
        titleBreakAfter: ".",
        subtitle: "helio › billing",
        subtitleClass: "font-mono",
        component: Pills,
        componentOptions: { missing: 2 },
      },
    });
    const options = defined(defined(created[0]).props.headerComponentOptions);
    expect(options.headingClass).toMatch(/text-lg.* font-mono$/);
    expect(options).toMatchObject({
      headingBreakAfter: ".",
      subtitle: "helio › billing",
      subtitleClass: "font-mono",
      component: Pills,
      componentOptions: { missing: 2 },
    });
    drawer.patch({
      rowHeader: { title: "billing.total", subtitle: "helio › other" },
    });
    const patched = defined(defined(created[0]).patch.mock.lastCall)[0];
    expect(Object.keys(patched)).toEqual(["headerComponentOptions"]);
    expect(patched.headerComponentOptions).toMatchObject({
      heading: "billing.total",
      subtitle: "helio › other",
    });
    expect(patched.headerComponentOptions).toHaveProperty(
      "component",
      undefined,
    );
  });

  it("titles the header with the drawer's title without its own", async () => {
    await openDrawer({ rowHeader: {} });
    expect(defined(created[0]).props.headerComponentOptions).toMatchObject({
      heading: "Key",
    });
  });

  it("follows the row a patch steps to", async () => {
    const drawer = await openDrawer({
      rowHeader: { title: "First", navigation: navigation(0) },
    });
    const next = navigation(1);
    drawer.patch({
      componentOptions: { id: "k2" },
      rowHeader: { title: "Second", navigation: next },
    });
    const patched = defined(defined(created[0]).patch.mock.lastCall)[0];
    expect(Object.keys(patched).sort()).toEqual([
      "componentOptions",
      "headerComponentOptions",
    ]);
    expect(patched.componentOptions).toEqual({ id: "k2" });
    expect(patched.headerComponentOptions).toMatchObject({
      heading: "Second",
    });
    expect(patched.headerComponentOptions).toHaveProperty("navigation", next);
  });

  it("steps with J and K while open, and no more once closed", async () => {
    const first = navigation(2);
    const drawer = await openDrawer({ rowHeader: { navigation: first } });
    pressKey("j");
    expect(first.next).toHaveBeenCalledOnce();
    const second = navigation(3);
    drawer.patch({ rowHeader: { navigation: second } });
    pressKey("k");
    expect(second.prev).toHaveBeenCalledOnce();
    defined(created[0]).settle();
    await Promise.resolve();
    await Promise.resolve();
    pressKey("j");
    expect(second.next).not.toHaveBeenCalled();
  });

  it("keeps a drawer without one as it was", async () => {
    const drawer = await openDrawer({});
    expect(defined(created[0]).props.headerComponent).toBeUndefined();
    drawer.patch({ title: "Other" });
    expect(defined(created[0]).patch).toHaveBeenCalledWith({ title: "Other" });
  });
});

describe("J under another dialog", () => {
  it("steps only the drawer on top (fails when J reaches the drawer it covers)", async () => {
    const outer = navigation(3);
    await openDrawer({ rowHeader: { navigation: outer } });
    drawDialog();
    const inner = navigation(3);
    await openDrawer({ rowHeader: { navigation: inner } });
    const innerDialog = drawDialog();
    pressKey("j");
    expect(inner.next).toHaveBeenCalledOnce();
    expect(outer.next).not.toHaveBeenCalled();

    innerDialog.dataset.state = "closed";
    created[1]?.settle();
    await Promise.resolve();
    pressKey("j");
    expect(outer.next).toHaveBeenCalledOnce();
  });

  it("holds its steps under a confirmation (fails when J steps the row behind it)", async () => {
    const steps = navigation(3);
    await openDrawer({ rowHeader: { navigation: steps } });
    drawDialog();
    const confirmation = drawDialog();
    pressKey("j");
    expect(steps.next).not.toHaveBeenCalled();
    confirmation.remove();
    pressKey("j");
    expect(steps.next).toHaveBeenCalledOnce();
  });
});
