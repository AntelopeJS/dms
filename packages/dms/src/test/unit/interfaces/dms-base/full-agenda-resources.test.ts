import { expect } from "chai";
import { ValidateBlockOptions } from "@antelopejs/interface-dms/base/block-types";
import {
  FullAgenda,
  type FullAgendaProps,
} from "@antelopejs/interface-dms/base/full-agenda";
import type { JsonValue } from "@antelopejs/interface-dms/base/types/json";

interface RawBlockOptions {
  [option: string]: JsonValue;
}

const PLANNING: FullAgendaProps = {
  resources: [
    { id: "anna", label: "Anna", description: "Designer", group: "liege" },
    { id: "van", label: { key: "agenda.van" }, editable: false },
  ],
  resourceGroups: [
    { id: "liege", label: "Liège", description: "Store", collapsed: true },
  ],
  slots: [
    { id: "am", label: "Morning", start: "08:00", end: "12:00" },
    { id: "pm", label: { key: "agenda.pm" }, start: "13:00", end: "17:00" },
  ],
  views: [
    "resources",
    "timeline",
    { id: "people", type: "resources", duration: 2, resourcesAtOnce: 2 },
    { id: "plan", type: "timeline", scale: "slot", resourcesAtOnce: 1 },
    { id: "roster", type: "timeline", scale: "day", duration: 21 },
  ],
  sidebar: { sections: ["miniCalendar", "resources", "calendars"] },
  fields: [{ id: "title" }, { id: "resourceIds", label: "Person" }],
};

const valid = (options: RawBlockOptions) =>
  ValidateBlockOptions("FullAgenda", options).valid;

describe("[unit] interfaces/dms-base — FullAgenda resources and timeline", () => {
  it("accepts resources, their groups, slots and the two views, as declared and serialized", () => {
    expect(ValidateBlockOptions("FullAgenda", PLANNING).valid).to.equal(true);
    const serialized = FullAgenda(PLANNING).serializeSync();
    expect(serialized.options).to.deep.equal(PLANNING);
    expect(
      ValidateBlockOptions("FullAgenda", serialized.options).valid,
    ).to.equal(true);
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
      valid({ slots: [{ id: "s", label: "S", start, end }] });
    expect(slot("08:00", "10:00")).to.equal(true);
    expect(slot("10:00", "10:00")).to.equal(false);
    expect(slot("13:00", "08:00")).to.equal(false);
    expect(slot("8:00", "10:00")).to.equal(false);
  });

  it("refuses a resource, a group or a slot without its key or label", () => {
    expect(valid({ resources: [{ label: "Anna" }] })).to.equal(false);
    expect(valid({ resources: [{ id: "", label: "Anna" }] })).to.equal(false);
    expect(
      valid({ resources: [{ id: "a", label: "A", editable: "no" }] }),
    ).to.equal(false);
    expect(valid({ resourceGroups: [{ id: "g" }] })).to.equal(false);
    expect(
      valid({ resourceGroups: [{ id: "g", label: "G", collapsed: 1 }] }),
    ).to.equal(false);
    expect(
      valid({ slots: [{ id: "s", start: "08:00", end: "09:00" }] }),
    ).to.equal(false);
  });
});
