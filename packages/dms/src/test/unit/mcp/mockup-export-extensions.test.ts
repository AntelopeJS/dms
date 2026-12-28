import { expect } from "chai";
import { planExport, planScreens } from "../../../mcp/mockup-export";
import type { JsonObject } from "../../../mockup";
import { parsed } from "../../helpers/mockup-issues";

describe("[unit] mockup_export_pdf plan of a page that extends a module the mockup does not hold", () => {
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
  const planned = (pages?: string[]) =>
    planExport(
      parsed(PAGES),
      [],
      { annotations: false, includeSchema: false, ...(pages && { pages }) },
      new Date("2026-11-29T10:00:00Z"),
      [],
    );
  const screensOf = (pages?: string[]) => {
    const result = planned(pages);
    if (!result.ok) throw new Error(JSON.stringify(result.refusal));
    return planScreens(result.plan).map(({ pageId, path }) => [pageId, path]);
  };

  it("prints it and its sub-page with the app's pages (fails when no group holds them, so the PDF drops them)", () => {
    expect(screensOf()).to.deep.equal([
      ["home", ["App", "Home"]],
      ["vehicles-extra", ["App", "Vehicles"]],
      ["extra", ["App", "Vehicles", "Extra"]],
    ]);
  });

  it("prints it when its id is asked (fails when the id is refused as unknown)", () => {
    expect(screensOf(["vehicles-extra"])).to.deep.equal([
      ["vehicles-extra", ["App", "Vehicles"]],
    ]);
  });
});
