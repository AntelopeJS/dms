// @vitest-environment jsdom
import { h, ref, type FunctionalComponent } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useRealDataEngine } from "./fixtures/dataEngine";
import {
  installCatchAllPageRuntime,
  renderCatchAllPage,
} from "./helpers/catch-all-page-runtime";

interface PageLayoutFixture {
  layout: { options: Record<string, never> };
  components: Record<string, { componentName: string }>;
  allComponentsHidden?: boolean;
}

const EMPTY_TITLE_KEY = "page.no_visible_blocks.title";
const EMPTY_DESCRIPTION_KEY = "page.no_visible_blocks.description";

const pageLayout = ref<PageLayoutFixture | null>(null);
const siteLayoutTree = ref<ReturnType<typeof treeWithNestedPage>>();
const navigateDms = vi.fn();

const EmptyState: FunctionalComponent<{
  title: string;
  description: string;
  variant: string;
}> = (props) =>
  h("aside", { "data-variant": props.variant }, [
    h("p", props.title),
    h("p", props.description),
  ]);
EmptyState.props = ["title", "description", "variant"];

async function renderPage(): Promise<HTMLElement> {
  const { host, errors } = await renderCatchAllPage({
    DmsEmptyState: EmptyState,
  });
  if (errors.length) throw errors[0];
  return host;
}

beforeEach(() => {
  useRealDataEngine();
  siteLayoutTree.value = undefined;
  navigateDms.mockClear();
  installCatchAllPageRuntime({
    path: "/examples/overview",
    pageLayout,
    siteLayoutTree,
    metadata: () => ({ fullId: "examples.overview", hasAccess: true }),
    navigateDms,
  });
});

/** The menu tree with the page, and a page nested under it. */
function treeWithNestedPage(nestedHasAccess: boolean) {
  const nested = {
    id: "invites",
    fullId: "examples.overview.invites",
    fullSlug: "/examples/overview/invites",
    layoutUrl: "/examples/overview/invites/pagelayout",
    hasAccess: nestedHasAccess,
    children: {},
    childrenOrders: [],
  };
  const overview = {
    id: "overview",
    fullId: "examples.overview",
    fullSlug: "/examples/overview",
    layoutUrl: "/examples/overview/pagelayout",
    hasAccess: false,
    children: { invites: nested },
    childrenOrders: ["invites"],
  };
  const examples = {
    id: "examples",
    fullId: "examples",
    children: { overview },
    childrenOrders: ["overview"],
  };
  return { children: { examples }, childrenOrders: ["examples"] };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("a page served without any of its blocks", () => {
  it("says there is nothing to show and who to ask", async () => {
    pageLayout.value = {
      layout: { options: {} },
      components: {},
      allComponentsHidden: true,
    };
    const host = await renderPage();
    const empty = host.querySelector("aside");
    expect(empty?.getAttribute("data-variant")).toBe("no-access");
    expect(empty?.textContent).toContain(EMPTY_TITLE_KEY);
    expect(empty?.textContent).toContain(EMPTY_DESCRIPTION_KEY);
    expect(host.querySelector(".dms-page-stack")).toBeNull();
  });

  it("stays put, even with a page nested under it the viewer can open", async () => {
    pageLayout.value = {
      layout: { options: {} },
      components: {},
      allComponentsHidden: true,
    };
    siteLayoutTree.value = treeWithNestedPage(true);
    const host = await renderPage();
    expect(navigateDms).not.toHaveBeenCalled();
    expect(host.querySelector("aside")).not.toBeNull();
  });

  it("draws the blocks it was served instead", async () => {
    pageLayout.value = {
      layout: { options: {} },
      components: { stats: { componentName: "StatGroup" } },
    };
    const host = await renderPage();
    expect(host.querySelector("aside")).toBeNull();
    expect(host.querySelector("[data-component]")).not.toBeNull();
  });

  it("leaves a page that declares no block as it is", async () => {
    pageLayout.value = { layout: { options: {} }, components: {} };
    const host = await renderPage();
    expect(host.querySelector("aside")).toBeNull();
  });

  it("stays quiet while the layout is still loading", async () => {
    pageLayout.value = null;
    const host = await renderPage();
    expect(host.querySelector("aside")).toBeNull();
  });
});
