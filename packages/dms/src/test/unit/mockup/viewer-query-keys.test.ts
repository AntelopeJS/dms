import { expect } from "chai";
import { paramFilterIssues } from "../../../mockup/table-param-filters";
import { viewerQueryKeys as keys } from "../../helpers/viewer-query-keys";

function refusedKeys(candidates: readonly string[]): string[] {
  return candidates.filter(
    (key) =>
      paramFilterIssues(
        { queryParamFilters: { [key]: { field: "field" } } },
        "/p",
        undefined,
      ).length > 0,
  );
}

describe("the viewer-owned query keys of the compiler", () => {
  it("are the ones the viewer strips (fails when the backend and mockupLinks.ts keep different lists)", () => {
    expect(refusedKeys([...keys.viewerOwned, ...keys.pageOwned])).to.deep.equal(
      keys.viewerOwned,
    );
  });

  it("refuse queryParamFilters on a table without capabilities.filter (fails when only routeParamFilters is checked)", () => {
    const issues = paramFilterIssues(
      {
        queryParamFilters: { q: { field: "name" } },
        capabilities: { filter: false },
      },
      "/p",
      undefined,
    );
    expect(issues.map((issue) => issue.path)).to.deep.equal([
      "/p/queryParamFilters",
    ]);
  });
});
