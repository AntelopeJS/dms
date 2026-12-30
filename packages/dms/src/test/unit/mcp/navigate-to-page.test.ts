import { expect } from "chai";
import { z } from "zod";
import { MCP_TOOLS } from "../../../mcp/tools";
import { registerConnection, unregisterConnection } from "../../../realtime";
import { pagesBySlug } from "../../../utils";
import { defined } from "../../helpers/defined";

const UnknownRouteSchema = z.object({
  error: z.object({ suggestions: z.array(z.string()) }),
});

const CONNECTION_ID = "navigate-to-page-connection";

const navigateToPage = defined(
  MCP_TOOLS.find((tool) => tool.name === "navigate_to_page"),
);

const registeredRoute = (): string =>
  Object.keys(pagesBySlug).find((slug) => !slug.includes(":")) ?? "/orders";

describe("navigate_to_page", () => {
  afterEach(() => {
    unregisterConnection(CONNECTION_ID);
  });

  it("sends the page to the leader tab of each open connection", async () => {
    const sent: { eventName: string; data: unknown }[] = [];
    registerConnection(CONNECTION_ID, {
      userId: "user",
      send: (eventName, data) => sent.push({ eventName, data }),
      close: async () => {},
    });

    const route = registeredRoute();
    const result = await navigateToPage.call({ path: `${route}/` });

    expect(sent).to.have.lengthOf(1);
    expect(sent[0]).to.deep.include({ eventName: "leader" });
    expect(defined(sent[0]).data).to.deep.include({
      topic: "dms:navigate",
      type: "navigate",
      payload: { path: route },
    });
    expect(result.content[0]).to.deep.include({ type: "text" });
    expect(JSON.stringify(result)).to.include("Moved the dashboard tab");
  });

  it("keeps the query of the path it sends", async () => {
    const sent: { eventName: string; data: unknown }[] = [];
    registerConnection(CONNECTION_ID, {
      userId: "user",
      send: (eventName, data) => sent.push({ eventName, data }),
      close: async () => {},
    });

    const route = registeredRoute();
    const result = await navigateToPage.call({ path: `${route}?name=x` });

    expect(defined(sent[0]).data).to.deep.include({
      payload: { path: `${route}?name=x` },
    });
    expect(JSON.stringify(result)).to.include(`${route}?name=x`);
  });

  it("answers a path of 100,000 slashes in under 2 seconds (fails on a pattern that looks for the end of the path again from each slash, 6 seconds or more)", async () => {
    const started = performance.now();
    const result = await navigateToPage.call({
      path: `a${"/".repeat(100_000)}a`,
    });

    expect(JSON.stringify(result)).to.include("unknown_route");
    expect(performance.now() - started).to.be.lessThan(2000);
  });

  it("suggests the routes most like an unknown one, however late they registered (fails when it lists the first routes registered)", async () => {
    const added = ["/warehouse/shipments", "/warehouse/pallets"];
    const page = defined(pagesBySlug[registeredRoute()]);
    try {
      for (const slug of added) {
        pagesBySlug[slug] = { ...page, fullSlug: slug };
      }
      const suggestionsFor = async (path: string) =>
        UnknownRouteSchema.parse(
          JSON.parse(
            defined((await navigateToPage.call({ path })).content[0]).text,
          ),
        ).error.suggestions;

      expect((await suggestionsFor("/warehouse/shipment"))[0]).to.equal(
        "/warehouse/shipments",
      );
      expect((await suggestionsFor("/pallets"))[0]).to.equal(
        "/warehouse/pallets",
      );
    } finally {
      for (const slug of added) delete pagesBySlug[slug];
    }
  });

  it("says no tab moved when no dashboard is open", async () => {
    const result = await navigateToPage.call({ path: registeredRoute() });

    expect(JSON.stringify(result)).to.include("No dashboard tab is open");
  });

  it("matches parameterized routes and refuses empty parameter segments or extra segments", async () => {
    const MatchedSchema = z.object({
      ok: z.literal(true),
      data: z.object({ path: z.string(), url: z.string(), tabs: z.number() }),
    });
    const RefusedSchema = z.object({
      ok: z.literal(false),
      error: z.object({ code: z.string() }),
    });
    const added = ["sales/orders/:orderId", "sales/orders/:orderId/lines"];
    try {
      for (const slug of added) {
        pagesBySlug[slug] = {
          id: slug,
          fullId: slug,
          fullSlug: slug,
          displayName: slug,
          category: undefined,
          layoutUrl: `/dms/pages/${slug}/pagelayout`,
        };
      }
      const matched = MatchedSchema.parse(
        JSON.parse(
          defined(
            (await navigateToPage.call({ path: "/sales/orders/42?tab=lines" }))
              .content[0],
          ).text,
        ),
      );
      expect(matched.data.path).to.equal("/sales/orders/42?tab=lines");
      expect(matched.data.tabs).to.equal(0);

      for (const bad of ["/sales/orders//lines", "/sales/orders/42/extra"]) {
        const refused = RefusedSchema.parse(
          JSON.parse(
            defined((await navigateToPage.call({ path: bad })).content[0]).text,
          ),
        );
        expect(refused.error.code).to.equal("unknown_route");
      }
    } finally {
      for (const slug of added) delete pagesBySlug[slug];
    }
  });
});
