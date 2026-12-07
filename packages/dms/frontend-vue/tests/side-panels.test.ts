// @vitest-environment jsdom
import {
  createHead as createClientHead,
  renderDOMHead,
} from "@unhead/vue/client";
import {
  createHead as createServerHead,
  renderSSRHead,
} from "@unhead/vue/server";
import {
  createApp,
  createSSRApp,
  defineComponent,
  h,
  nextTick,
  onMounted,
  ref,
  type App,
  type Component,
  type FunctionalComponent,
  type Ref,
} from "vue";
import { renderToString } from "vue/server-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dmsAppContext, emptyApp } from "./fixtures/dmsAppContext";
import DashboardFrame from "../layers/dms-layout/app/entries/components/layout/DashboardFrame";
import SidePanelHost from "../layers/dms-layout/app/entries/components/layout/SidePanelHost";
import {
  readSidePanelPreferences,
  SIDE_PANEL_COOKIE,
  type SidePanelPreferences,
  useSidePanelRoom,
} from "../layers/dms-ui/app/entries/composables/layout/sidePanelState";
import { SIDE_PANEL_KEYBOARD_STEP_PX } from "../layers/dms-layout/app/entries/composables/layout/useSidePanelWidth";
import {
  registerSidePanel,
  resolveSidePanelWidthBounds,
  type SidePanel,
  unregisterSidePanel,
  useAppSidePanels,
} from "../layers/dms-ui/app/composables/useAppSidePanels";
import { useSidePanel } from "../layers/dms-ui/app/composables/useSidePanel";
import {
  installShellRuntime,
  registerShellUi,
} from "./helpers/live-shell-runtime";
import { engine } from "./helpers/api-data-runtime";
import {
  FOLD_RAIL_WIDTH,
  isInSidePanelRoom,
  mountFoldedRail,
  type RailMarker,
} from "./helpers/side-rail";

const PANEL_COMPONENT = "DemoSidePanel";
const DESKTOP_QUERY = "(min-width: 1024px)";
const WIDTH_VARIABLE = "--dms-side-panel-width";
const RAIL_VARIABLE = "--dms-side-rail-width";
const TOP_VARIABLE = "--dms-side-panel-top";
const DEFAULT_WIDTH = 440;
const OVERLAYS_STATE_KEY = "dms-app-overlays";

let isDesktop: boolean;
let mountedPanels: number;
let app: App | undefined;
let head: ReturnType<typeof createClientHead> | undefined;
let disposeRuntime: () => void;

const useDmsState = engine.useDmsState;
const useDmsCookie = engine.useDmsCookie;

function preferences(): SidePanelPreferences {
  return readSidePanelPreferences(useDmsCookie(SIDE_PANEL_COOKIE).value);
}

function storePreferences(
  value: Parameters<typeof readSidePanelPreferences>[0],
): void {
  useDmsCookie<unknown>(SIDE_PANEL_COOKIE).value = value;
}

function panel(id: string, extra: Partial<SidePanel> = {}): SidePanel {
  return { id, component: PANEL_COMPONENT, ...extra };
}

const PanelBody = defineComponent({
  setup() {
    onMounted(() => {
      mountedPanels += 1;
    });
    return () => h("section", { "data-panel-body": "" }, "Assistant");
  },
});

const Group: FunctionalComponent = (_, { attrs, slots }) =>
  h("div", { ...attrs, "data-group": "" }, slots.default?.());

/** Nuxt UI's dashboard panel: its `ui.body` classes go on the element around the body slot. */
const Panel: FunctionalComponent<{ ui?: { body?: string } }> = (
  props,
  { slots },
) =>
  h("div", { "data-page-panel": "" }, [
    slots.header?.(),
    h("div", { "data-body": "", class: props.ui?.body }, slots.body?.()),
    slots.footer?.(),
  ]);

function stubMatchMedia(): void {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query === DESKTOP_QUERY && isDesktop,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

function withStubs(target: App): App {
  registerShellUi(target);
  target.component("UDashboardGroup", Group);
  target.component("UDashboardPanel", Panel);
  target.component("UContainer", (_, { slots }) => h("div", slots.default?.()));
  target.component("DmsAppWidgetsDock", () => null);
  target.component(PANEL_COMPONENT, PanelBody);
  return target;
}

/**
 * The app runtime's shape: overlays (the side panel host) first, then the
 * routed layout, keyed so that another layout mounts another frame.
 */
function appRoot(layout: Ref<string>, page: Ref<string>): Component {
  return {
    render: () => [
      h(SidePanelHost),
      h(DashboardFrame, { key: layout.value }, () =>
        h("article", { key: page.value }, page.value),
      ),
    ],
  };
}

function mount(root: Component): HTMLElement {
  const host = document.createElement("div");
  document.body.append(host);
  head = createClientHead();
  app = withStubs(createApp(root)).use(head);
  app.mount(host);
  return host;
}

function mountApp(layout = ref("default"), page = ref("home")): HTMLElement {
  return mount(appRoot(layout, page));
}

async function render(
  root: Component,
): Promise<{ markup: string; htmlAttrs: string }> {
  const serverHead = createServerHead();
  const markup = await renderToString(
    withStubs(createSSRApp(root)).use(serverHead),
  );
  const { htmlAttrs } = await renderSSRHead(serverHead);
  return { markup, htmlAttrs };
}

function renderApp(): Promise<{ markup: string; htmlAttrs: string }> {
  return render(appRoot(ref("default"), ref("home")));
}

/** Lets the rail observer and Vue settle, then writes the head to `<html>`. */
async function settle(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve));
  if (head) await renderDOMHead(head);
}

function rootStyle(variable: string): string {
  return document.documentElement.style.getPropertyValue(variable);
}

function aside(host: ParentNode): HTMLElement | null {
  return host.querySelector<HTMLElement>("[data-dms-side-panel]");
}

function group(host: ParentNode): HTMLElement | null {
  return host.querySelector<HTMLElement>("[data-group]");
}

function expectRoomBelowHeader(root: ParentNode): void {
  const header = root.querySelector("[data-dms-persistent-header]");
  expect(header).not.toBeNull();
  expect(isInSidePanelRoom(header)).toBe(false);
  expect(isInSidePanelRoom(root.querySelector("article"))).toBe(true);
}

function press(target: Element | null | undefined, key: string): void {
  target?.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
}

beforeEach(async () => {
  isDesktop = true;
  mountedPanels = 0;
  disposeRuntime = await installShellRuntime();
  storePreferences(null);
  engine.useDmsState<{ _id: string } | null>("dms-user", () => null).value = {
    _id: "panel-user",
  };
  stubMatchMedia();
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  head = undefined;
  document.body.innerHTML = "";
  document.documentElement.removeAttribute("style");
  disposeRuntime();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("side panel registry", () => {
  it("upserts by id and removes on unregister", () => {
    const { panels } = useAppSidePanels();
    registerSidePanel(panel("a"));
    registerSidePanel(panel("b"));
    registerSidePanel(panel("a", { ariaLabel: "Again" }));
    expect(panels.value.map((entry) => entry.id)).toEqual(["b", "a"]);
    expect(panels.value[1]?.ariaLabel).toBe("Again");
    unregisterSidePanel("b");
    expect(panels.value.map((entry) => entry.id)).toEqual(["a"]);
  });

  it("holds plain data that survives the SSR payload", () => {
    const { panels } = useAppSidePanels();
    registerSidePanel(panel("a", { ariaLabel: "$demo.title", maxWidth: 600 }));
    expect(JSON.parse(JSON.stringify(panels.value))).toEqual(panels.value);
  });

  it("applies the width defaults and keeps the default inside the bounds", () => {
    expect(resolveSidePanelWidthBounds(panel("a"))).toEqual({
      defaultWidth: DEFAULT_WIDTH,
      minWidth: 320,
      maxWidth: 720,
    });
    expect(
      resolveSidePanelWidthBounds(
        panel("a", { defaultWidth: 900, maxWidth: 600 }),
      ),
    ).toEqual({ defaultWidth: 600, minWidth: 320, maxWidth: 600 });
  });

  it("mounts the side panel host as an app overlay", async () => {
    const { default: plugin } =
      await import("../layers/dms-layout/app/plugins/side-panel-host");
    await plugin(dmsAppContext(emptyApp()));
    expect(useDmsState(OVERLAYS_STATE_KEY).value).toEqual(["DmsSidePanelHost"]);
  });
});

describe("useSidePanel", () => {
  it("opens, closes and toggles, keeping the state in the cookie", () => {
    const assistant = useSidePanel("assistant");
    expect(assistant.isOpen.value).toBe(false);
    assistant.open();
    expect(assistant.isOpen.value).toBe(true);
    expect(preferences().openId).toBe("assistant");
    assistant.toggle();
    expect(preferences().openId).toBeNull();
    assistant.toggle();
    assistant.close();
    expect(assistant.isOpen.value).toBe(false);
  });

  it("keeps one panel open: opening one closes the other", () => {
    const first = useSidePanel("first");
    const second = useSidePanel("second");
    first.open();
    second.open();
    expect(first.isOpen.value).toBe(false);
    expect(second.isOpen.value).toBe(true);
    first.close();
    expect(second.isOpen.value).toBe(true);
  });

  it("shares the state between callers of the same id", () => {
    useSidePanel("assistant").open();
    expect(useSidePanel("assistant").isOpen.value).toBe(true);
  });

  it("reads a malformed cookie as nothing open", () => {
    storePreferences("garbage");
    expect(useSidePanel("assistant").isOpen.value).toBe(false);
    storePreferences({ openId: 3, widths: { a: "wide", b: 500 } });
    expect(preferences()).toEqual({ openId: null, widths: { b: 500 } });
  });
});

describe("side panel host on the server", () => {
  it("renders the open panel under the header's default height, its width kept free below a full-width header (fails when the whole frame shrinks, header included, or the panel is drawn from the top of the window)", async () => {
    registerSidePanel(panel("a", { ariaLabel: "Assistant" }));
    storePreferences({ openId: "a", widths: { a: 500 } });
    const { markup, htmlAttrs } = await renderApp();
    expect(markup).toContain('aria-label="Assistant"');
    expect(markup).toContain("data-panel-body");
    expect(htmlAttrs).toContain(`${TOP_VARIABLE}:var(--ui-header-height)`);

    const page = document.createElement("div");
    page.innerHTML = markup;
    expect(aside(page)?.style.getPropertyValue(WIDTH_VARIABLE)).toBe("500px");
    expect(group(page)?.style.getPropertyValue(WIDTH_VARIABLE)).toBe("500px");
    expectRoomBelowHeader(page);
  });

  it("renders nothing, and reserves nothing, when no panel is open", async () => {
    registerSidePanel(panel("a"));
    const { markup } = await renderApp();
    expect(markup).not.toContain("data-dms-side-panel");
    const page = document.createElement("div");
    page.innerHTML = markup;
    expect(group(page)?.style.getPropertyValue(WIDTH_VARIABLE)).toBe("");
  });

  it("renders nothing for a signed-out visitor or an unregistered panel", async () => {
    storePreferences({ openId: "gone", widths: {} });
    expect((await renderApp()).markup).not.toContain("data-dms-side-panel");
    registerSidePanel(panel("a"));
    storePreferences({ openId: "a", widths: {} });
    engine.useDmsUserSession().user.value = null;
    expect((await renderApp()).markup).not.toContain("data-dms-side-panel");
  });
});

describe("the room a frame keeps", () => {
  const Headless = defineComponent({
    setup() {
      const { vars } = useSidePanelRoom({ fallbackTop: "3rem" });
      return () => h("main", { style: vars.value });
    },
  });

  it("starts the panel at the fallback on the server and at the top of the window once a frame with no header mounted (fails when a page without a header keeps the panel below the server's guess)", async () => {
    expect((await render(Headless)).htmlAttrs).toContain(
      `${TOP_VARIABLE}:3rem`,
    );

    mount(Headless);
    await settle();
    expect(rootStyle(TOP_VARIABLE)).toBe("0px");
  });

  it("starts the panel at the header's bottom edge, follows it when the window resizes, and lets go when the frame unmounts (fails when the panel covers the header or keeps the server's guess)", async () => {
    let headerBottom = 92;
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
      function (this: Element) {
        return this.firstElementChild?.hasAttribute(
          "data-dms-persistent-header",
        )
          ? new DOMRect(0, 0, 1200, headerBottom)
          : new DOMRect();
      },
    );
    registerSidePanel(panel("a"));
    useSidePanel("a").open();
    mountApp();
    await settle();
    expect(rootStyle(TOP_VARIABLE)).toBe("92px");

    headerBottom = 140;
    window.dispatchEvent(new Event("resize"));
    await settle();
    expect(rootStyle(TOP_VARIABLE)).toBe("140px");

    app?.unmount();
    app = undefined;
    await settle();
    expect(rootStyle(TOP_VARIABLE)).toBe("");
  });

  it("docks the panel under the header, next to a module's rail, above the frame the app draws after it (fails when the panel starts at the top of the window, sits under the rail, or the full-width frame covers it)", () => {
    registerSidePanel(panel("a"));
    useSidePanel("a").open();
    const host = mountApp();
    expect(aside(host)?.className.split(" ")).toEqual(
      expect.arrayContaining([
        "lg:top-(--dms-side-panel-top,0px)",
        "end-(--dms-side-rail-width,0px)",
        "lg:z-10",
      ]),
    );
  });

  it.each<RailMarker>(["attribute", "assistant-class"])(
    "keeps a module's rail, marked by its %s, clear of the page from the moment it is drawn until it goes (fails when the rail covers the page)",
    async (marker) => {
      registerSidePanel(panel("a"));
      const host = mountApp();
      await settle();
      expect(rootStyle(RAIL_VARIABLE)).toBe("0px");

      const { remove } = mountFoldedRail(marker);
      await settle();
      expect(rootStyle(RAIL_VARIABLE)).toBe(`${FOLD_RAIL_WIDTH}px`);
      expect(group(host)?.getAttribute("style")).toBeNull();
      expectRoomBelowHeader(host);

      remove();
      await settle();
      expect(rootStyle(RAIL_VARIABLE)).toBe("0px");
    },
  );
});

describe("side panel host", () => {
  it("docks the panel at its width, the page below the full-width header keeping the same room free (fails when the frame keeps no room or shrinks its header)", async () => {
    registerSidePanel(panel("a"));
    const host = mountApp();
    expect(aside(host)).toBeNull();
    expect(group(host)?.getAttribute("style")).toBeNull();

    useSidePanel("a").open();
    await nextTick();
    const width = `${DEFAULT_WIDTH}px`;
    expect(aside(host)?.style.getPropertyValue(WIDTH_VARIABLE)).toBe(width);
    expect(group(host)?.style.getPropertyValue(WIDTH_VARIABLE)).toBe(width);
    expect(aside(host)?.querySelector("[data-panel-body]")).not.toBeNull();
    expectRoomBelowHeader(host);

    useSidePanel("a").close();
    await nextTick();
    expect(group(host)?.style.getPropertyValue(WIDTH_VARIABLE)).toBe("");
  });

  it("hides the panel on pages with no surface that keeps room for it (fails when a bare preview shows the panel)", async () => {
    registerSidePanel(panel("a"));
    useSidePanel("a").open();
    const host = mountApp();
    const wrapper = host.querySelector("[data-dms-side-panel-host]");
    expect(wrapper?.className).toContain(
      "[body:not(:has([data-dms-docks-side-panel]))_&]:hidden",
    );
  });

  it("keeps the panel mounted across pages and layout changes", async () => {
    const layout = ref("default");
    const page = ref("home");
    registerSidePanel(panel("a"));
    useSidePanel("a").open();
    const host = mountApp(layout, page);
    const frame = group(host);
    page.value = "orders";
    await nextTick();
    layout.value = "settings";
    await nextTick();
    expect(group(host)).not.toBe(frame);
    expect(host.querySelector("article")?.textContent).toBe("orders");
    expect(mountedPanels).toBe(1);
  });

  it("resizes from the keyboard and stores the width in the cookie", async () => {
    registerSidePanel(panel("a"));
    useSidePanel("a").open();
    const host = mountApp();
    const handle = host.querySelector("[data-dms-side-panel-handle]");
    press(handle, "ArrowLeft");
    await nextTick();
    const widened = DEFAULT_WIDTH + SIDE_PANEL_KEYBOARD_STEP_PX;
    expect(handle?.getAttribute("aria-valuenow")).toBe(String(widened));
    expect(preferences().widths.a).toBe(widened);
    expect(group(host)?.style.getPropertyValue(WIDTH_VARIABLE)).toBe(
      `${widened}px`,
    );
    press(handle, "End");
    await nextTick();
    expect(handle?.getAttribute("aria-valuenow")).toBe("720");
    handle?.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    await nextTick();
    expect(preferences().widths.a).toBe(DEFAULT_WIDTH);
  });

  it("moves the page with the dragged handle and stores the width on release", async () => {
    Object.defineProperty(HTMLElement.prototype, "setPointerCapture", {
      configurable: true,
      value: () => {},
    });
    registerSidePanel(panel("a"));
    useSidePanel("a").open();
    const host = mountApp();
    const handle = host.querySelector("[data-dms-side-panel-handle]");
    const pointer = (type: string, clientX: number) =>
      handle?.dispatchEvent(new MouseEvent(type, { clientX, bubbles: true }));
    pointer("pointerdown", 1000);
    pointer("pointermove", 900);
    await nextTick();
    expect(group(host)?.style.getPropertyValue(WIDTH_VARIABLE)).toBe("540px");
    expect(preferences().widths.a).toBeUndefined();
    pointer("pointerup", 900);
    await nextTick();
    expect(preferences().widths.a).toBe(540);
  });

  it("reads back a stored width, clamped to the panel's bounds", async () => {
    storePreferences({ openId: "a", widths: { a: 9999 } });
    registerSidePanel(panel("a", { maxWidth: 600 }));
    const host = mountApp();
    expect(aside(host)?.style.getPropertyValue(WIDTH_VARIABLE)).toBe("600px");
  });

  it("does not close the docked panel on Escape", async () => {
    registerSidePanel(panel("a"));
    useSidePanel("a").open();
    const host = mountApp();
    press(aside(host), "Escape");
    expect(useSidePanel("a").isOpen.value).toBe(true);
  });
});

describe("side panel host below lg", () => {
  beforeEach(() => {
    isDesktop = false;
  });

  it("turns into a sheet over the page, above a backdrop", async () => {
    registerSidePanel(panel("a"));
    useSidePanel("a").open();
    const host = mountApp();
    const backdrop = host.querySelector("[data-dms-side-panel-backdrop]");
    expect(aside(host)?.className).toContain("max-lg:z-50");
    expect(backdrop?.className).toContain("lg:hidden");
    expect(document.activeElement).toBe(aside(host));
  });

  it("closes the panel on a backdrop click or Escape", async () => {
    registerSidePanel(panel("a"));
    const { open, isOpen } = useSidePanel("a");
    open();
    const host = mountApp();
    host.querySelector<HTMLElement>("[data-dms-side-panel-backdrop]")?.click();
    expect(isOpen.value).toBe(false);
    open();
    await nextTick();
    press(aside(host), "Escape");
    expect(isOpen.value).toBe(false);
  });

  it("gives focus back to where it was once the sheet closes", async () => {
    const launcher = document.createElement("button");
    document.body.append(launcher);
    launcher.focus();
    registerSidePanel(panel("a"));
    const { open, close } = useSidePanel("a");
    mountApp();
    open();
    await nextTick();
    expect(document.activeElement).not.toBe(launcher);
    close();
    await nextTick();
    expect(document.activeElement).toBe(launcher);
  });
});
