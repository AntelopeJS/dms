// @vitest-environment jsdom
import {
  createApp,
  h,
  nextTick,
  ref,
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
import { customModule } from "./helpers/mockup-module-fixtures";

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

const UIcon: FunctionalComponent<{ name?: string }> = (props) =>
  h("i", { "data-icon": props.name });
UIcon.props = ["name"];
const UButton: FunctionalComponent<{
  loading?: boolean;
  disabled?: boolean;
}> = (props, { slots, attrs }) =>
  h(
    "button",
    { type: "button", disabled: props.disabled, ...attrs },
    slots.default?.(),
  );
UButton.props = ["loading", "disabled", "color", "size", "icon", "variant"];
/** A modal that draws its body and footer while open, and nothing otherwise. */
const UModal: FunctionalComponent<{ open?: boolean; title?: string }> = (
  props,
  { slots },
) =>
  props.open
    ? h("div", { "data-modal": props.title }, [
        slots.body?.(),
        slots.footer?.(),
      ])
    : null;
UModal.props = ["open", "title"];
const DmsIconWell: FunctionalComponent<{ icon?: string }> = (props) =>
  h("span", { "data-well": props.icon });
DmsIconWell.props = ["icon"];
const DmsStatusPill: FunctionalComponent<{ label?: string }> = (props) =>
  h("span", { "data-pill": "" }, props.label);
DmsStatusPill.props = ["label"];

let app: App | undefined;
let host: HTMLElement;

/** What the card sends to the store's install route. */
interface InstallRequest {
  method: string;
  body: { id: string };
}
/** What the store answers while no operation runs. */
interface IdleListing {
  busy: boolean;
  modules: [];
}
const authFetch =
  vi.fn<(url: string, options?: InstallRequest) => Promise<IdleListing>>();

beforeEach(() => {
  vi.stubGlobal("useI18n", () => ({
    t: (key: string, params?: Record<string, string>) =>
      params ? `${key} ${Object.values(params).join(" ")}` : key,
  }));
  vi.stubGlobal("useTranslation", () => ({
    processI18n: (text: string) =>
      text === "$modules.store.catalog.saas.title" ? "SaaS" : text,
  }));
  vi.stubGlobal("useSidebarWidgets", () => ({
    widgets: ref(REGISTERED_WIDGETS),
  }));
  authFetch.mockReset();
  vi.stubGlobal("useAuthFetch", () => ({ $authFetch: authFetch }));
  vi.stubGlobal("useApiErrorPresenter", () => ({
    resolveError: () => ({
      message: "refused by the store",
      severity: "error",
    }),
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
    render: () => h(MockupModuleStore, { modules }),
  });
  app.component("UIcon", UIcon);
  app.component("UButton", UButton);
  app.component("UModal", UModal);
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

  it("lists a module's registered pages beside the spec's without opening them, and opens the first page the mockup draws (fails when a registered page is opened as a mockup page)", () => {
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
    ).toEqual([expect.objectContaining({ type: "navigate", id: "orders" })]);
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
    expect(card("saas")?.textContent).toContain(
      "dms.mockup.store_not_installed",
    );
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

  it("asks before installing, installs nothing on Cancel, and starts the store's install operation for the module on Confirm (fails when a click installs at once, Cancel installs, or the confirmation posts another module)", async () => {
    authFetch.mockResolvedValue({ busy: false, modules: [] });
    mountStore([SAAS_MISSING]);

    const click = (selector: string) =>
      host.querySelector<HTMLElement>(selector)?.click();
    click("[data-dms-mockup-store-install-button]");
    await nextTick();
    expect(host.querySelector("[data-modal]")).not.toBeNull();
    expect(authFetch).not.toHaveBeenCalled();

    click("[data-dms-mockup-store-install-cancel]");
    await nextTick();
    expect(host.querySelector("[data-modal]")).toBeNull();
    expect(authFetch).not.toHaveBeenCalled();

    click("[data-dms-mockup-store-install-button]");
    await nextTick();
    click("[data-dms-mockup-store-install-confirm]");
    await vi.waitFor(() =>
      expect(authFetch).toHaveBeenCalledWith("/dms/store/install", {
        method: "POST",
        body: { id: "saas" },
      }),
    );
    expect(host.querySelector("[data-modal]")).toBeNull();
  });

  it("names why an install was refused on the card (fails when a refused install leaves no trace)", async () => {
    authFetch.mockRejectedValue(new Error("403"));
    mountStore([SAAS_MISSING]);

    host
      .querySelector<HTMLElement>("[data-dms-mockup-store-install-button]")
      ?.click();
    await nextTick();
    host
      .querySelector<HTMLElement>("[data-dms-mockup-store-install-confirm]")
      ?.click();

    await vi.waitFor(() =>
      expect(
        host.querySelector("[data-dms-mockup-store-install-error]")
          ?.textContent,
      ).toContain("refused by the store"),
    );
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
