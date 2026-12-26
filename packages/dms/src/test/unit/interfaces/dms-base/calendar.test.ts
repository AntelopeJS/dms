import { expect } from "chai";
import {
  GetBlockSchema,
  GetBlockType,
  ValidateBlockOptions,
} from "@antelopejs/interface-dms/base/block-types";
import { CodeBlock } from "@antelopejs/interface-dms/base";
import {
  Calendar,
  type CalendarProps,
} from "@antelopejs/interface-dms/base/calendar";
import type { JsonValue } from "@antelopejs/interface-dms/base/types/json";

const COMPONENT_NAME = "dms-calendar-block";

interface RawBlockOptions {
  [option: string]: JsonValue;
}

const FULL_OPTIONS: CalendarProps = {
  title: "Team calendar",
  description: { key: "calendar.description" },
  source: {
    fetchUrl: "/api/team/events?site={{params.site}}",
    saveUrl: "/api/team/save",
    realtimeTopic: ["team-calendar"],
  },
  saving: {
    mode: "staged",
    review: true,
    conflicts: "detect",
    undoSeconds: 10,
  },
  categories: [
    { id: "design", label: "Design", color: "oklch(0.62 0.15 258)" },
    {
      id: "sales",
      label: "Sales",
      color: "success",
      icon: "i-ph-handshake",
      editable: false,
    },
    { id: "ops", label: { key: "calendar.ops" }, color: "var(--brand-teal)" },
  ],
  views: [
    "week",
    "month",
    "year",
    { id: "three", type: "days", days: 3, label: "3 days" },
    {
      id: "work",
      type: "list",
      days: 14,
      hiddenDays: [0, 6],
    },
    {
      id: "hours",
      type: "week",
      hiddenDays: [0, 6],
      dayStart: "08:00",
      dayEnd: "18:00",
    },
  ],
  defaultView: "work",
  time: {
    weekStartsOn: 1,
    zone: "Europe/Brussels",
    hiddenDays: [0],
    dayStart: "07:00",
    dayEnd: "24:00",
    weekNumbers: true,
  },
  height: "fill",
  editing: {
    create: { trigger: "doubleClick", buttonLabel: "New meeting" },
    details: { container: "popover", editDirectly: true },
    fields: [
      { id: "title", label: "Subject", required: true },
      { id: "categoryId", kind: "select" },
      { id: "allDay", kind: "boolean" },
      { id: "start", kind: "datetime" },
      { id: "end" },
      { id: "client", label: "Client", kind: "text", placeholder: "Name" },
      {
        id: "place",
        label: "Place",
        kind: "select",
        options: [{ value: "Liège", label: "Liège", icon: "i-ph-map-pin" }],
      },
      { id: "notes", kind: "longText" },
      { id: "description", kind: "richText" },
      {
        id: "guestId",
        label: "Guest",
        kind: "relation",
        relation: {
          searchUrl: "/api/team/guests",
          keyMapping: { label: "name", value: "id" },
        },
        required: true,
        placeholder: "Find a guest",
      },
    ],
  },
  recurrence: { edit: "ask" },
  eventActions: [
    {
      id: "done",
      label: "Mark as done",
      icon: "i-ph-check-circle",
      tone: "success",
      visibleWhen: { field: "done", in: [false] },
      shortcut: "D",
      target: {
        type: "api",
        url: "/api/team/done?id={{row.id}}",
        method: "POST",
        successMessage: "Done",
      },
    },
  ],
  customButtons: [
    {
      id: "recap",
      label: "Send the summary",
      icon: "i-ph-paper-plane-tilt",
      target: {
        type: "api",
        url: "/api/team/recap?from={{row.from}}&to={{row.to}}",
        method: "POST",
        successMessage: "Summary sent",
      },
    },
  ],
  quickFilters: [
    {
      field: "location",
      label: "Place",
      options: [{ value: "Liège", label: "Liège" }],
      multiple: true,
    },
  ],
  sidebar: {
    position: "right",
    sections: ["miniCalendar", "categories", "resources", "upcoming"],
  },
  search: true,
  toolbar: {
    title: true,
    today: true,
    navigation: true,
    viewSwitcher: true,
    datePicker: true,
    refresh: true,
    exportIcs: true,
    print: true,
  },
  resources: {
    items: [{ id: "room", label: "Room" }],
    groups: [{ id: "site", label: "Site" }],
    slots: [{ id: "am", label: "Morning", start: "08:00", end: "12:00" }],
  },
  propose: { param: "plan", url: "/api/team/proposal" },
};

const OPTIONS = [
  "categories",
  "customButtons",
  "defaultView",
  "description",
  "editing",
  "eventActions",
  "height",
  "propose",
  "quickFilters",
  "recurrence",
  "resources",
  "saving",
  "search",
  "sidebar",
  "source",
  "time",
  "title",
  "toolbar",
  "views",
];

const WITHOUT_KNOB = [
  "fetchUrlMethod",
  "saveUrlMethod",
  "staticData",
  "periodScope",
  "initialDate",
  "minDate",
  "maxDate",
  "businessHours",
  "snapMinutes",
  "nowIndicator",
  "allDayRow",
  "maxEventsPerDay",
  "defaultDurationMinutes",
  "editable",
  "dragMove",
  "dragResize",
  "copyOnAltDrag",
  "rangeSelect",
  "selectAction",
  "constraints",
  "recurringTexts",
  "detailsTexts",
  "eventAction",
  "urlState",
  "shortcuts",
  "responsive",
  "emptyLabel",
  "density",
];

const LATER_PARTS = ["resourceAreaWidth", "columnMinWidth", "unscheduled"];

const valid = (options: RawBlockOptions) =>
  ValidateBlockOptions("Calendar", options).valid;

describe("[unit] interfaces/dms-base — Calendar", () => {
  it("serializes under its block component name", () => {
    const serialized = Calendar({ title: "Calendar" }).serializeSync();
    expect(serialized.componentName).to.equal(COMPONENT_NAME);
    expect(serialized.options).to.deep.include({ title: "Calendar" });
  });

  it("takes the bare call of a page under construction", () => {
    const serialized = Calendar().serializeSync();
    expect(serialized.componentName).to.equal(COMPONENT_NAME);
    expect(serialized.options).to.deep.equal({});
  });

  it("hands every option through as written", () => {
    const {
      eventActions: _event,
      customButtons: _buttons,
      ...options
    } = FULL_OPTIONS;
    const serialized = Calendar(FULL_OPTIONS).serializeSync();
    expect(serialized.options).to.deep.include(options);
    expect(serialized.options?.eventActions).to.deep.equal(
      FULL_OPTIONS.eventActions,
    );
    expect(serialized.options?.customButtons).to.deep.equal(
      FULL_OPTIONS.customButtons,
    );
  });

  it("serializes the components its action targets open", () => {
    const serialized = Calendar({
      eventActions: [
        {
          id: "open",
          label: "Open",
          target: {
            type: "drawer",
            title: "Event",
            component: CodeBlock({ code: "{{row.title}}" }),
          },
        },
      ],
      customButtons: [
        {
          id: "week",
          label: "Template week",
          target: {
            type: "modal",
            component: CodeBlock({ code: "{{row.view}}" }),
          },
        },
      ],
    }).serializeSync();
    const [open] = serialized.options?.eventActions ?? [];
    const [week] = serialized.options?.customButtons ?? [];
    const drawer = open?.target.type === "drawer" ? open.target : undefined;
    const modal = week?.target.type === "modal" ? week.target : undefined;
    expect(drawer?.component.componentName).to.be.a("string");
    expect(drawer?.component.options).to.deep.include({
      code: "{{row.title}}",
    });
    expect(modal?.component.componentName).to.be.a("string");
    expect(modal?.component.options).to.deep.include({ code: "{{row.view}}" });
  });

  it("leaves a page target as it is", () => {
    const target = { type: "page" as const, url: "/tasks/{{row.id}}" };
    const serialized = Calendar({
      eventActions: [{ id: "open", label: "Open", target }],
    }).serializeSync();
    expect(serialized.options?.eventActions?.[0]?.target).to.deep.equal(target);
  });
});

describe("[unit] interfaces/dms-base — Calendar catalog", () => {
  it("is listed with its block name and group", () => {
    const block = GetBlockType("Calendar");
    expect(block?.componentName).to.equal(COMPONENT_NAME);
    expect(block?.meta.group).to.equal("data");
  });

  it("lists the options of the contract and no other", () => {
    const listed = Object.keys(GetBlockType("Calendar")?.config ?? {}).sort();
    expect(listed).to.deep.equal(OPTIONS);
  });

  it("offers no knob for a behaviour that stays at its default", () => {
    const config = GetBlockType("Calendar")?.config ?? {};
    const offered = WITHOUT_KNOB.filter((option) => option in config);
    expect(offered).to.deep.equal([]);
  });

  it("offers nothing that belongs to a later part", () => {
    const config = GetBlockType("Calendar")?.config ?? {};
    const offered = LATER_PARTS.filter((option) => option in config);
    expect(offered).to.deep.equal([]);
  });

  it("describes its enums and its boolean", () => {
    const block = GetBlockType("Calendar");
    expect(block?.config.saving?.properties?.conflicts?.enum).to.deep.equal([
      "overwrite",
      "detect",
    ]);
    expect(block?.config.recurrence?.properties?.edit?.enum).to.deep.equal([
      "ask",
      "occurrence",
      "series",
    ]);
    expect(block?.config.search?.type).to.equal("boolean");
  });

  it("sets no default of its own, so an absent option keeps its documented default", () => {
    expect(GetBlockType("Calendar")?.defaults).to.deep.equal({});
    expect(GetBlockSchema("Calendar")?.parse({})).to.deep.equal({});
  });
});

describe("[unit] interfaces/dms-base — Calendar validation", () => {
  it("accepts a full set of options, and no option at all", () => {
    expect(ValidateBlockOptions("Calendar", FULL_OPTIONS).valid).to.equal(true);
    expect(valid({})).to.equal(true);
  });

  it("accepts the serialized options of a full set", () => {
    const serialized = Calendar(FULL_OPTIONS).serializeSync();
    expect(ValidateBlockOptions("Calendar", serialized.options).valid).to.equal(
      true,
    );
  });

  it("accepts a part switched off as `false`", () => {
    expect(valid({ sidebar: false, toolbar: false })).to.equal(true);
    expect(valid({ editing: { create: false } })).to.equal(true);
  });

  it("accepts every colour form of a category", () => {
    const colored = (color: string): RawBlockOptions => ({
      categories: [{ id: "a", label: "A", color }],
    });
    for (const color of [
      "success",
      "#2D5BE3",
      "rgb(10 20 30)",
      "hsl(210 50% 40%)",
      "oklch(0.62 0.15 258)",
      "var(--brand-teal)",
    ]) {
      expect(valid(colored(color)), color).to.equal(true);
    }
  });

  it("refuses a colour that is neither a tone nor a CSS colour", () => {
    expect(
      valid({ categories: [{ id: "a", label: "A", color: "teal" }] }),
    ).to.equal(false);
    expect(valid({ categories: [{ id: "a", label: "A", color: 3 }] })).to.equal(
      false,
    );
  });

  it("refuses values outside its enums", () => {
    expect(valid({ saving: { conflicts: "merge" } })).to.equal(false);
    expect(valid({ recurrence: { edit: "never" } })).to.equal(false);
    expect(valid({ editing: { create: { trigger: "hover" } } })).to.equal(
      false,
    );
    expect(valid({ editing: { details: { container: "sheet" } } })).to.equal(
      false,
    );
    expect(valid({ sidebar: { position: "top" } })).to.equal(false);
  });

  it("refuses a view and a section of a later part", () => {
    expect(valid({ views: ["quarter"] })).to.equal(false);
    expect(valid({ views: [{ type: "gantt" }] })).to.equal(false);
    expect(valid({ views: ["week", "month", "day", "list"] })).to.equal(true);
    expect(valid({ sidebar: { sections: ["unscheduled"] } })).to.equal(false);
    expect(valid({ sidebar: { sections: ["notices"] } })).to.equal(false);
    expect(valid({ sidebar: { sections: ["tip"] } })).to.equal(false);
  });
});

describe("[unit] interfaces/dms-base — Calendar ranges and shapes", () => {
  it("refuses values outside its ranges", () => {
    expect(valid({ time: { weekStartsOn: 3 } })).to.equal(false);
    expect(valid({ time: { hiddenDays: [7] } })).to.equal(false);
    expect(valid({ time: { dayStart: "7h" } })).to.equal(false);
    expect(valid({ time: { dayEnd: "25:00" } })).to.equal(false);
    expect(valid({ time: { dayEnd: "24:30" } })).to.equal(false);
    expect(valid({ time: { dayEnd: "24:00" } })).to.equal(true);
    expect(valid({ saving: { undoSeconds: -1 } })).to.equal(false);
    expect(valid({ saving: { undoSeconds: 0 } })).to.equal(true);
    expect(valid({ views: [{ type: "days", days: 0 }] })).to.equal(false);
    expect(valid({ views: [{ type: "week", hiddenDays: [9] }] })).to.equal(
      false,
    );
  });

  it("refuses a time zone that is not an IANA one", () => {
    expect(valid({ time: { zone: "Brussels" } })).to.equal(false);
    expect(valid({ time: { zone: "Europe/Brussels" } })).to.equal(true);
  });

  it("refuses a text that is neither a string nor a composed text", () => {
    expect(valid({ title: 42 })).to.equal(false);
    expect(valid({ title: { key: "" } })).to.equal(false);
    expect(valid({ title: { key: "calendar.title" } })).to.equal(true);
    expect(valid({ categories: [{ id: "a", label: 1 }] })).to.equal(false);
  });

  it("refuses an option of the wrong type", () => {
    expect(valid({ source: { fetchUrl: 12 } })).to.equal(false);
    expect(valid({ source: { saveUrl: true } })).to.equal(false);
    expect(valid({ search: "yes" })).to.equal(false);
    expect(valid({ time: { weekNumbers: 1 } })).to.equal(false);
    expect(valid({ height: "" })).to.equal(false);
    expect(valid({ source: { realtimeTopic: 3 } })).to.equal(false);
    expect(valid({ categories: "design" })).to.equal(false);
    expect(valid({ views: "week" })).to.equal(false);
  });
});

describe("[unit] interfaces/dms-base — Calendar objects", () => {
  it("refuses a key of an object that is missing or of the wrong type", () => {
    expect(valid({ categories: [{ label: "A" }] })).to.equal(false);
    expect(valid({ categories: [{ id: "", label: "A" }] })).to.equal(false);
    expect(
      valid({ categories: [{ id: "a", label: "A", editable: "no" }] }),
    ).to.equal(false);
    const fields = (list: JsonValue) => valid({ editing: { fields: list } });
    expect(fields([{ label: "Subject" }])).to.equal(false);
    expect(fields([{ id: "title", required: "yes" }])).to.equal(false);
    expect(fields([{ id: "place", options: [{ label: "Liège" }] }])).to.equal(
      false,
    );
    expect(
      valid({ quickFilters: [{ label: "P", field: "location" }] }),
    ).to.equal(false);
    expect(
      valid({ quickFilters: [{ label: "P", field: "", options: [] }] }),
    ).to.equal(false);
    expect(valid({ views: [{ label: "Week" }] })).to.equal(false);
  });

  it("refuses an action without its target, and a condition without its values", () => {
    expect(valid({ eventActions: [{ id: "a", label: "A" }] })).to.equal(false);
    expect(valid({ customButtons: [{ id: "a", label: "A" }] })).to.equal(false);
    const target = { type: "page", url: "/x" };
    const offeredWhen = (visibleWhen: JsonValue) =>
      valid({ eventActions: [{ id: "a", label: "A", target, visibleWhen }] });
    const isBooked = { field: "status", in: ["booked"] };
    const isLate = { field: "start", greater: "2026-06-01" };
    expect(offeredWhen({ field: "done" })).to.equal(false);
    expect(offeredWhen({ all: [isBooked, { not: isLate }] })).to.equal(true);
    expect(offeredWhen({ all: [isBooked, { not: {} }] })).to.equal(false);
    expect(offeredWhen({ any: [] })).to.equal(false);
    expect(offeredWhen({ ...isBooked, ...isLate })).to.equal(false);
    expect(offeredWhen({ ...isLate, greater: "soon" })).to.equal(false);
    expect(
      valid({ eventActions: [{ id: "a", label: "A", tone: "pink", target }] }),
    ).to.equal(false);
  });

  it("refuses a toggle of a part that is not a boolean", () => {
    expect(valid({ toolbar: { today: "yes" } })).to.equal(false);
    expect(valid({ editing: { create: { buttonLabel: 4 } } })).to.equal(false);
  });
});
