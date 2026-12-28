import { describe, expect, it } from "vitest";
import { resolveUrlVariables } from "../layers/dms-ui/app/entries/utils/urlVariables";

const resolve = (url: string, routeQuery: Record<string, string>) =>
  resolveUrlVariables(url, { routeQuery });

describe("a query value in a path of the API", () => {
  it.each([
    ["/api/ws/{{query.id}}/members", { id: ".." }],
    ["/api/ws/{{query.id}}/members", { id: "." }],
    ["/api/ws/{{query.a}}{{query.b}}/members", { a: ".", b: "." }],
  ])(
    "leaves %s unresolved with %j (fails when the value climbs out of its segment)",
    (url, query) => {
      expect(resolve(url, query)).toBeUndefined();
    },
  );

  it("still fills values that hold dots or stand after the question mark (fails when every dot is refused)", () => {
    expect(resolve("/api/files/{{query.f}}", { f: "a..b" })).toBe(
      "/api/files/a..b",
    );
    expect(resolve("/api/files/v{{query.f}}", { f: ".." })).toBe(
      "/api/files/v..",
    );
    expect(resolve("/api/files?under={{query.f}}", { f: ".." })).toBe(
      "/api/files?under=..",
    );
  });
});
