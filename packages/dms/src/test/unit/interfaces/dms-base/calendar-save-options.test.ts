import { expect } from "chai";
import {
  GetBlockType,
  ValidateBlockOptions,
} from "@antelopejs/interface-dms/base/block-types";
import "@antelopejs/interface-dms/base/calendar";
import type { JsonValue } from "@antelopejs/interface-dms/base/types/json";

interface RawBlockOptions {
  [option: string]: JsonValue;
}

const valid = (options: RawBlockOptions) =>
  ValidateBlockOptions("Calendar", options).valid;

const NOT_OFFERED = [
  "yearLayout",
  "rangeSelect",
  "selectAction",
  "backgrounds",
  "short",
  "style",
  "copyOnAltDrag",
];

describe("[unit] interfaces/dms-base — Calendar save options", () => {
  it("lists the shared save options with their enums and types; fails on a calendar that drops one of them from the catalog", () => {
    const config = GetBlockType("Calendar")?.config ?? {};
    expect(config.saveMode?.enum).to.deep.equal(["immediate", "staged"]);
    expect(config.review?.type).to.equal("boolean");
    expect(config.conflicts?.enum).to.deep.equal(["overwrite", "detect"]);
    expect(config.undoSeconds?.type).to.equal("number");
  });

  it("accepts a staged calendar with a review, and an immediate one; fails on a contract that takes only one mode", () => {
    expect(valid({ saveMode: "staged", review: true })).to.equal(true);
    expect(valid({ saveMode: "immediate", review: false })).to.equal(true);
    expect(valid({ saveMode: "staged" })).to.equal(true);
  });

  it("refuses a save mode that is not offered and a review that is not a boolean; fails on a schema that takes any value", () => {
    expect(valid({ saveMode: "later" })).to.equal(false);
    expect(valid({ saveMode: true })).to.equal(false);
    expect(valid({ review: "yes" })).to.equal(false);
  });

  it("offers no layout, range, background or copy option; fails on a contract that carries the options no page uses", () => {
    const config = GetBlockType("Calendar")?.config ?? {};
    const offered = NOT_OFFERED.filter((option) => option in config);
    expect(offered).to.deep.equal([]);
  });
});
