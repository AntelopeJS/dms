import { expect } from "chai";
import { ValidateBlockOptions } from "@antelopejs/interface-dms/base/block-types";
import {
  Calendar,
  type CalendarProps,
} from "@antelopejs/interface-dms/base/calendar";
import type { JsonValue } from "@antelopejs/interface-dms/base/types/json";

interface RawBlockOptions {
  [option: string]: JsonValue;
}

const PLANNING: CalendarProps = {
  resources: {
    items: [
      { id: "anna", label: "Anna", description: "Designer", group: "liege" },
      { id: "van", label: { key: "calendar.van" }, editable: false },
    ],
    groups: [
      { id: "liege", label: "Liège", description: "Store", collapsed: true },
    ],
    slots: [
      { id: "am", label: "Morning", start: "08:00", end: "12:00" },
      { id: "pm", label: { key: "calendar.pm" }, start: "13:00", end: "17:00" },
    ],
  },
  views: [
    "resources",
    "timeline",
    { id: "people", type: "resources", days: 2, resourcesAtOnce: 2 },
    { id: "plan", type: "timeline", scale: "slot", resourcesAtOnce: 1 },
    { id: "roster", type: "timeline", scale: "day", days: 21 },
  ],
  sidebar: { sections: ["miniCalendar", "resources", "categories"] },
  editing: {
    fields: [{ id: "title" }, { id: "resourceIds", label: "Person" }],
  },
};

const valid = (options: RawBlockOptions) =>
  ValidateBlockOptions("Calendar", options).valid;

describe("[unit] interfaces/dms-base — Calendar resources and timeline", () => {
  it("accepts resources, their groups, slots and the two views, as declared and serialized", () => {
    expect(ValidateBlockOptions("Calendar", PLANNING).valid).to.equal(true);
    const serialized = Calendar(PLANNING).serializeSync();
    expect(serialized.options).to.deep.equal(PLANNING);
    expect(ValidateBlockOptions("Calendar", serialized.options).valid).to.equal(
      true,
    );
  });

  it("refuses a count of resources at once below 1 or not whole, and an unknown scale", () => {
    expect(
      valid({ views: [{ type: "resources", resourcesAtOnce: 0 }] }),
    ).to.equal(false);
    expect(
      valid({ views: [{ type: "timeline", resourcesAtOnce: 1.5 }] }),
    ).to.equal(false);
    expect(valid({ views: [{ type: "timeline", scale: "week" }] })).to.equal(
      false,
    );
  });

  it("refuses a slot that does not end after it starts, or not written HH:MM", () => {
    const slot = (start: string, end: string) =>
      valid({ resources: { slots: [{ id: "s", label: "S", start, end }] } });
    expect(slot("08:00", "10:00")).to.equal(true);
    expect(slot("10:00", "10:00")).to.equal(false);
    expect(slot("13:00", "08:00")).to.equal(false);
    expect(slot("8:00", "10:00")).to.equal(false);
  });

  it("refuses a resource, a group or a slot without its key or label", () => {
    const resources = (items: JsonValue) => valid({ resources: { items } });
    const groups = (list: JsonValue) => valid({ resources: { groups: list } });
    expect(resources([{ label: "Anna" }])).to.equal(false);
    expect(resources([{ id: "", label: "Anna" }])).to.equal(false);
    expect(resources([{ id: "a", label: "A", editable: "no" }])).to.equal(
      false,
    );
    expect(groups([{ id: "g" }])).to.equal(false);
    expect(groups([{ id: "g", label: "G", collapsed: 1 }])).to.equal(false);
    expect(
      valid({
        resources: { slots: [{ id: "s", start: "08:00", end: "09:00" }] },
      }),
    ).to.equal(false);
  });
});
