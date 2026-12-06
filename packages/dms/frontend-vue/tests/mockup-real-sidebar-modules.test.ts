// @vitest-environment jsdom
import { defineComponent, h, type App } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  posted,
  shopNavigation,
  stubMenuRuntime,
} from "./helpers/mockup-sidebar";
import {
  mountSidebar as mountSidebarIn,
  reachable,
  stubSidebarRuntime,
} from "./helpers/mockup-sidebar-mount";

let app: App | undefined;
let host: HTMLDivElement;

beforeEach(() => {
  stubMenuRuntime();
  host = document.createElement("div");
  document.body.append(host);
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  host.remove();
  vi.unstubAllGlobals();
});

const find = (selector: string) => host.querySelector<HTMLElement>(selector);

async function mountSidebar(
  props: Parameters<typeof mountSidebarIn>[1],
): Promise<void> {
  app = await mountSidebarIn(host, props);
}

const FLEET_CARD = {
  id: "fleet",
  title: "Fleet",
  icon: "i-ph-truck",
  installed: true,
  pages: [{ id: "vehicles", label: "Vehicles", ownerOnly: true }],
  settings: [],
};
const MAILING_CARD = {
  id: "mailing",
  title: "Mailing",
  icon: "i-ph-envelope-simple",
  package: "@antelopejs/dms-mailing",
  installed: true,
  pages: [],
  settings: [],
};

describe("the dashboard's sidebar around a mockup with modules", () => {
  it("counts the installed modules on a live Modules button, which opens the module store, and leaves the app's own menu to the mockup's pages (fails when the badge counts nothing, the button is inert or a module root is drawn under the menu)", async () => {
    stubSidebarRuntime();
    await mountSidebar({
      navigation: {
        ...shopNavigation(false),
        modules: [FLEET_CARD, MAILING_CARD],
      },
    });

    const button = find("[data-dms-preview-modules]");
    expect(button?.closest("[inert]")).toBeNull();
    expect(button?.textContent).toContain("menu.modules");
    expect(button?.textContent).toContain("2");
    expect(find("[data-dms-preview-module]")).toBeNull();
    button?.click();
    expect(posted("modules")).toHaveLength(1);
  });

  it("lights the Modules button while the store is open and counts none for a mockup with no module (fails when the button is lit on a page, or an empty count shows a badge)", async () => {
    stubSidebarRuntime();
    await mountSidebar({
      navigation: {
        ...shopNavigation(false),
        modules: [FLEET_CARD],
        store: true,
      },
    });
    const lit = find("[data-dms-preview-modules]");
    expect(lit?.getAttribute("aria-current")).toBe("page");
    app?.unmount();
    app = undefined;

    await mountSidebar({ navigation: shopNavigation(false) });
    expect(find("[data-dms-preview-modules]")?.textContent).toBe(
      "menu.modules",
    );
    expect(
      find("[data-dms-preview-modules]")?.getAttribute("aria-current"),
    ).toBeNull();
  });

  it("draws the sidebar as inside the module of the current page: the module's header and pages, a Back entry to the store, and no app menu, no matter which module (fails when the app's pages stay beside a module's, Back is inert, or the header is hardcoded)", async () => {
    stubSidebarRuntime();
    await mountSidebar({
      navigation: {
        ...shopNavigation(false),
        modules: [FLEET_CARD, MAILING_CARD],
        module: {
          id: "fleet",
          title: "Fleet",
          icon: "i-ph-truck",
          items: [{ id: "vehicles", label: "Vehicles", icon: "i-ph-truck" }],
        },
        active: "vehicles",
      },
    });

    expect(find('[data-dms-preview-module="fleet"]')?.textContent).toContain(
      "Fleet",
    );
    expect(host.textContent).not.toContain("Live orders");
    expect(find('[data-dms-preview-page="orders"]')).toBeNull();
    expect(
      reachable(host).map((element) => element.textContent?.trim()),
    ).toEqual([
      "Vehicles",
      "menu.back",
      "menu.modules 2",
      "Viewer",
      "page.settings.appearance.theme_title",
      "page.settings.overview.language",
    ]);
    find("[data-dms-preview-back]")?.click();
    expect(posted("modules")).toHaveLength(1);
  });
});

describe("the dashboard's sidebar around a mockup in SaaS mode", () => {
  const WORKSPACE = {
    tenants: [{ id: "acme", name: "Acme" }],
    active: "acme",
    hidden: [],
  };
  const SAAS_CARD = {
    id: "saas",
    title: "SaaS",
    icon: "i-ph-buildings",
    package: "@antelopejs/dms-saas",
    installed: true,
    tenancy: true as const,
    pages: [],
    settings: [],
  };
  const SaasWidget = defineComponent({
    render: () => h("button", { type: "button", "data-saas-widget": "" }),
  });

  it("draws the workspace switcher of the spec's tenants above the search and the app's widgets, and keeps it reachable (fails when no switcher draws, it is inert or it follows the app's widgets)", async () => {
    stubSidebarRuntime([{ id: "demo", component: "DemoWidget" }]);
    await mountSidebar({
      navigation: { ...shopNavigation(false), workspace: WORKSPACE },
    });

    const switcher = find("[data-dms-mockup-workspace-trigger]");
    expect(switcher).not.toBeNull();
    expect(switcher?.closest("[inert]")).toBeNull();
    expect(find("[data-widget]")).not.toBeNull();
    const position =
      switcher?.compareDocumentPosition(find("[data-widget]") ?? host) ?? 0;
    expect(position & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("draws one workspace switcher: the real saas widget of a module that provides tenancy is hidden, by its module or its id prefix, and the other widgets stay (fails when two switchers draw or another module's widget goes)", async () => {
    stubSidebarRuntime([
      { id: "saas:workspace-switcher", component: "SaasWidget" },
      { id: "billing-gauge", module: "saas", component: "SaasWidget" },
      { id: "fleet:gauge", component: "DemoWidget" },
      { id: "demo", component: "DemoWidget" },
    ]);
    await mountSidebar({
      navigation: {
        ...shopNavigation(false),
        modules: [SAAS_CARD],
        workspace: WORKSPACE,
      },
      extraComponents: { SaasWidget },
    });

    expect(
      host.querySelectorAll("[data-dms-mockup-workspace-trigger]"),
    ).toHaveLength(1);
    expect(find("[data-saas-widget]")).toBeNull();
    expect(host.querySelectorAll("[data-widget]")).toHaveLength(2);
  });

  it("keeps a widget of a module that provides no tenancy, and draws the real saas widget while the mockup has no workspace (fails when every module widget is hidden, or one is hidden outside SaaS mode)", async () => {
    stubSidebarRuntime([
      { id: "saas:workspace-switcher", component: "SaasWidget" },
      { id: "mailing:status", component: "DemoWidget" },
    ]);
    await mountSidebar({
      navigation: {
        ...shopNavigation(false),
        modules: [{ ...SAAS_CARD, tenancy: undefined }, MAILING_CARD],
        workspace: WORKSPACE,
      },
      extraComponents: { SaasWidget },
    });
    expect(find("[data-saas-widget]")).not.toBeNull();
    expect(host.querySelectorAll("[data-widget]")).toHaveLength(1);
    expect(
      host.querySelectorAll("[data-dms-mockup-workspace-trigger]"),
    ).toHaveLength(1);
    app?.unmount();
    app = undefined;

    await mountSidebar({
      navigation: { ...shopNavigation(false), modules: [SAAS_CARD] },
      extraComponents: { SaasWidget },
    });
    expect(find("[data-saas-widget]")).not.toBeNull();
    expect(find("[data-dms-mockup-workspace-trigger]")).toBeNull();
  });

  it("draws every widget the dashboard registered, whatever its id, and no mockup switcher while the mockup has no workspace (fails when a registered widget is hidden in favour of a module's, or an empty switcher draws)", async () => {
    stubSidebarRuntime([
      { id: "saas:workspace-switcher", component: "SaasWidget" },
      { id: "fleet:gauge", component: "DemoWidget" },
      { id: "demo", component: "DemoWidget" },
    ]);
    await mountSidebar({
      navigation: shopNavigation(false),
      extraComponents: { SaasWidget },
    });

    expect(find("[data-saas-widget]")).not.toBeNull();
    expect(host.querySelectorAll("[data-widget]")).toHaveLength(2);
    expect(find("[data-dms-mockup-workspace-trigger]")).toBeNull();
  });

  it("leaves out a widget of a catalog module the mockup lacks, by its module or its id prefix, and keeps a widget of the app and one of a module the mockup has (fails when the sidebar draws every registered widget, or the filter drops an unscoped widget or an installed module's)", async () => {
    stubSidebarRuntime([
      { id: "saas:workspace-switcher", component: "SaasWidget" },
      { id: "billing-gauge", module: "saas", component: "SaasWidget" },
      { id: "mailing:status", component: "DemoWidget" },
      { id: "demo", component: "DemoWidget" },
    ]);
    await mountSidebar({
      navigation: {
        ...shopNavigation(false),
        modules: [MAILING_CARD],
        absentModules: ["saas"],
      },
      extraComponents: { SaasWidget },
    });

    expect(find("[data-saas-widget]")).toBeNull();
    expect(host.querySelectorAll("[data-widget]")).toHaveLength(2);
    app?.unmount();
    app = undefined;

    await mountSidebar({
      navigation: { ...shopNavigation(false), modules: [MAILING_CARD] },
      extraComponents: { SaasWidget },
    });
    expect(host.querySelectorAll("[data-saas-widget]")).toHaveLength(1);
  });
});
