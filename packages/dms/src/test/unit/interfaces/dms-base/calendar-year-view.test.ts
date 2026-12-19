import { expect } from "chai";
import {
  GetBlockType,
  ValidateBlockOptions,
} from "@antelopejs/interface-dms/base/block-types";
import {
  CALENDAR_VIEW_TYPES,
  Calendar,
} from "@antelopejs/interface-dms/base/calendar";
import type { JsonValue } from "@antelopejs/interface-dms/base/types/json";

interface RawBlockOptions {
  [option: string]: JsonValue;
}

const valid = (options: RawBlockOptions) =>
  ValidateBlockOptions("Calendar", options).valid;

describe("[unit] interfaces/dms-base — Calendar year view", () => {
  it("lists the year among the view types; fails on a contract that leaves it out", () => {
    expect(CALENDAR_VIEW_TYPES).to.include("year");
  });

  it("accepts the year as a view, by its name and as an object with its own id and label; fails on a schema that takes the other views alone", () => {
    expect(valid({ views: ["year", "month", "list"] })).to.equal(true);
    expect(
      valid({ views: [{ type: "year", id: "planner", label: "Planner" }] }),
    ).to.equal(true);
  });

  it("serializes a page that declares the year first, staged and reviewed; fails on a serializer that drops one of them", () => {
    const serialized = Calendar({
      source: { fetchUrl: "/api/leave", saveUrl: "/api/leave/save" },
      views: ["year", "month"],
      saving: { mode: "staged", review: true },
    }).serializeSync();
    expect(serialized.options).to.deep.include({
      views: ["year", "month"],
      saving: { mode: "staged", review: true },
    });
    expect(ValidateBlockOptions("Calendar", serialized.options).valid).to.equal(
      true,
    );
  });

  it("names the year view in the description of the block; fails on a catalog that still lists the old views", () => {
    expect(GetBlockType("Calendar")?.meta.description).to.contain("year");
  });
});
