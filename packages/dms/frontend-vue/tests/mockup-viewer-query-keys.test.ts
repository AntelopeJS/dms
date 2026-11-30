import { describe, expect, it } from "vitest";
import { mockupPageQuery } from "../layers/dms-ui/app/entries/utils/mockupLinks";
import keys from "./fixtures/viewer-query-keys.json";

describe("the viewer-owned query keys", () => {
  it("are the ones the backend compiler refuses in queryParamFilters (fails when mockupLinks.ts and table-param-filters.ts keep different lists)", () => {
    const probe = Object.fromEntries(
      [...keys.viewerOwned, ...keys.pageOwned].map((key) => [key, "x"]),
    );
    expect(Object.keys(mockupPageQuery(probe) ?? {}).sort()).toEqual(
      [...keys.pageOwned].sort(),
    );
  });
});
