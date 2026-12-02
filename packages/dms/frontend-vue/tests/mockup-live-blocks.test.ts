import { describe, expect, it } from "vitest";
import {
  decodePreviewState,
  encodePreviewState,
  isPreviewTree,
  type PreviewBlockTypes,
  type PreviewNode,
  reachesSiteApi,
  resolvePreviewTree,
  withoutLiveNodes,
} from "../layers/dms-ui/app/entries/utils/blockPreview";
import { mockupPreviewPath } from "../layers/dms-ui/app/entries/utils/mockupRealData";

const BLOCK_TYPES: PreviewBlockTypes = {
  KpiCard: { componentName: "dms-kpi-card" },
  TableView: { componentName: "dms-table-view", needsController: true },
};

const API = "/dms/pages/settings/workspace/billing";

/** A real block of a registered page, as the compiler marks it. */
function live(
  key: string,
  extra: Partial<PreviewNode> = {},
): PreviewNode & { id: string } {
  return {
    id: key,
    componentName: "dms-table-view",
    options: { fetchUrl: `${API}/${key}/rows` },
    live: { page: "settings.workspace.billing", api: API, key },
    ...extra,
  };
}

describe("a real block of a registered page in the preview", () => {
  it("is drawn although its block type needs a controller, and carries the page it is served by, while a spec node of the same type is still refused (fails when a live node gets the needs_backend notice, or the allowlist is skipped for a spec node)", () => {
    const [real, spec] = resolvePreviewTree(
      [live("plans"), { type: "TableView", options: { fetchUrl: "/x" } }],
      BLOCK_TYPES,
    );

    expect(real.issue).toBeUndefined();
    expect(real.componentName).toBe("dms-table-view");
    expect(real.live).toEqual({
      page: "settings.workspace.billing",
      api: API,
      key: "plans",
    });
    expect(real.options).toEqual({ fetchUrl: `${API}/plans/rows` });
    expect(spec.issue).toEqual({ key: "needs_backend", name: "TableView" });
    expect(spec.live).toBeUndefined();
  });

  it("keeps a real block's children real and a mockup block nested among them subject to the allowlist (fails when a mockup child of a real block skips the check, or a real child is refused)", () => {
    const [root] = resolvePreviewTree(
      {
        ...live("content"),
        children: [
          live("tasks"),
          { id: "ext-mine-0", type: "TableView", options: {} },
          { id: "ext-kpi-0", type: "KpiCard", options: { title: "Seats" } },
        ],
      },
      BLOCK_TYPES,
    );

    const [tasks, mine, kpi] = root.children;
    expect(tasks.live?.key).toBe("tasks");
    expect(tasks.issue).toBeUndefined();
    expect(mine.issue?.key).toBe("needs_backend");
    expect(kpi.issue).toBeUndefined();
    expect(kpi.live).toBeUndefined();
    expect(kpi.componentName).toBe("dms-kpi-card");
  });

  it("still refuses a URL that leaves the site and a load that writes, as for any block (fails when `live` is a way past the unsafe_url and unsafe_method rules)", () => {
    const [elsewhere, writes, relative] = resolvePreviewTree(
      [
        live("a", { options: { fetchUrl: "https://elsewhere.test/rows" } }),
        live("b", {
          options: { fetchUrl: `${API}/b`, fetchUrlMethod: "POST" },
        }),
        live("c", { options: { fetchUrl: `${API}/c` } }),
      ],
      BLOCK_TYPES,
    );

    expect(elsewhere.issue?.key).toBe("unsafe_url");
    expect(writes.issue?.key).toBe("unsafe_method");
    expect(relative.issue).toBeUndefined();
  });

  it("is a notice when it names no component (fails when a live node without a component is drawn as an empty block)", () => {
    const [node] = resolvePreviewTree(
      live("lost", { componentName: undefined }),
      BLOCK_TYPES,
    );

    expect(node.issue).toEqual({ key: "unknown_block", name: "lost" });
  });

  it("is read from a tree only in the shape the compiler writes: a page, an API path under /dms/pages/ and a key (fails when a node with another `live` passes the tree check)", () => {
    expect(isPreviewTree(live("plans"))).toBe(true);
    for (const wrong of [
      "yes",
      { page: "p", key: "k" },
      { page: "p", api: "/api/users", key: "k" },
      { page: "p", api: "https://elsewhere.test/dms/pages/p", key: "k" },
      { page: 1, api: API, key: "k" },
    ]) {
      expect(
        isPreviewTree({ componentName: "dms-table-view", live: wrong }),
      ).toBe(false);
    }
  });
});

describe("a live block's URL options", () => {
  const rowTemplate = (url: string) =>
    resolvePreviewTree(
      live("rows", { options: { invoicePdfUrl: url } }),
      BLOCK_TYPES,
    )[0].issue;

  it("accepts a template the real block fills per row or per route, and refuses a foreign literal, a literal that merely contains a token, and a method that writes (fails when `{{row.X}}` is refused as not a path of this site, or a token lets a foreign host through)", () => {
    expect(rowTemplate("{{row.invoicePdfUrl}}")).toBeUndefined();
    expect(rowTemplate("{{ row.invoice.url }}")).toBeUndefined();
    expect(rowTemplate("{{params.id}}/pdf")).toBeUndefined();
    expect(rowTemplate("{{query.next}}")).toBeUndefined();
    expect(rowTemplate(`${API}/invoices/{{row._id}}/pdf`)).toBeUndefined();
    expect(rowTemplate("https://elsewhere.test/{{row._id}}")?.key).toBe(
      "unsafe_url",
    );
    expect(rowTemplate("//elsewhere.test/{{row._id}}")?.key).toBe("unsafe_url");
    expect(rowTemplate("{{ nope }}")?.key).toBe("unsafe_url");
    expect(rowTemplate("{{row.x")?.key).toBe("unsafe_url");
    const [writes] = resolvePreviewTree(
      live("w", {
        options: { fetchUrl: "{{row.next}}", fetchUrlMethod: "DELETE" },
      }),
      BLOCK_TYPES,
    );
    expect(writes.issue?.key).toBe("unsafe_method");
  });

  it("does not accept the template on a node the spec writes (fails when a spec node may name a row template as its URL)", () => {
    const [spec] = resolvePreviewTree(
      { type: "KpiCard", options: { fetchUrl: "{{row.invoicePdfUrl}}" } },
      BLOCK_TYPES,
    );

    expect(spec.issue).toEqual({
      key: "unsafe_url",
      name: "KpiCard",
      value: "{{row.invoicePdfUrl}}",
    });
  });
});

describe("what keeps a spec's blocks off the site's API in a fixtures-only frame", () => {
  const fixturesOnly = { fixturesOnly: true };
  const spec = (url: string, options: PreviewNode["options"] = {}) =>
    resolvePreviewTree(
      { type: "KpiCard", options: { ...options, fetchUrl: url } },
      BLOCK_TYPES,
      fixturesOnly,
    )[0].issue;

  it("refuses a URL of a node the spec writes under /api/ or /dms/, the mockup's own routes aside, and the same URL on a real block is read (fails when the CSP's open API is reachable by a spec node, or a real block is refused it)", () => {
    expect(spec("/api/users")?.key).toBe("unsafe_url");
    expect(spec("/dms/pages/settings/workspace/members/x")?.key).toBe(
      "unsafe_url",
    );
    expect(spec("/dms/pagelayout?slug=settings")?.key).toBe("unsafe_url");
    expect(spec("/api/mockup/demo/pages/home/fixtures/rows")).toBeUndefined();
    const [real] = resolvePreviewTree(
      [
        live("a", { options: { fetchUrl: "/api/users" } }),
        live("b", {
          options: {
            fetchUrl: "/dms/pages/settings/workspace/members/x",
          },
        }),
      ],
      BLOCK_TYPES,
      fixturesOnly,
    );
    expect(real.issue).toBeUndefined();
  });

  it("reads the path the browser requests: dot segments and percent-encoding do not hide a route (fails when `/api/mockup/../users` passes for a mockup route, or `/%61pi/users` for a path outside the API)", () => {
    for (const url of [
      "/api/mockup/../users",
      "/api/mockup/%2e%2e/users",
      "/%61pi/users",
      "/dms/./pages/x",
      "/api/mockup/..%2fusers",
      "/api/%zz",
    ]) {
      expect(reachesSiteApi(url), url).toBe(true);
    }
    for (const url of [
      "/orders",
      "/orders?next=/api/users",
      "/images/logo.png",
      "/api/mockup/demo/pages/p/fixtures/k",
      "/dms-preview",
    ]) {
      expect(reachesSiteApi(url), url).toBe(false);
    }
  });

  it("leaves a link, an image and a fixture of the mockup alone, and does not apply outside a fixtures-only frame (fails when navigation links or sample images are refused, or a docs embed loses its /api/ blocks)", () => {
    expect(spec("/orders")).toBeUndefined();
    expect(spec("/images/logo.png")).toBeUndefined();
    const [docs] = resolvePreviewTree(
      { type: "KpiCard", options: { fetchUrl: "/api/blocks/stats" } },
      BLOCK_TYPES,
    );
    expect(docs.issue).toBeUndefined();
  });
});

describe("a live block from outside the viewer", () => {
  const tree: PreviewNode[] = [
    { ...live("a"), children: [live("b"), { type: "KpiCard" }] },
    { type: "KpiCard" },
  ];

  it("loses its mark, on every node of a tree, and the tree is otherwise as it was (fails when a nested live node keeps its mark, or a plain node changes)", () => {
    const stripped = withoutLiveNodes(tree);

    expect(JSON.stringify(stripped)).not.toContain('"live"');
    expect(stripped).toEqual([
      {
        id: "a",
        componentName: "dms-table-view",
        options: { fetchUrl: `${API}/a/rows` },
        children: [
          {
            id: "b",
            componentName: "dms-table-view",
            options: { fetchUrl: `${API}/b/rows` },
          },
          { type: "KpiCard" },
        ],
      },
      { type: "KpiCard" },
    ]);
    expect(withoutLiveNodes(live("one"))).not.toHaveProperty("live");
  });

  it("is not carried by `?state=`, whatever the link holds (fails when a linked state mounts a real block by the name it carries)", () => {
    const encoded = encodePreviewState({ tree });

    expect(JSON.stringify(decodePreviewState(encoded)?.tree)).not.toContain(
      '"live"',
    );
    expect(decodePreviewState(encoded)?.tree).toEqual(withoutLiveNodes(tree));
  });

  it("then goes through the block types as a node of the spec does: a controller block it names is refused, as is a component no block type has (fails when the mark's absence still draws the named component)", () => {
    const [table, custom] = resolvePreviewTree(
      withoutLiveNodes([
        live("t"),
        { id: "c", componentName: "saas-secret-panel", live: live("c").live },
      ]),
      BLOCK_TYPES,
    );

    expect(table.issue).toEqual({ key: "needs_backend", name: "TableView" });
    expect(custom.issue?.key).toBe("unknown_block");
    expect(custom.live).toBeUndefined();
  });
});

describe("the frame of a mockup that draws a registered page", () => {
  it("is the same document whichever page it draws and whatever real blocks that page has, fixtures-only unless Real data, marked as the viewer's page or Overview frame (fails when the document carries a page's routes, which would reload the frame when the page changes)", () => {
    expect(mockupPreviewPath(false, "page")).toBe(
      "/dms-preview?fixtures=only&frame=page",
    );
    expect(mockupPreviewPath(true, "page")).toBe("/dms-preview?frame=page");
    expect(mockupPreviewPath(false, "overview")).toBe(
      "/dms-preview?fixtures=only&frame=overview",
    );
    expect(mockupPreviewPath(true, "overview")).toBe(
      "/dms-preview?frame=overview",
    );
  });
});
