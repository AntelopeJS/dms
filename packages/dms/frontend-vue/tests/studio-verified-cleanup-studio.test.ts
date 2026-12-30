// @vitest-environment jsdom
import {
  computed,
  createApp,
  h,
  nextTick,
  ref,
  shallowRef,
  type App,
} from "vue";
import { afterEach, describe, expect, it, vi } from "vitest";
import MockupModuleStore from "../layers/dms-ui/app/entries/components/block-preview/MockupModuleStore";
import {
  REGISTERED_APP_WIDGETS,
  REGISTERED_HEADER_ACTIONS,
  REGISTERED_SIDEBAR_WIDGETS,
} from "../layers/dms-ui/app/entries/composables/block-preview/registeredSidebarWidgets";
import type { PreviewStoreModule } from "../layers/dms-ui/app/entries/utils/blockPreviewMessages";
import type { MockupSpecDocument } from "../layers/dms-ui/app/entries/utils/mockupSpec";
import { defined } from "./helpers/defined";
import {
  click as dbClick,
  ENTITIES,
  find as dbFind,
  openData,
  rowCount,
  unmount as unmountDb,
} from "./helpers/mockup-database";
import {
  flush,
  mockupPage,
  mockupState,
  mountViewer,
  stubMockupRuntime,
  UButton,
  UIcon,
  type MountedViewer,
} from "./helpers/mockup-runtime";
import { stubObservers } from "./helpers/fake-observers";
import { registerStoreComponents } from "./helpers/mockup-module-store-ui";

let viewer: MountedViewer | undefined;
let app: App | undefined;
let host: HTMLDivElement | undefined;

afterEach(() => {
  viewer?.unmount();
  viewer = undefined;
  app?.unmount();
  app = undefined;
  host?.remove();
  host = undefined;
  unmountDb();
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const find = (selector: string) =>
  viewer?.host.querySelector<HTMLElement>(selector) ?? null;

const SPEC_WITH_PAGES_AND_BLOCKS: MockupSpecDocument = {
  version: 1,
  pages: [
    {
      id: "home",
      title: "Home",
      tree: [
        { type: "KpiCard", options: { title: "Revenue" } },
        {
          type: "sketch",
          options: { html: "<div>Custom</div>", height: 120 },
        },
        {
          type: "Composition",
          options: { tree: { component: "DmsCardPanel", children: [] } },
        },
      ],
    },
    {
      id: "home-detail",
      title: "Home Detail",
      parent: "home",
      menu: false,
      tree: [{ type: "KpiCard", options: { title: "Detail" } }],
    },
    {
      id: "orders",
      title: "Orders",
      tree: [{ type: "TableView" }],
    },
  ],
};

describe("S01-2, S02-3, S01-8: viewer edit overlay, pages list, and inspector convert button", () => {
  async function mountEditor() {
    stubObservers();
    stubMockupRuntime({ spec: SPEC_WITH_PAGES_AND_BLOCKS });
    viewer = await mountViewer();
    await viewer.publish(
      "state",
      mockupState({
        pages: [
          mockupPage({ id: "home", title: "Home", paths: {} }),
          mockupPage({
            id: "home-detail",
            title: "Home Detail",
            parent: "home",
            menu: false,
            paths: {},
          }),
          mockupPage({ id: "orders", title: "Orders", paths: {} }),
        ],
      }),
    );
    await viewer.say({ type: "ready" });
    await flush();
  }

  it("renders top pages with move controls and nested sub-pages indented without move controls (S02-3)", async () => {
    await mountEditor();
    defined(find('[data-dms-mockup-panel-tab="pages"]')).click();
    await flush();

    const homeRow = defined(find('[data-dms-mockup-page-row="home"]'));
    const childRow = defined(find('[data-dms-mockup-page-row="home-detail"]'));

    expect(homeRow.textContent).toContain("Home");
    expect(homeRow.textContent).toContain("dms.mockup.page_home");
    expect(
      homeRow.querySelector('[aria-label="dms.mockup.move_up"]'),
    ).not.toBeNull();
    expect(
      homeRow.querySelector('[aria-label="dms.mockup.move_down"]'),
    ).not.toBeNull();

    expect(childRow.getAttribute("data-dms-mockup-page-parent")).toBe("home");
    expect(childRow.style.paddingInlineStart).toBe("0.75rem");
    expect(
      childRow.querySelector('[aria-label="dms.mockup.move_up"]'),
    ).toBeNull();
    expect(
      childRow.querySelector("[data-dms-mockup-page-hidden]"),
    ).not.toBeNull();

    defined(childRow.querySelector("button")).click();
    await flush();
    expect(
      defined(
        find('[data-dms-mockup-page-row="home-detail"] button'),
      ).getAttribute("aria-current"),
    ).toBe("page");
  });

  it("wires MockupEditOverlay through MockupPagesMode and renders Convert to component for sketch and composition nodes (S01-2, S01-8)", async () => {
    await mountEditor();
    defined(find('[data-dms-mockup-panel-tab="pages"]')).click();
    await flush();
    defined(find('[data-dms-mockup-page-row="home"] button')).click();
    await flush();
    defined(find('[data-dms-mockup-panel-tab="layers"]')).click();
    await flush();

    defined(find('[data-dms-mockup-layer="/pages/0/tree/1"]')).click();
    await flush();
    expect(find("[data-dms-mockup-convert-open]")).not.toBeNull();
    expect(find("[data-dms-mockup-ask-ai]")).not.toBeNull();

    defined(find('[data-dms-mockup-layer="/pages/0/tree/2"]')).click();
    await flush();
    expect(find("[data-dms-mockup-convert-open]")).not.toBeNull();

    defined(find('[data-dms-mockup-layer="/pages/0/tree/0"]')).click();
    await flush();
    expect(find("[data-dms-mockup-convert-open]")).toBeNull();

    expect(find("[data-dms-mockup-overlay]")).not.toBeNull();
  });
});

describe("S01-3: DB explorer Data view reads entity rows directly", () => {
  it("shows entity rows in Data view and updates when switching tables", async () => {
    await openData({ entities: ENTITIES });

    expect(
      dbFind("[data-dms-mockup-database-table-name]")?.textContent?.trim(),
    ).toBe(ENTITIES[0]?.name);
    expect(rowCount()).toBe(ENTITIES[0]?.rows.length);

    const second = defined(ENTITIES[1]);
    await dbClick(`[data-dms-mockup-database-table="${second.name}"]`);
    expect(
      dbFind("[data-dms-mockup-database-table-name]")?.textContent?.trim(),
    ).toBe(second.name);
    expect(rowCount()).toBe(second.rows.length);
  });
});

describe("S02-6: MockupModuleStore settings and chrome sections", () => {
  it("renders settings with fallback icon under data-dms-mockup-store-settings alongside chrome sections", async () => {
    vi.stubGlobal("computed", computed);
    vi.stubGlobal("ref", ref);
    vi.stubGlobal("useI18n", () => ({ t: (key: string) => key }));
    vi.stubGlobal("useTranslation", () => ({
      processI18n: (text: string) => text,
    }));

    const fleet: PreviewStoreModule = {
      id: "fleet",
      title: "Fleet",
      icon: "i-ph-truck",
      package: "@antelopejs/fleet",
      installed: true,
      pages: [{ id: "vehicles", label: "Vehicles", ownerOnly: false }],
      settings: [{ title: "Alerts" }, { title: "API Keys", icon: "i-ph-key" }],
    };

    host = document.createElement("div");
    document.body.append(host);
    app = createApp({
      render: () => h(MockupModuleStore, { modules: [fleet] }),
    });
    app.provide(REGISTERED_SIDEBAR_WIDGETS, shallowRef([]));
    app.provide(
      REGISTERED_HEADER_ACTIONS,
      shallowRef([
        { id: "fleet:dispatch", icon: "i-ph-paper-plane", label: "Dispatch" },
      ]),
    );
    app.provide(REGISTERED_APP_WIDGETS, shallowRef([]));
    app.component("UButton", UButton);
    app.component("UIcon", UIcon);
    registerStoreComponents(app);
    app.mount(host);
    for (let i = 0; i < 4; i++) await nextTick();

    const settingsItems = [
      ...host.querySelectorAll("[data-dms-mockup-store-settings] li"),
    ].map((li) => [
      li.querySelector("[data-icon]")?.getAttribute("data-icon"),
      li.textContent?.trim(),
    ]);
    expect(settingsItems).toEqual([
      ["i-ph-gear-six", "Alerts"],
      ["i-ph-key", "API Keys"],
    ]);

    const headerActionItems = [
      ...host.querySelectorAll(
        '[data-dms-mockup-store-section="header-actions"] li',
      ),
    ].map((li) => li.textContent?.trim());
    expect(headerActionItems).toEqual(["Dispatch"]);
  });
});
