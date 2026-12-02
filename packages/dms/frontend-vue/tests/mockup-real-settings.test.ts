// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { parseStatePatch } from "../layers/dms-ui/app/entries/utils/mockupStatePatch";
import {
  parseMockupState,
  type MockupMenuNode,
  type MockupPageState,
  type MockupSettings,
} from "../layers/dms-ui/app/entries/utils/mockup";
import {
  SETTINGS_ROOT_PAGE_ID,
  settingsPageStates,
} from "../layers/dms-ui/app/entries/utils/mockupSettings";
import {
  mockupPage,
  mockupState,
  mountViewer,
  rendered,
  stubMockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";

const SPEC_PAGE_ID = /^[a-z0-9][a-z0-9-]{0,63}$/;

function node(
  fullId: string,
  displayName: string,
  extra: { icon?: string; page?: boolean } = {},
  children: MockupMenuNode[] = [],
): MockupMenuNode {
  const id = fullId.split(".").at(-1) ?? fullId;
  const fullSlug = `/${fullId.replaceAll(".", "/")}`;
  return {
    id,
    fullId,
    fullSlug,
    displayName,
    ...(extra.icon !== undefined && { icon: extra.icon }),
    ...(extra.page && { layoutUrl: fullSlug }),
    children: Object.fromEntries(children.map((child) => [child.id, child])),
    childrenOrders: children.map((child) => child.id),
  };
}

const BILLING_API = "/dms/pages/settings/workspace/billing";

/** The settings of the real dashboard with dms-saas installed: the overview, and the workspace's billing page with a table. */
const SETTINGS: MockupSettings = {
  menu: node("settings", "$page.settings.title", { page: true }, [
    node("settings.workspace", "$page.settings.shell.workspace", {}, [
      node("settings.workspace.billing", "Billing", {
        icon: "i-ph-credit-card",
        page: true,
      }),
    ]),
  ]),
  pages: [
    {
      id: "settings",
      title: "$page.settings.title",
      api: "/dms/pages/settings",
      components: [
        {
          id: "summary",
          componentName: "dms-grid-block",
          children: [
            {
              id: "row",
              componentName: "dms-grid-row",
              colSpan: 2,
              children: [],
            },
          ],
        },
      ],
    },
    {
      id: "settings.workspace.billing",
      title: "Billing",
      icon: "i-ph-credit-card",
      description: "Plans and invoices.",
      api: BILLING_API,
      components: [
        {
          id: "plans",
          componentName: "dms-table-view",
          options: { source: { fetchUrl: `${BILLING_API}/plans/rows` } },
        },
      ],
    },
  ],
};

describe("the real settings a state carries", () => {
  it("are read with their menu and pages, and refused when a menu entry or a block is no such thing (fails when the guard stops at the first level)", () => {
    expect(
      parseMockupState(mockupState({ settings: SETTINGS }))?.settings,
    ).toEqual(SETTINGS);
    const broken = {
      ...SETTINGS,
      menu: { ...SETTINGS.menu, children: { workspace: { id: 3 } } },
    };
    expect(
      parseMockupState({ ...mockupState(), settings: broken }),
    ).toBeUndefined();
    const noBlock = {
      ...SETTINGS,
      pages: [{ ...SETTINGS.pages[1], components: [{ id: "plans" }] }],
    };
    expect(
      parseMockupState({ ...mockupState(), settings: noBlock }),
    ).toBeUndefined();
  });

  it("travel in a state patch as a field of their own (fails when a change of the settings is not sent, or is refused by the patch guard)", () => {
    const patch = parseStatePatch({
      from: 1,
      revision: 2,
      set: { settings: SETTINGS },
    });

    expect(patch?.set?.settings).toEqual(SETTINGS);
    expect(patch).toBeDefined();
  });
});

describe("the pages the viewer draws for the real settings", () => {
  const pages = settingsPageStates(SETTINGS);

  it("is a page of live blocks for each registered page, in the settings layout and out of every list, keyed by the registered page that serves each block (fails when a block loses its page and key, a page can be edited or is listed in the menu)", () => {
    const billing = pages.find(
      (page) => page.id === "settings.workspace.billing",
    );

    expect(billing).toMatchObject({
      title: "Billing",
      icon: "i-ph-credit-card",
      description: "Plans and invoices.",
      place: { kind: "settings" },
      layout: { type: "settings" },
      menu: false,
      generated: true,
      paths: {},
    });
    expect(billing?.tree).toEqual([
      {
        id: "plans",
        componentName: "dms-table-view",
        options: { source: { fetchUrl: `${BILLING_API}/plans/rows` } },
        live: {
          page: "settings.workspace.billing",
          api: BILLING_API,
          key: "plans",
        },
      },
    ]);
  });

  it("keeps a block's children real, with the placement its page gives them (fails when a nested block is drawn as a spec node)", () => {
    const overview = pages.find((page) => page.id === SETTINGS_ROOT_PAGE_ID);

    expect(overview?.tree[0]?.children).toEqual([
      {
        id: "row",
        componentName: "dms-grid-row",
        colSpan: 2,
        children: [],
        live: { page: "settings", api: "/dms/pages/settings", key: "row" },
      },
    ]);
  });

  it("draws the settings root under an id no spec page can have, and no registered page has (fails when a spec page named settings collides with the overview)", () => {
    expect(pages.map((page) => page.id)).toEqual([
      SETTINGS_ROOT_PAGE_ID,
      "settings.workspace.billing",
    ]);
    for (const page of pages) expect(SPEC_PAGE_ID.test(page.id)).toBe(false);
    expect(settingsPageStates(undefined)).toEqual([]);
  });
});

let viewer: MountedViewer;

const frameSrc = () =>
  viewer.host.querySelector("iframe")?.getAttribute("src") ?? "";

async function open(
  page: string,
  pages: MockupPageState[] = [mockupPage()],
): Promise<void> {
  stubMockupRuntime({ query: { name: "demo", page } });
  viewer = await mountViewer();
  await viewer.publish("state", mockupState({ pages, settings: SETTINGS }));
  await viewer.say({ type: "ready" });
}

describe("the viewer on a page of the real settings", () => {
  afterEach(() => {
    viewer.unmount();
    vi.unstubAllGlobals();
  });

  it("draws the real page as it is served, in the settings layout, with the real menu beside it (fails when the page opened from the settings navigation is not found, or draws spec nodes)", async () => {
    await open("settings.workspace.billing");

    const render = rendered(viewer.posted).at(-1);
    expect(render?.tree).toMatchObject([
      { componentName: "dms-table-view", live: { key: "plans" } },
    ]);
    expect(render?.pageLayout).toEqual({ type: "settings" });
    expect(render?.header?.title).toBe("Billing");
    expect(render?.navigation?.settingsNav).toEqual([
      {
        label: "$page.settings.shell.workspace",
        items: [
          {
            id: "settings.workspace.billing",
            label: "Billing",
            icon: "i-ph-credit-card",
          },
        ],
      },
    ]);
    expect(render?.navigation?.active).toBeUndefined();
  });

  it("opens the settings overview under its own id, and keeps the document of the frame the same from page to page (fails when the root cannot be opened, or opening a real page reloads the frame)", async () => {
    await open(SETTINGS_ROOT_PAGE_ID);

    expect(rendered(viewer.posted).at(-1)?.header?.title).toBe(
      "$page.settings.title",
    );
    const src = new URL(frameSrc(), "http://dms.test");
    expect(src.searchParams.getAll("live")).toEqual([
      "/dms/pages/settings",
      BILLING_API,
    ]);
  });
});
