// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  parseMockupState,
  type MockupModule,
  type MockupPageState,
  type MockupRegisteredPage,
} from "../layers/dms-ui/app/entries/utils/mockup";
import { parseStatePatch } from "../layers/dms-ui/app/entries/utils/mockupStatePatch";
import { mockupNavigation } from "../layers/dms-ui/app/entries/utils/mockupFrame";
import { modulePageStates } from "../layers/dms-ui/app/entries/utils/mockupSettings";
import { storeModules } from "../layers/dms-ui/app/entries/utils/mockupModuleNavigation";
import {
  customModule,
  installedModule,
  missingModule,
} from "./helpers/mockup-module-fixtures";
import {
  mockupPage,
  mockupState,
  mountViewer,
  rendered,
  stubMockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";

const WORKSPACES_API = "/dms/pages/modules/saas/workspaces";

const WORKSPACES: MockupRegisteredPage = {
  id: "modules.saas.workspaces",
  title: "Workspaces",
  icon: "i-ph-buildings",
  description: "Every workspace of the app.",
  api: WORKSPACES_API,
  components: [
    {
      id: "list",
      componentName: "dms-table-view",
      options: { source: { fetchUrl: `${WORKSPACES_API}/list/rows` } },
      children: [{ id: "cell", componentName: "dms-text", colSpan: 2 }],
    },
  ],
};

const SAAS: MockupModule = installedModule({
  id: "saas",
  title: "SaaS",
  icon: "i-ph-buildings",
  package: "@antelopejs/dms-saas",
  pages: [
    {
      id: "modules.saas.workspaces",
      title: "Workspaces",
      blocks: ["list"],
    },
    { id: "modules.saas.hidden-read", title: "Unreadable", blocks: [] },
  ],
});
const MAILING_MISSING: MockupModule = missingModule({
  id: "mailing",
  title: "Mailing",
  icon: "i-ph-envelope-simple",
  package: "@antelopejs/dms-mailing",
});
const FLEET: MockupModule = customModule({
  id: "fleet",
  title: "Fleet",
  icon: "i-ph-truck",
});

describe("the pages an installed module owns, drawn by the viewer", () => {
  const [workspaces, ...rest] = modulePageStates([SAAS], [WORKSPACES]);

  it("draws a registered page as a generated page of its module, listed in the menu, its blocks live and keyed by the page that serves them (fails when the page is hidden from its module's sidebar, can be edited, or draws spec nodes)", () => {
    expect(rest).toEqual([]);
    expect(workspaces).toMatchObject({
      id: "modules.saas.workspaces",
      title: "Workspaces",
      icon: "i-ph-buildings",
      description: "Every workspace of the app.",
      place: { kind: "module", module: "saas" },
      generated: true,
      links: [],
      options: {},
      paths: {},
    });
    expect(workspaces).not.toHaveProperty("menu");
    expect(workspaces).not.toHaveProperty("layout");
    expect(workspaces?.tree).toEqual([
      {
        id: "list",
        componentName: "dms-table-view",
        options: { source: { fetchUrl: `${WORKSPACES_API}/list/rows` } },
        children: [
          {
            id: "cell",
            componentName: "dms-text",
            colSpan: 2,
            live: {
              page: "modules.saas.workspaces",
              api: WORKSPACES_API,
              key: "cell",
            },
          },
        ],
        live: {
          page: "modules.saas.workspaces",
          api: WORKSPACES_API,
          key: "list",
        },
      },
    ]);
  });

  it("draws only the pages of installed modules whose served page exists (fails when a module to install or a custom one gets pages, or a page that could not be read is drawn empty)", () => {
    expect(modulePageStates([MAILING_MISSING, FLEET], [WORKSPACES])).toEqual(
      [],
    );
    expect(modulePageStates([SAAS], [])).toEqual([]);
    expect(modulePageStates(undefined, undefined)).toEqual([]);
  });
});

describe("the module pages and the modules a state carries", () => {
  it("are read with the state and refused when a page is no registered page or an absent module is no string (fails when the guard skips them)", () => {
    const state = mockupState({
      modules: [SAAS],
      modulePages: [WORKSPACES],
      absentModules: ["mailing"],
    });

    expect(parseMockupState(state)).toEqual(state);
    expect(
      parseMockupState({ ...state, modulePages: [{ id: "x" }] }),
    ).toBeUndefined();
    expect(
      parseMockupState({ ...state, absentModules: ["mailing", 3] }),
    ).toBeUndefined();
  });

  it("travel in a state patch as fields of their own (fails when a change of them is not sent, or is refused by the patch guard)", () => {
    const patch = parseStatePatch({
      from: 1,
      revision: 2,
      set: { modulePages: [WORKSPACES], absentModules: ["mailing"] },
      unset: [],
    });

    expect(patch?.set?.modulePages).toEqual([WORKSPACES]);
    expect(patch?.set?.absentModules).toEqual(["mailing"]);
  });
});

const PAGES: MockupPageState[] = [
  mockupPage({ id: "home", title: "Home" }),
  ...modulePageStates([SAAS], [WORKSPACES]),
  mockupPage({
    id: "plans-note",
    title: "Plan notes",
    place: { kind: "module", module: "fleet" },
  }),
];

describe("the module store's cards of the mockup's modules", () => {
  const cards = storeModules([SAAS, MAILING_MISSING, FLEET], PAGES);

  it("marks a catalog module the project runs as installed and a module to install, a catalog one the project lacks or a custom one, as not (fails when a custom module reads as installed)", () => {
    expect(cards.map((card) => [card.id, card.installed])).toEqual([
      ["saas", true],
      ["mailing", false],
      ["fleet", false],
    ]);
    expect(cards[1]?.command).toBe(
      "ajs project modules add @antelopejs/dms-mailing",
    );
    expect(cards[2]).not.toHaveProperty("command");
  });

  it("lists a registered page once, as registered and not owner only, and a spec page of the module's root as owner only (fails when a page is listed twice, or the viewer's own drawing is taken for the spec's)", () => {
    expect(cards[0]?.pages).toEqual([
      {
        id: "modules.saas.workspaces",
        label: "Workspaces",
        icon: "i-ph-buildings",
        ownerOnly: false,
        registered: true,
      },
    ]);
    expect(cards[2]?.pages).toEqual([
      { id: "plans-note", label: "Plan notes", ownerOnly: true },
    ]);
  });

  it("hands the sidebar the catalog modules the mockup lacks, and none when it lacks none (fails when the list is dropped on the way to the frame)", () => {
    const navigation = (absentModules?: string[]) =>
      mockupNavigation({
        title: "Demo",
        categories: [],
        pages: PAGES,
        active: undefined,
        modules: [SAAS],
        ...(absentModules && { absentModules }),
      });

    expect(navigation(["mailing", "media"]).absentModules).toEqual([
      "mailing",
      "media",
    ]);
    expect(navigation([])).not.toHaveProperty("absentModules");
    expect(navigation()).not.toHaveProperty("absentModules");
  });
});

let viewer: MountedViewer;

describe("the viewer on a page of an installed module", () => {
  afterEach(() => {
    viewer.unmount();
    vi.unstubAllGlobals();
  });

  async function open(
    page: string,
    pages: MockupPageState[] = [mockupPage()],
  ): Promise<void> {
    stubMockupRuntime({ query: { name: "demo", page } });
    viewer = await mountViewer();
    await viewer.publish(
      "state",
      mockupState({
        pages,
        modules: [SAAS, MAILING_MISSING],
        modulePages: [WORKSPACES],
        absentModules: ["media"],
      }),
    );
    await viewer.say({ type: "ready" });
  }

  it("draws the registered page as it is served, with the module's sidebar listing it, and hands the frame the absent modules (fails when the page is not found, draws spec nodes, or is missing from its module's pages)", async () => {
    await open("modules.saas.workspaces");

    const render = rendered(viewer.posted).at(-1);
    expect(render?.tree).toMatchObject([
      { componentName: "dms-table-view", live: { key: "list" } },
    ]);
    expect(render?.header?.title).toBe("Workspaces");
    expect(render?.navigation?.module).toEqual({
      id: "saas",
      title: "SaaS",
      icon: "i-ph-buildings",
      items: [
        {
          id: "modules.saas.workspaces",
          label: "Workspaces",
          icon: "i-ph-buildings",
        },
      ],
    });
    expect(render?.navigation?.absentModules).toEqual(["media"]);
  });

  it("keeps a spec page that takes the id of a registered page and draws no second one (fails when both pages are drawn, or the registered one wins)", async () => {
    await open("modules.saas.workspaces", [
      mockupPage({
        id: "modules.saas.workspaces",
        title: "The spec's",
        tree: [{ type: "KpiCard", options: { title: "Mine" } }],
      }),
    ]);

    const render = rendered(viewer.posted).at(-1);
    expect(render?.header?.title).toBe("The spec's");
    expect(render?.navigation?.modules?.[0]?.pages).toEqual([]);
  });
});
