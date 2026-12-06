// @vitest-environment jsdom
import { createApp, h, ref, type App } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import MockupModuleStore from "../layers/dms-ui/app/entries/components/block-preview/MockupModuleStore";
import { REGISTERED_SIDEBAR_WIDGETS } from "../layers/dms-ui/app/entries/composables/block-preview/registeredSidebarWidgets";
import { STORE_MODULE_INSTALLER } from "../layers/dms-ui/app/entries/composables/block-preview/storeModuleInstaller";
import type {
  PreviewOutboundMessage,
  PreviewStoreModule,
} from "../layers/dms-ui/app/entries/utils/blockPreview";
import { registerStoreComponents } from "./helpers/mockup-module-store-ui";

const parentWindow = {
  postMessage: vi.fn<(message: PreviewOutboundMessage) => void>(),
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
  settings: [],
};
const MAILING_TO_INSTALL: PreviewStoreModule = {
  id: "mailing",
  title: "Mailing",
  icon: "i-ph-envelope-simple",
  package: "@antelopejs/dms-mailing",
  installed: false,
  command: "ajs project modules add @antelopejs/dms-mailing",
  pages: [],
  settings: [],
};
/** A module the spec defines: the project does not have it, so it is to install, and nothing installs it. */
const FLEET_TO_INSTALL: PreviewStoreModule = {
  id: "fleet",
  title: "Fleet",
  icon: "i-ph-truck",
  installed: false,
  pages: [{ id: "vehicles", label: "Vehicles", ownerOnly: true }],
  settings: [],
};

let app: App | undefined;
let host: HTMLElement;

beforeEach(() => {
  vi.stubGlobal("useI18n", () => ({ t: (key: string) => key }));
  vi.stubGlobal("useTranslation", () => ({
    processI18n: (text: string) => text,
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
});

function mountStore(modules: PreviewStoreModule[]): void {
  app = createApp({
    setup: () => () => h(MockupModuleStore, { modules }),
  });
  app.provide(REGISTERED_SIDEBAR_WIDGETS, ref([]));
  app.provide(STORE_MODULE_INSTALLER, () => ({
    install: vi.fn(() => Promise.resolve()),
    installing: ref<string>(),
    errorOf: vi.fn(),
  }));
  registerStoreComponents(app);
  app.mount(host);
}

const card = (id: string) =>
  host.querySelector<HTMLElement>(`[data-dms-mockup-store-module="${id}"]`);

const navigated = () =>
  parentWindow.postMessage.mock.calls.map(([message]) => message);

describe("the module store's cards of the project's modules and the mockup's", () => {
  it("opens the registered page of an installed module that adds no page of the spec's (fails when a card whose pages are all registered has no button)", () => {
    mountStore([SAAS]);

    expect(card("saas")?.querySelector("button")).not.toBeNull();
    card("saas")?.querySelector<HTMLElement>("button")?.click();
    expect(navigated()).toEqual([
      expect.objectContaining({
        type: "navigate",
        id: "modules.saas.workspaces",
      }),
    ]);
  });

  it("says an installed module is Installed and a module to install, a catalog one or a custom one, is To install (fails when the pill says what kind of module it is, or a custom module reads as installed)", () => {
    mountStore([SAAS, MAILING_TO_INSTALL, FLEET_TO_INSTALL]);

    const text = (id: string) => card(id)?.textContent ?? "";
    expect(text("saas")).toContain("dms.mockup.store_installed");
    expect(text("saas")).not.toContain("dms.mockup.store_to_install");
    expect(text("mailing")).toContain("dms.mockup.store_to_install");
    expect(text("fleet")).toContain("dms.mockup.store_to_install");
    expect(text("fleet")).not.toContain("dms.mockup.store_installed");
  });

  it("shows a custom module to install without the install block, and still opens its first page (fails when a card without a command draws an empty command and an Install button)", () => {
    mountStore([FLEET_TO_INSTALL, MAILING_TO_INSTALL]);

    expect(card("fleet")?.getAttribute("data-dms-mockup-store-installed")).toBe(
      "false",
    );
    expect(
      card("fleet")?.querySelector("[data-dms-mockup-store-install]"),
    ).toBeNull();
    expect(
      card("mailing")?.querySelector("[data-dms-mockup-store-install]"),
    ).not.toBeNull();
    card("fleet")?.querySelector<HTMLElement>("button")?.click();
    expect(navigated()).toEqual([
      expect.objectContaining({ type: "navigate", id: "vehicles" }),
    ]);
  });
});
