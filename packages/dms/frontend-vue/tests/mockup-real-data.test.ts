// @vitest-environment jsdom
import { MENU_ITEM, menuItem } from "./helpers/mockup-menu";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { MockupPageState } from "../layers/dms-ui/app/entries/utils/mockup";
import {
  mockupPage,
  mockupState,
  mountViewer,
  rendered,
  stubMockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";

const SAMPLE_TREE = [
  {
    type: "KpiCard",
    options: { fetchUrl: "/api/mockup/demo/pages/orders/fixtures/api-kpi" },
  },
];

const CONVERTED = mockupPage({
  tree: SAMPLE_TREE,
  built: {
    kind: "copy",
    ref: "/orders",
    recorded: "v1",
    current: "v1",
    builtChanged: false,
    editedLocally: false,
    localBlocks: [],
  },
});

let viewer: MountedViewer;

afterEach(() => {
  viewer.unmount();
  vi.unstubAllGlobals();
});

/** Opens `page` in the viewer, its other query parameters `query`. */
async function open(
  page: MockupPageState,
  query: Record<string, string> = {},
): Promise<void> {
  stubMockupRuntime({ query: { name: "demo", page: page.id, ...query } });
  viewer = await mountViewer();
  await viewer.publish("state", mockupState({ pages: [page] }));
  await viewer.say({ type: "ready" });
}

const lastTree = () => rendered(viewer.posted).at(-1)?.tree;

describe("Real data", () => {
  it("draws the sample fixtures of a page converted from a live page and offers no Real data item (fails when a converted page still draws its live routes, or the menu keeps the item)", async () => {
    await open(CONVERTED);

    expect(menuItem(viewer.host, MENU_ITEM.mobile)).not.toBeNull();
    expect(
      viewer.host.querySelector('[data-menu-item="dms.mockup.real_data"]'),
    ).toBeNull();
    expect(lastTree()).toEqual(SAMPLE_TREE);
  });

  it("draws the fixtures of a page with live routes the developer did not convert (fails when a page with routes draws them)", async () => {
    const { built: _built, ...wired } = CONVERTED;
    await open(wired);

    expect(lastTree()).toEqual(SAMPLE_TREE);
  });

  it("draws the fixtures even with ?data=real (fails when the query turns the live routes on)", async () => {
    await open(CONVERTED, { data: "real" });

    expect(lastTree()).toEqual(SAMPLE_TREE);
  });
});
