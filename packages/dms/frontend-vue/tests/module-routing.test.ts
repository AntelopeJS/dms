/**
 * A module's own address (`/modules/<id>`) has no page: the navigation that
 * enters it goes to the module's landing page instead — its `landingPage`
 * when the caller may open it, else its first page — keeping the query and
 * the hash it was entered with. The middleware answers the landing page
 * rather than navigating to it, so the module's address never renders and,
 * in a server render, becomes the response's redirect. A page the browser
 * already draws at the module's address (a link that skipped the guard) loads
 * the landing page instead of navigating from its own setup.
 *
 * @packageDocumentation
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ref } from "vue";
import type { DmsMiddleware, DmsRoute } from "#dms/frontend-module";
import { MODULE_URL_PREFIX } from "../layers/dms-core/app/types/page";

interface TreeNode {
  id: string;
  fullSlug: string;
  layoutUrl?: string;
  hasAccess?: boolean;
  hidden?: boolean;
  isModuleRoot?: boolean;
  children: Record<string, TreeNode>;
  childrenOrders: string[];
}

function routeAt(fullPath: string): DmsRoute {
  return {
    path: fullPath.replace(/[?#].*$/, ""),
    fullPath,
    query: {},
    params: {},
    meta: {},
    matched: [],
  };
}

const navigateDms = vi.fn();

function node(
  id: string,
  fullSlug: string,
  children: TreeNode[] = [],
  page: Partial<TreeNode> = {},
): TreeNode {
  return {
    id,
    fullSlug,
    children: Object.fromEntries(children.map((child) => [child.id, child])),
    childrenOrders: children.map((child) => child.id),
    ...page,
  };
}

const PAGE = { layoutUrl: "/layout" };

function treeOf(moduleRoot: TreeNode): TreeNode {
  return node("", "/", [node("modules", "/modules", [moduleRoot])]);
}

const apiModule = (pages: Partial<Record<string, Partial<TreeNode>>> = {}) =>
  node(
    "api",
    "/modules/api",
    [
      node("monitor", "/modules/api", [
        node("routes", "/modules/api/routes", [], { ...PAGE, ...pages.routes }),
        node("overview", "/modules/api/overview", [], {
          ...PAGE,
          ...pages.overview,
        }),
      ]),
    ],
    { isModuleRoot: true },
  );

function stubSiteLayout(
  moduleRoot: TreeNode,
  landingPage?: string,
  hasAccess = true,
) {
  vi.stubGlobal("useSiteLayout", () => ({
    siteLayout: ref({}),
    siteLayoutTree: ref(treeOf(moduleRoot)),
    modules: ref({ api: { id: "api", hasAccess, landingPage } }),
    findMatchingRoute: (path: string) =>
      path.startsWith("/modules/api/") || path === "/modules/store"
        ? { metadata: {} }
        : null,
    loadSiteLayout: vi.fn(),
  }));
}

async function enter(fullPath: string, drawnThere = false) {
  const { default: middleware } =
    await import("../layers/dms-layout/app/middleware/module-routing.global");
  const to = routeAt(fullPath);
  return middleware(to, drawnThere ? to : routeAt("/home"));
}

beforeEach(() => {
  vi.resetModules();
  vi.stubGlobal("defineDmsMiddleware", (handler: DmsMiddleware) => handler);
  vi.stubGlobal("MODULE_URL_PREFIX", MODULE_URL_PREFIX);
  vi.stubGlobal("navigateDms", navigateDms);
  vi.stubGlobal("useHomepage", () => "/dashboard");
  vi.stubGlobal("useModuleHistory", () => ({ record: vi.fn() }));
  vi.stubGlobal("createDmsError", <ErrorInput>(error: ErrorInput) => error);
});

afterEach(() => {
  navigateDms.mockReset();
  vi.unstubAllGlobals();
});

describe("entering a module", () => {
  it("goes to the module's landingPage", async () => {
    stubSiteLayout(apiModule(), "overview");
    expect(await enter("/modules/api")).toBe("/modules/api/overview");
    expect(navigateDms).not.toHaveBeenCalled();
  });

  it("keeps the query and the hash it was entered with", async () => {
    stubSiteLayout(apiModule(), "overview");
    expect(await enter("/modules/api?live=0#errors")).toBe(
      "/modules/api/overview?live=0#errors",
    );
  });

  it("lands on the landingPage, never on the page last visited in the module", async () => {
    vi.stubGlobal("useModuleHistory", () => ({
      record: vi.fn(),
      getLast: () => "/modules/api/routes",
    }));
    stubSiteLayout(apiModule(), "overview");
    expect(await enter("/modules/api")).toBe("/modules/api/overview");
  });

  it("goes to the first page when there is no landingPage", async () => {
    stubSiteLayout(apiModule());
    expect(await enter("/modules/api")).toBe("/modules/api/routes");
  });

  it("goes to the first page of the menu, never to a hidden record page sorted before it", async () => {
    const pages = [
      node("route", "/modules/api/route/:id", [], { ...PAGE, hidden: true }),
      node("import", "/modules/api/import", [], { ...PAGE, hidden: true }),
    ];
    const list = node("routes", "/modules/api/routes", [], PAGE);
    const root = { isModuleRoot: true };
    stubSiteLayout(node("api", "/modules/api", [...pages, list], root));
    expect(await enter("/modules/api")).toBe("/modules/api/routes");
    stubSiteLayout(node("api", "/modules/api", pages, root));
    expect(await enter("/modules/api")).toBe("/modules/api/import");
  });

  it("goes to the first page the caller may open when the landingPage is closed to them", async () => {
    stubSiteLayout(apiModule({ overview: { hasAccess: false } }), "overview");
    expect(await enter("/modules/api")).toBe("/modules/api/routes");
  });

  it("sends to the homepage a caller who may open none of its pages", async () => {
    stubSiteLayout(
      apiModule({
        routes: { hasAccess: false },
        overview: { hasAccess: false },
      }),
      "overview",
    );
    await enter("/modules/api");
    expect(navigateDms).toHaveBeenCalledWith("/dashboard", { replace: true });
  });

  it("loads the landing page when the browser already draws the module's address", async () => {
    stubSiteLayout(apiModule(), "overview");
    const replace = vi.fn();
    vi.stubGlobal("window", { location: { replace } });
    expect(await enter("/modules/api?live=0", true)).toBe(false);
    expect(replace).toHaveBeenCalledWith("/modules/api/overview?live=0");
  });

  it("leaves the module store alone, a page of the Modules page rather than a module", async () => {
    stubSiteLayout(apiModule(), "overview");
    expect(await enter("/modules/store")).toBeUndefined();
    expect(navigateDms).not.toHaveBeenCalled();
  });

  it("still answers an unknown module with a not-found", async () => {
    stubSiteLayout(apiModule(), "overview");
    await expect(enter("/modules/crm")).rejects.toMatchObject({
      statusCode: 404,
    });
  });

  it("refuses a module closed to the caller with a 403, on its root and on its pages (fails when the caller is sent to the homepage with no word)", async () => {
    stubSiteLayout(apiModule(), "overview", false);
    for (const path of ["/modules/api", "/modules/api/routes"]) {
      await expect(enter(path)).rejects.toMatchObject({ statusCode: 403 });
    }
    expect(navigateDms).not.toHaveBeenCalled();
  });

  it("leaves a closed module that is the homepage to the page, which falls back to the first page the caller may open", async () => {
    vi.stubGlobal("useHomepage", () => "/modules/api/routes");
    stubSiteLayout(apiModule(), "overview", false);
    expect(await enter("/modules/api/routes")).toBeUndefined();
    expect(navigateDms).not.toHaveBeenCalled();
  });

  it("leaves a module page alone", async () => {
    stubSiteLayout(apiModule(), "overview");
    expect(await enter("/modules/api/routes?tab=tester")).toBeUndefined();
    expect(navigateDms).not.toHaveBeenCalled();
  });
});
