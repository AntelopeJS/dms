import { expect } from "chai";
import {
  exportDocument,
  planExport,
  planScreens,
  planTitleKeys,
  translatedPlan,
} from "../../../mcp/mockup-export";
import { parseSpec } from "../../../mockup";

function keyedPlan() {
  const read = parseSpec(
    JSON.stringify({
      version: 1,
      categories: [{ id: "helio", title: "$helio.nav.root" }],
      pages: [
        { id: "home", title: "$demo.nav.home", category: "helio", tree: [] },
        { id: "bikes", title: "Bikes", parent: "home", tree: [] },
      ],
    }),
  );
  if (!read.ok) throw new Error(JSON.stringify(read.issues));
  const planned = planExport(
    read.spec,
    [],
    { annotations: false, includeSchema: false },
    new Date("2026-11-29T10:00:00Z"),
    [],
  );
  if (!planned.ok) throw new Error(JSON.stringify(planned.refusal));
  return planned.plan;
}

describe("[unit] mockup_export_pdf titles that are i18n keys", () => {
  it("prints the dashboard's translation of a category or page title, and a typed title as typed (fails when the PDF prints a raw `$…` key)", () => {
    const printed = keyedPlan();
    expect(planTitleKeys(printed)).to.have.members([
      "$helio.nav.root",
      "$demo.nav.home",
    ]);

    const translated = translatedPlan(
      printed,
      new Map([
        ["$helio.nav.root", "Helio"],
        ["$demo.nav.home", "Home"],
      ]),
    );

    expect(planScreens(translated).map((screen) => screen.path)).to.deep.equal([
      ["Helio", "Home"],
      ["Helio", "Home", "Bikes"],
    ]);
    const html = exportDocument(translated, "demo", new Map());
    expect(html).to.not.include("$");
    expect(html).to.include("Home · Bikes");
  });
});
