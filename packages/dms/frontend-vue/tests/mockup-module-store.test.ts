// @vitest-environment jsdom
import {
  createApp,
  h,
  nextTick,
  type App,
  type FunctionalComponent,
} from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import MockupModuleStore from "../layers/dms-ui/app/entries/components/block-preview/MockupModuleStore";
import type {
  PreviewNavigation,
  PreviewOutboundMessage,
  PreviewRenderMessage,
  PreviewStoreModule,
} from "../layers/dms-ui/app/entries/utils/blockPreview";
import type {
  MockupModule,
  MockupState,
} from "../layers/dms-ui/app/entries/utils/mockup";
import {
  mockupPage,
  mockupSpec,
  mockupState,
  mountViewer,
  rendered,
  stubMockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";

const parentWindow = {
  postMessage: vi.fn<(message: PreviewOutboundMessage) => void>(),
};

const FLEET: PreviewStoreModule = {
  id: "fleet",
  title: "Fleet",
  icon: "i-ph-truck",
  description: "Vans and drivers",
  pages: [
    { id: "vehicles", label: "Vehicles", icon: "i-ph-truck", ownerOnly: true },
    { id: "drivers", label: "Drivers", ownerOnly: true },
    { id: "fleet-notes", label: "Fleet notes", ownerOnly: false },
  ],
  settings: [],
  widgets: [],
};
const MAILING: PreviewStoreModule = {
  id: "mailing",
  title: "Mailing",
  icon: "i-ph-envelope-simple",
  package: "@antelopejs/dms-mailing",
  pages: [],
  settings: [{ title: "Senders", icon: "i-ph-paper-plane-tilt" }],
  widgets: ["workspace switcher"],
};

const UIcon: FunctionalComponent<{ name?: string }> = (props) =>
  h("i", { "data-icon": props.name });
UIcon.props = ["name"];
const DmsIconWell: FunctionalComponent<{ icon?: string }> = (props) =>
  h("span", { "data-well": props.icon });
DmsIconWell.props = ["icon"];
const DmsStatusPill: FunctionalComponent<{ label?: string }> = (props) =>
  h("span", { "data-pill": "" }, props.label);
DmsStatusPill.props = ["label"];

let app: App | undefined;
let host: HTMLElement;

beforeEach(() => {
  vi.stubGlobal("useI18n", () => ({ t: (key: string) => key }));
  Object.defineProperty(window, "parent", {
    value: parentWindow,
    configurable: true,
  });
  parentWindow.postMessage.mockClear();
  host = document.createElement("div");
  document.body.append(host);
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  host.remove();
  vi.unstubAllGlobals();
});

function mountStore(modules: PreviewStoreModule[]): void {
  app = createApp({
    render: () => h(MockupModuleStore, { modules }),
  });
  app.component("UIcon", UIcon);
  app.component("DmsIconWell", DmsIconWell);
  app.component("DmsStatusPill", DmsStatusPill);
  app.mount(host);
}

const card = (id: string) =>
  host.querySelector<HTMLElement>(`[data-dms-mockup-store-module="${id}"]`);

describe("the mockup's module store", () => {
  it("draws one card per installed module, in order, with its package or Custom module, its description and what it brings (fails when a module is left out, reordered, or a custom module shows a package)", () => {
    mountStore([FLEET, MAILING]);

    expect(
      [...host.querySelectorAll("[data-dms-mockup-store-module]")].map(
        (element) => element.getAttribute("data-dms-mockup-store-module"),
      ),
    ).toEqual(["fleet", "mailing"]);
    expect(card("fleet")?.textContent).toContain("Fleet");
    expect(card("fleet")?.textContent).toContain(
      "dms.mockup.store_custom_module",
    );
    expect(card("fleet")?.textContent).toContain("Vans and drivers");
    expect(card("fleet")?.textContent).not.toContain("@antelopejs");
    expect(card("mailing")?.textContent).toContain("@antelopejs/dms-mailing");
    expect(card("mailing")?.textContent).toContain("Senders");
    expect(card("mailing")?.textContent).toContain("workspace switcher");
    expect(
      card("fleet")?.querySelector("[data-dms-mockup-store-settings]"),
    ).toBeNull();
  });

  it("marks each page a module's root holds as owner only and no page that extends one elsewhere, and says a module that adds none adds none (fails when a module page is not marked, an extension page is, or an empty module lists a page)", () => {
    mountStore([FLEET, MAILING]);

    const pages = card("fleet")?.querySelectorAll(
      "[data-dms-mockup-store-page]",
    );
    expect([...(pages ?? [])].map((page) => page.textContent)).toEqual([
      expect.stringContaining("Vehicles"),
      expect.stringContaining("Drivers"),
      expect.stringContaining("Fleet notes"),
    ]);
    expect(
      [...(pages ?? [])].map(
        (page) =>
          page.querySelector("[data-dms-mockup-store-owner-only]") !== null,
      ),
    ).toEqual([true, true, false]);
    expect(
      card("fleet")
        ?.querySelector("[data-dms-mockup-store-owner-only]")
        ?.getAttribute("title"),
    ).toBe("/modules/fleet");
    expect(
      card("mailing")?.querySelector("[data-dms-mockup-store-page]"),
    ).toBeNull();
    expect(card("mailing")?.textContent).toContain("dms.mockup.store_no_pages");
  });

  it("opens the first page of a module that has pages when its card is picked, and nothing for a module that has none (fails when a click opens the wrong page, or a card without a page acts)", () => {
    mountStore([FLEET, MAILING]);

    card("fleet")?.querySelector<HTMLElement>("button")?.click();
    card("mailing")?.click();

    expect(
      parentWindow.postMessage.mock.calls.map(([message]) => message),
    ).toEqual([expect.objectContaining({ type: "navigate", id: "vehicles" })]);
    expect(card("mailing")?.querySelector("button")).toBeNull();
  });

  it("opens a module through a real button inside its list item that has a name, and gives a module with no page none (fails when the card is a div with a click handler, or a button replaces the list item's role)", () => {
    mountStore([FLEET, MAILING]);

    const button = card("fleet")?.querySelector("button");
    expect(card("fleet")?.getAttribute("role")).toBe("listitem");
    expect(button?.getAttribute("type")).toBe("button");
    expect(button?.getAttribute("aria-label")).toBe("Fleet");
    expect(card("fleet")?.tagName).not.toBe("BUTTON");
    expect(card("mailing")?.querySelector("button")).toBeNull();
    expect(card("mailing")?.getAttribute("role")).toBe("listitem");
  });

  it("says no module is installed for an empty store (fails when an empty store draws a blank frame)", () => {
    mountStore([]);

    expect(host.querySelector("[data-dms-mockup-store-empty]")).not.toBeNull();
    expect(host.querySelector("[data-dms-mockup-store-module]")).toBeNull();
  });
});

const FLEET_MODULE: MockupModule = {
  id: "fleet",
  title: "Fleet",
  icon: "i-ph-truck",
  widgets: [],
  settings: [],
};

const VIEWER_STATE: Partial<MockupState> = {
  pages: [
    mockupPage({ id: "orders", title: "Orders" }),
    mockupPage({
      id: "vehicles",
      title: "Vehicles",
      place: { kind: "module", module: "fleet" },
    }),
  ],
  modules: [FLEET_MODULE],
};

describe("the viewer's module store", () => {
  let viewer: MountedViewer;

  afterEach(() => {
    viewer.unmount();
  });

  async function mount(): Promise<void> {
    stubMockupRuntime({ spec: mockupSpec(), blocks: [] });
    viewer = await mountViewer();
    await viewer.publish("state", mockupState(VIEWER_STATE));
    await viewer.say({ type: "ready" });
  }

  function lastRender(): PreviewRenderMessage {
    const message = rendered(viewer.posted).at(-1);
    if (!message) throw new Error("The viewer drew nothing");
    return message;
  }

  function navigationOf(message: PreviewRenderMessage): PreviewNavigation {
    if (!message.navigation) throw new Error("No sidebar was drawn");
    return message.navigation;
  }

  it("opens when the frame's Modules button is picked: no block, the store under its own header, the Modules button lit and no module menu (fails when the message is ignored or the store keeps a page's blocks)", async () => {
    await mount();
    expect(navigationOf(lastRender()).store).toBeUndefined();

    await viewer.say({ type: "modules" });
    await nextTick();

    const message = lastRender();
    expect(message.tree).toEqual([]);
    expect(message.header?.title).toBe("dms.mockup.store_title");
    expect(navigationOf(message).store).toBe(true);
    expect(navigationOf(message).module).toBeUndefined();
    expect(navigationOf(message).active).toBeUndefined();
    expect(navigationOf(message).modules?.map((entry) => entry.id)).toEqual([
      "fleet",
    ]);
  });

  it("leaves the store for the module's first page, drawn as inside the module (fails when the page opens without the module's menu or the store stays open)", async () => {
    await mount();
    await viewer.say({ type: "modules" });

    await viewer.say({ type: "navigate", id: "vehicles" });

    const message = lastRender();
    expect(navigationOf(message).store).toBeUndefined();
    expect(navigationOf(message).module).toMatchObject({
      id: "fleet",
      items: [{ id: "vehicles" }],
    });
    expect(message.header?.title).toBe("Vehicles");
  });

  it("goes back to the store from inside a module and leaves module mode with the page (fails when module mode sticks once the store is open)", async () => {
    await mount();
    await viewer.say({ type: "navigate", id: "vehicles" });
    expect(navigationOf(lastRender()).module?.id).toBe("fleet");

    await viewer.say({ type: "modules" });

    expect(navigationOf(lastRender()).module).toBeUndefined();
    expect(navigationOf(lastRender()).store).toBe(true);
  });

  it("draws no module root among the app's pages, and no page of an installed module the spec does not add to (fails when a module page joins the app's sections)", async () => {
    await mount();

    await viewer.say({ type: "navigate", id: "orders" });

    const navigation = navigationOf(lastRender());
    expect(
      navigation.sections.flatMap((section) =>
        section.items.map((item) => item.id),
      ),
    ).toEqual(["orders"]);
    expect(navigation.module).toBeUndefined();
  });
});
