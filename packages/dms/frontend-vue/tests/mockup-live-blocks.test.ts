import { describe, expect, it } from "vitest";
import {
  decodePreviewState,
  encodePreviewState,
  isPreviewTree,
  type PreviewBlockTypes,
  type PreviewNode,
  resolvePreviewTree,
} from "../layers/dms-ui/app/entries/utils/blockPreview";
import {
  liveApisOf,
  mockupPreviewPath,
} from "../layers/dms-ui/app/entries/utils/mockupRealData";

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
    const encoded = encodePreviewState({ tree: [live("plans")] });
    expect(decodePreviewState(encoded)?.tree).toEqual([live("plans")]);
  });
});

describe("the frame of a mockup that draws a registered page", () => {
  const page = (tree: PreviewNode[], realTree?: PreviewNode[]) => ({
    tree,
    ...(realTree && { realTree }),
  });

  it("names, once and in order, the API paths of the real blocks on every page it may draw, nested ones and the real tree's included (fails when a page's own set changes the document of another or a nested block is missed)", () => {
    const apis = liveApisOf([
      page([{ ...live("a"), children: [live("b")] }]),
      page(
        [],
        [
          {
            componentName: "dms-table-view",
            live: { page: "x", api: "/dms/pages/x", key: "t" },
          },
        ],
      ),
      page([{ type: "KpiCard" }]),
    ]);

    expect(apis).toEqual([API, "/dms/pages/x"]);
  });

  it("carries those paths on a fixtures-only document and on no other, so Real data keeps its document (fails when the Real data document gets a policy query or a fixtures one loses it)", () => {
    const sample = mockupPreviewPath(false, "page", [API, "/dms/pages/x"]);
    const real = mockupPreviewPath(true, "page", [API]);

    expect(new URL(sample, "http://x").searchParams.getAll("live")).toEqual([
      API,
      "/dms/pages/x",
    ]);
    expect(new URL(real, "http://x").searchParams.has("live")).toBe(false);
    expect(mockupPreviewPath(false, "page")).toBe(
      "/dms-preview?fixtures=only&frame=page",
    );
  });
});
