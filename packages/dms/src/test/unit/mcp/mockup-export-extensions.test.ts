import { expect } from "chai";
import { planExport } from "../../../mcp/mockup-export";
import type { JsonObject } from "../../../mockup";
import { parsed } from "../../helpers/mockup-issues";

describe("[unit] mockup export plan of a page that extends a module the mockup does not hold", () => {
  const PAGES: JsonObject = {
    version: 1,
    pages: [
      { id: "home", title: "Home", tree: [] },
      {
        id: "vehicles-extra",
        title: "Vehicles",
        extends: "modules.fleet.vehicles",
        tree: [],
      },
      { id: "extra", title: "Extra", parent: "vehicles-extra", tree: [] },
    ],
  };

  it("draws it and its sub-page with the app's pages (fails when no group holds them, so the customer file drops them)", () => {
    const result = planExport(parsed(PAGES), undefined, []);
    if (!result.ok) throw new Error(JSON.stringify(result.refusal));
    expect(result.plan.pages).to.deep.equal([
      "home",
      "vehicles-extra",
      "extra",
    ]);
  });
});
