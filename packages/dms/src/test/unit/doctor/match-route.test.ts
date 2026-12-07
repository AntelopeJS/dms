import { expect } from "chai";
import type { RouteRecord } from "../../../doctor/inventory";
import { matchRoute } from "../../../doctor/match-route";

function route(method: string, location: string): RouteRecord {
  return {
    subject: `${method} ${location}`,
    method,
    location,
    source: { symbol: "Controller" },
    guards: [],
  };
}

const ROUTES = [
  route("GET", "/api/orders/:id"),
  route("GET", "/api/orders/export"),
  route("POST", "/api/orders/:id/refund"),
  route("GET", "/api/orders"),
];

function subjectOf(url: string, method = "GET"): string | undefined {
  return matchRoute(ROUTES, { url, method })?.subject;
}

describe("[unit] doctor route matching", () => {
  it("drops the query and the fragment, and matches the method in any case (fails when a query string is read as a segment)", () => {
    expect(subjectOf("/api/orders?status=open#top")).to.equal(
      "GET /api/orders",
    );
    expect(subjectOf("/api/orders", "get")).to.equal("GET /api/orders");
  });

  it("matches a :param to any segment, and prefers the literal route over it (fails when /api/orders/export is read as the :id route)", () => {
    expect(subjectOf("/api/orders/42")).to.equal("GET /api/orders/:id");
    expect(subjectOf("/api/orders/export")).to.equal("GET /api/orders/export");
  });

  it("reads a {{ token }} as a wildcard that lands on a :param before a literal (fails when a token standing for an id is matched to the export route)", () => {
    expect(subjectOf("/api/orders/{{ params.id }}")).to.equal(
      "GET /api/orders/:id",
    );
    expect(subjectOf("/api/orders/{{row.id}}/refund", "POST")).to.equal(
      "POST /api/orders/:id/refund",
    );
  });

  it("matches the method as well as the path, and needs the same number of segments (fails when a POST call is matched to the GET route)", () => {
    expect(subjectOf("/api/orders/42/refund")).to.equal(undefined);
    expect(subjectOf("/api/orders/42", "POST")).to.equal(undefined);
    expect(subjectOf("/api/orders/42/refund/now", "POST")).to.equal(undefined);
  });

  it("answers no route for a URL that is not a path or names a route nobody registered (fails when an external URL is matched by its path)", () => {
    expect(subjectOf("https://example.test/api/orders")).to.equal(undefined);
    expect(subjectOf("orders")).to.equal(undefined);
    expect(subjectOf("/api/unknown")).to.equal(undefined);
  });
});
