import { expect } from "chai";
import type { JsonObject } from "../../../mockup";
import {
  compiled,
  extension,
  MEMBERS,
  specOf,
} from "../../helpers/mockup-extensions";
import { liveBlock, registeredPage } from "../../helpers/mockup-modules";

const REVENUE: JsonObject = {
  type: "KpiCard",
  options: { title: "Revenue", fetchUrl: "fixture:revenue" },
};
const PERIOD: JsonObject = { type: "PeriodSelector" };
const FIXTURES: JsonObject = {
  fixtures: { revenue: { value: 9, delta: 2 } },
};

const problems = (...args: Parameters<typeof compiled>) =>
  compiled(...args)
    .warnings.map(({ message }) => message)
    .filter((message) => message.includes("PeriodSelector"));

describe("[unit] what a page that extends another reads of the page drawn", () => {
  it("shows a change beside the PeriodSelector of the running page, nested or not, or of another page extending it (fails when only the extending page's own tree is searched)", () => {
    const target = (withPeriod: boolean) =>
      registeredPage(MEMBERS, [
        liveBlock(
          "toolbar",
          withPeriod ? [liveBlock("period", [], "dms-period-selector")] : [],
        ),
      ]);
    const card = extension("card", MEMBERS, FIXTURES, [REVENUE]);
    const period = extension("period", MEMBERS, {}, [PERIOD]);

    expect(problems(specOf([card]), [target(true)])).to.deep.equal([]);
    expect(problems(specOf([card, period]), [target(false)])).to.deep.equal([]);
    expect(problems(specOf([card]), [target(false)])).to.have.length(1);
  });

  it("gives a sub-page the fixtures of the page it names as its parent, when that page is drawn as part of another (fails when the ancestors searched are the first extending page's)", () => {
    const result = compiled(
      specOf([
        extension("lead", MEMBERS),
        extension("merged", MEMBERS, FIXTURES),
        {
          id: "detail",
          title: "Detail",
          parent: "merged",
          tree: [REVENUE],
        },
      ]),
    );
    const detail = result.pages.find(({ id }) => id === "detail");

    expect(result.issues).to.deep.equal([]);
    expect(detail?.parent).to.equal("lead");
    expect(detail?.tree[0].options?.fetchUrl).to.equal(
      "/api/mockup/demo/pages/merged/fixtures/revenue",
    );
  });
});
