// @vitest-environment jsdom
import { createApp, h, nextTick, ref, type App } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import MockupModuleStore from "../layers/dms-ui/app/entries/components/block-preview/MockupModuleStore";
import { useBlockInspector } from "../layers/dms-ui/app/entries/composables/block-preview/useBlockInspector";
import { REGISTERED_SIDEBAR_WIDGETS } from "../layers/dms-ui/app/entries/composables/block-preview/registeredSidebarWidgets";
import {
  STORE_MODULE_INSTALLER,
  type StoreModuleInstaller,
} from "../layers/dms-ui/app/entries/composables/block-preview/storeModuleInstaller";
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
import { customModule } from "./helpers/mockup-module-fixtures";
import { registerStoreComponents } from "./helpers/mockup-module-store-ui";

const parentWindow = {
  postMessage: vi.fn<(message: PreviewOutboundMessage) => void>(),
};

const FLEET: PreviewStoreModule = {
  id: "fleet",
  title: "Fleet",
  icon: "i-ph-truck",
  description: "Vans and drivers",
  installed: true,
  pages: [
    { id: "vehicles", label: "Vehicles", icon: "i-ph-truck", ownerOnly: true },
    { id: "drivers", label: "Drivers", ownerOnly: true },
    { id: "fleet-notes", label: "Fleet notes", ownerOnly: false },
  ],
  settings: [],
};
const MAILING: PreviewStoreModule = {
  id: "mailing",
  title: "Mailing",
  icon: "i-ph-envelope-simple",
  package: "@antelopejs/dms-mailing",
  installed: true,
  pages: [],
  settings: [{ title: "Senders", icon: "i-ph-paper-plane-tilt" }],
};
const SAAS: PreviewStoreModule = {
  id: "saas",
  title: "SaaS",
  icon: "i-ph-buildings",
  package: "@antelopejs/dms-saas",
  installed: true,
  pages: [
    {
      id: "modules.saas.workspaces",
      label: "Workspaces",
      ownerOnly: false,
      registered: true,
    },
  ],
  settings: [{ title: "Billing" }],
};
const SAAS_MISSING: PreviewStoreModule = {
  id: "saas",
  title: "$modules.store.catalog.saas.title",
  icon: "i-ph-buildings",
  package: "@antelopejs/dms-saas",
  installed: false,
  command: "ajs project modules add @antelopejs/dms-saas",
  pages: [],
  settings: [],
};

/** What the dashboard registered in the sidebar: two of saas's, one scoped to mailing, one of the app. */
const REGISTERED_WIDGETS = [
  { id: "saas:workspace-switcher", component: "SaasSwitcher" },
  { id: "digest", component: "MailingDigest", module: "mailing" },
  { id: "demo", component: "DemoWidget" },
];

let app: App | undefined;
let host: HTMLElement;

beforeEach(() => {
  vi.stubGlobal("useI18n", () => ({
    t: (key: string, params?: Record<string, string>) =>
      params ? `${key} ${Object.values(params).join(" ")}` : key,
  }));
  vi.stubGlobal("useTranslation", () => ({
    processI18n: (text: string) =>
      text === "$modules.store.catalog.saas.title" ? "SaaS" : text,
  }));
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
  vi.useRealTimers();
});

/** A dialog in the frame holding one button, whose clicks `clicked` records; `modal` makes it an open dismissable layer, as the install confirmation is. */
function dialogWithButton(modal: boolean) {
  const dialog = document.createElement("div");
  dialog.setAttribute("role", "dialog");
  if (modal) {
    dialog.setAttribute("data-dismissable-layer", "");
    dialog.setAttribute("data-state", "open");
  }
  const button = document.createElement("button");
  const clicked = vi.fn();
  button.addEventListener("click", clicked);
  dialog.append(button);
  document.body.append(dialog);
  return { dialog, button, clicked };
}

/** An installer that records the installs asked of it, with the state a test sets. */
function fakeInstaller() {
  return {
    install: vi.fn<(id: string) => Promise<void>>(() => Promise.resolve()),
    installing: ref<string>(),
    errorOf: vi.fn<(id: string) => string | undefined>(),
  };
}

function mountStore(
  modules: PreviewStoreModule[],
  installer: StoreModuleInstaller | null = fakeInstaller(),
  inspector?: Parameters<typeof useBlockInspector>[0],
): void {
  app = createApp({
    setup: () => {
      if (inspector) useBlockInspector(inspector);
      return () => h(MockupModuleStore, { modules });
    },
  });
  app.provide(REGISTERED_SIDEBAR_WIDGETS, ref(REGISTERED_WIDGETS));
  if (installer) app.provide(STORE_MODULE_INSTALLER, () => installer);
  registerStoreComponents(app);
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

  it("lists the sidebar widgets the dashboard registered for an installed module, by the saas: prefix of their id or the module they are scoped to, and none of another's (fails when widgets come from the spec, a prefix is not matched, or a widget of the app lands on a card)", () => {
    mountStore([SAAS, MAILING, FLEET]);

    const widgets = (id: string) =>
      [
        ...(card(id)?.querySelectorAll("[data-dms-mockup-store-widgets] li") ??
          []),
      ].map((item) => item.textContent?.trim());
    expect(widgets("saas")).toEqual(["workspace switcher"]);
    expect(widgets("mailing")).toEqual(["digest"]);
    expect(
      card("fleet")?.querySelector("[data-dms-mockup-store-widgets]"),
    ).toBeNull();
  });

  it("lists a module's registered pages beside the spec's, and opens the first page, a registered one included (fails when a registered page is left out of what a card opens)", () => {
    mountStore([
      {
        ...SAAS,
        pages: [
          ...SAAS.pages,
          { id: "orders", label: "Orders", ownerOnly: false },
        ],
      },
    ]);

    expect(
      [...host.querySelectorAll("[data-dms-mockup-store-page]")].map((page) =>
        page.getAttribute("data-dms-mockup-store-page"),
      ),
    ).toEqual(["modules.saas.workspaces", "orders"]);
    card("saas")?.querySelector<HTMLElement>("button")?.click();
    expect(
      parentWindow.postMessage.mock.calls.map(([message]) => message),
    ).toEqual([
      expect.objectContaining({
        type: "navigate",
        id: "modules.saas.workspaces",
      }),
    ]);
  });

  it("says no module is installed for an empty store (fails when an empty store draws a blank frame)", () => {
    mountStore([]);

    expect(host.querySelector("[data-dms-mockup-store-empty]")).not.toBeNull();
    expect(host.querySelector("[data-dms-mockup-store-module]")).toBeNull();
  });
});

describe("the mockup's module store of modules to install", () => {
  it("draws a module the project does not run as not installed, with its command and an Install button, and no widget of it (fails when a missing module looks installed, hides its command, or lists the widgets of a module that does not run)", () => {
    mountStore([SAAS_MISSING]);

    expect(card("saas")?.getAttribute("data-dms-mockup-store-installed")).toBe(
      "false",
    );
    expect(card("saas")?.textContent).toContain("dms.mockup.store_to_install");
    expect(
      card("saas")?.querySelector("[data-dms-mockup-store-command]")
        ?.textContent,
    ).toContain("ajs project modules add @antelopejs/dms-saas");
    expect(
      card("saas")?.querySelector("[data-dms-mockup-store-install-button]"),
    ).not.toBeNull();
    expect(card("saas")?.textContent).toContain("SaaS");
    expect(
      card("saas")?.querySelector("[data-dms-mockup-store-widgets]"),
    ).toBeNull();
  });

  it("offers no Install button on an installed module or a custom one (fails when every card offers an install)", () => {
    mountStore([SAAS, FLEET]);

    expect(host.querySelector("[data-dms-mockup-store-install]")).toBeNull();
  });

  it("installs through the layout layer's installer, for the card's module only, and marks the card while its install runs (fails when a click installs another module, or a running install leaves the buttons live)", async () => {
    const installer = fakeInstaller();
    mountStore([SAAS_MISSING], installer);

    host
      .querySelector<HTMLElement>("[data-dms-mockup-store-install-button]")
      ?.click();
    expect(installer.install).toHaveBeenCalledWith("saas");

    installer.installing.value = "saas";
    await nextTick();
    const button = host.querySelector<HTMLButtonElement>(
      "[data-dms-mockup-store-install-button]",
    );
    expect(button?.disabled).toBe(true);
    expect(button?.textContent).toContain("dms.mockup.store_installing");
  });

  it("takes its clicks, and those of the dialog an install opens, while the frame inspects its blocks, and a floating prompt releases no other click (fails when the block inspector swallows a click on the store or in its confirmation, or lets any role=dialog release the page)", async () => {
    const installer = fakeInstaller();
    const inspector = {
      enabled: ref(false),
      onSelect: vi.fn(),
      onSelectPage: vi.fn(),
    };
    mountStore([SAAS_MISSING], installer, inspector);
    inspector.enabled.value = true;
    await nextTick();

    host
      .querySelector<HTMLElement>("[data-dms-mockup-store-install-button]")
      ?.click();
    const confirmation = dialogWithButton(true);
    confirmation.button.click();
    confirmation.dialog.remove();

    expect(installer.install).toHaveBeenCalledWith("saas");
    expect(confirmation.clicked).toHaveBeenCalledTimes(1);
    expect(inspector.onSelectPage).not.toHaveBeenCalled();
    expect(inspector.onSelect).not.toHaveBeenCalled();

    const prompt = dialogWithButton(false);
    const outside = document.createElement("button");
    const outsideClicked = vi.fn();
    outside.addEventListener("click", outsideClicked);
    document.body.append(outside);
    outside.click();
    prompt.dialog.remove();
    outside.remove();

    expect(outsideClicked).not.toHaveBeenCalled();
    expect(inspector.onSelectPage).toHaveBeenCalledTimes(1);
  });

  it("names why an install failed on the card (fails when a failed install leaves no trace)", () => {
    const installer = fakeInstaller();
    installer.errorOf.mockReturnValue("refused by the store");
    mountStore([SAAS_MISSING], installer);

    expect(
      host.querySelector("[data-dms-mockup-store-install-error]")?.textContent,
    ).toContain("refused by the store");
  });

  it("offers no Install in an embedded project and says what is left to do by hand after its command (fails when the card offers an install the store cannot write, or hides the step that lists the module)", () => {
    mountStore(
      [
        {
          ...SAAS_MISSING,
          command: "pnpm add @antelopejs/dms-saas",
          manual:
            "add `'@antelopejs/dms-saas': {}` to the `modules` map the host passes to `createRuntime`",
        },
      ],
      fakeInstaller(),
    );

    expect(
      card("saas")?.querySelector("[data-dms-mockup-store-command]")
        ?.textContent,
    ).toContain("pnpm add @antelopejs/dms-saas");
    expect(
      card("saas")?.querySelector("[data-dms-mockup-store-install-button]"),
    ).toBeNull();
    expect(
      card("saas")?.querySelector("[data-dms-mockup-store-manual]")
        ?.textContent,
    ).toContain("createRuntime");
  });

  it("offers no Install without the layout layer's installer (fails when the card installs on its own)", () => {
    mountStore([SAAS_MISSING], null);

    expect(
      card("saas")?.querySelector("[data-dms-mockup-store-install-button]"),
    ).toBeNull();
    expect(
      card("saas")?.querySelector("[data-dms-mockup-store-command]"),
    ).not.toBeNull();
  });
});

const FLEET_MODULE: MockupModule = customModule({
  id: "fleet",
  title: "Fleet",
  icon: "i-ph-truck",
});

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
