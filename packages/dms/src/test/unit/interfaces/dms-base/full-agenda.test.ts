import { expect } from "chai";
import {
  GetBlockSchema,
  GetBlockType,
  ValidateBlockOptions,
} from "@antelopejs/interface-dms/base/block-types";
import { CodeBlock } from "@antelopejs/interface-dms/base";
import {
  FullAgenda,
  type FullAgendaProps,
} from "@antelopejs/interface-dms/base/full-agenda";
import type { JsonValue } from "@antelopejs/interface-dms/base/types/json";

const COMPONENT_NAME = "dms-full-agenda-block";

/** Block options as a page could write them, valid or not. */
interface RawBlockOptions {
  [option: string]: JsonValue;
}

/** Every option and every key of its objects set at once, as a page author may write them. */
const FULL_OPTIONS: FullAgendaProps = {
  title: "Team calendar",
  description: { key: "agenda.description" },
  fetchUrl: "/api/team/events?site={{params.site}}",
  realtimeTopic: ["team-agenda"],
  saveUrl: "/api/team/save",
  conflicts: "detect",
  calendars: [
    { id: "design", label: "Design", color: "oklch(0.62 0.15 258)" },
    {
      id: "sales",
      label: "Sales",
      color: "success",
      icon: "i-ph-handshake",
      editable: false,
    },
    { id: "ops", label: { key: "agenda.ops" }, color: "var(--brand-teal)" },
  ],
  views: [
    "week",
    "month",
    { id: "three", type: "days", duration: 3, label: "3 days" },
    {
      id: "work",
      type: "list",
      duration: 14,
      hiddenDays: [0, 6],
      dayStart: "08:00",
      dayEnd: "18:00",
      slotMinutes: 15,
    },
  ],
  initialView: "work",
  weekStartsOn: 1,
  timeZone: "Europe/Brussels",
  hiddenDays: [0],
  dayStart: "07:00",
  dayEnd: "24:00",
  slotMinutes: 30,
  hourHeight: 56,
  scrollTime: "08:00",
  weekNumbers: true,
  overlap: "stack",
  tooltips: true,
  height: "fill",
  create: { trigger: "doubleClick", buttonLabel: "New meeting" },
  details: { container: "popover", editDirectly: true, size: "md" },
  fields: [
    { id: "title", label: "Subject", required: true },
    { id: "calendarId", kind: "select" },
    { id: "allDay", kind: "boolean" },
    { id: "start", kind: "datetime" },
    { id: "end", kind: "date" },
    { id: "client", label: "Client", kind: "text", placeholder: "Name" },
    {
      id: "place",
      label: "Place",
      kind: "select",
      options: [{ value: "Liège", label: "Liège", icon: "i-ph-map-pin" }],
    },
    { id: "notes", kind: "longText" },
    { id: "description", kind: "richText" },
  ],
  recurringEdit: "ask",
  eventActions: [
    {
      id: "done",
      label: "Mark as done",
      icon: "i-ph-check-circle",
      tone: "success",
      visibleWhen: { field: "done", in: [false] },
      target: {
        type: "api",
        url: "/api/team/done?id={{row.id}}",
        method: "POST",
        successMessage: "Done",
      },
    },
  ],
  toolbarActions: [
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
  facets: [
    {
      id: "place",
      label: "Place",
      field: "location",
      options: [{ value: "Liège", label: "Liège" }],
      multiple: true,
    },
  ],
  sidebar: {
    position: "right",
    width: 240,
    sections: ["miniCalendar", "calendars", "upcoming", "tip"],
    tip: "Drag an event to move it.",
  },
  legend: { title: "Teams", toggles: true, counts: false },
  search: true,
  toolbar: {
    title: true,
    today: true,
    navigation: true,
    viewSwitcher: true,
    datePicker: true,
    refresh: true,
    exportIcs: true,
  },
  eventContent: {
    time: true,
    subtitle: true,
    location: true,
    icon: true,
    badges: true,
    avatar: false,
    description: true,
  },
  undoSeconds: 10,
};

/** The options the block takes, sorted. */
const OPTIONS = [
  "calendars",
  "conflicts",
  "create",
  "dayEnd",
  "dayStart",
  "description",
  "details",
  "eventActions",
  "eventContent",
  "facets",
  "fetchUrl",
  "fields",
  "height",
  "hiddenDays",
  "hourHeight",
  "initialView",
  "legend",
  "overlap",
  "realtimeTopic",
  "recurringEdit",
  "saveUrl",
  "scrollTime",
  "search",
  "sidebar",
  "slotMinutes",
  "timeZone",
  "title",
  "toolbar",
  "toolbarActions",
  "tooltips",
  "undoSeconds",
  "views",
  "weekNumbers",
  "weekStartsOn",
];

/** Options that no page uses: the behaviour each one set keeps its default and the knob is gone. */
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

/** Options that belong to a later part of the block: resources and timeline, year and staged mode, booking and print. */
const LATER_PARTS = [
  "resources",
  "slots",
  "resourceAreaWidth",
  "columnMinWidth",
  "unscheduled",
  "saveMode",
  "review",
  "propose",
];

const valid = (options: RawBlockOptions) =>
  ValidateBlockOptions("FullAgenda", options).valid;

describe("[unit] interfaces/dms-base — FullAgenda", () => {
  it("serializes under its block component name", () => {
    const serialized = FullAgenda({ title: "Agenda" }).serializeSync();
    expect(serialized.componentName).to.equal(COMPONENT_NAME);
    expect(serialized.options).to.deep.include({ title: "Agenda" });
  });

  it("takes the bare call of a page under construction", () => {
    const serialized = FullAgenda().serializeSync();
    expect(serialized.componentName).to.equal(COMPONENT_NAME);
    expect(serialized.options).to.deep.equal({});
  });

  it("hands every option through as written", () => {
    const {
      realtimeTopic: _topic,
      eventActions: _event,
      toolbarActions: _toolbar,
      ...options
    } = FULL_OPTIONS;
    const serialized = FullAgenda(FULL_OPTIONS).serializeSync();
    expect(serialized.options).to.deep.include(options);
    expect(serialized.options?.eventActions).to.deep.equal(
      FULL_OPTIONS.eventActions,
    );
    expect(serialized.options?.toolbarActions).to.deep.equal(
      FULL_OPTIONS.toolbarActions,
    );
  });

  it("serializes the components its action targets open", () => {
    const serialized = FullAgenda({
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
      toolbarActions: [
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
    const [week] = serialized.options?.toolbarActions ?? [];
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
    const serialized = FullAgenda({
      eventActions: [{ id: "open", label: "Open", target }],
    }).serializeSync();
    expect(serialized.options?.eventActions?.[0]?.target).to.deep.equal(target);
  });
});

describe("[unit] interfaces/dms-base — FullAgenda catalog", () => {
  it("is listed with its block name and group", () => {
    const block = GetBlockType("FullAgenda");
    expect(block?.componentName).to.equal(COMPONENT_NAME);
    expect(block?.meta.group).to.equal("data");
  });

  it("lists the options of the contract and no other", () => {
    const listed = Object.keys(GetBlockType("FullAgenda")?.config ?? {}).sort();
    expect(listed).to.deep.equal(OPTIONS);
  });

  it("offers no knob for a behaviour that stays at its default", () => {
    const config = GetBlockType("FullAgenda")?.config ?? {};
    const offered = WITHOUT_KNOB.filter((option) => option in config);
    expect(offered).to.deep.equal([]);
  });

  it("offers nothing that belongs to a later part", () => {
    const config = GetBlockType("FullAgenda")?.config ?? {};
    const offered = LATER_PARTS.filter((option) => option in config);
    expect(offered).to.deep.equal([]);
  });

  it("describes its enums and its boolean", () => {
    const block = GetBlockType("FullAgenda");
    expect(block?.config.conflicts?.enum).to.deep.equal([
      "overwrite",
      "detect",
    ]);
    expect(block?.config.overlap?.enum).to.deep.equal(["columns", "stack"]);
    expect(block?.config.recurringEdit?.enum).to.deep.equal([
      "ask",
      "occurrence",
      "series",
    ]);
    expect(block?.config.search?.type).to.equal("boolean");
  });

  it("sets no default of its own, so an absent option keeps its documented default", () => {
    expect(GetBlockType("FullAgenda")?.defaults).to.deep.equal({});
    expect(GetBlockSchema("FullAgenda")?.parse({})).to.deep.equal({});
  });
});

describe("[unit] interfaces/dms-base — FullAgenda validation", () => {
  it("accepts a full set of options, and no option at all", () => {
    expect(ValidateBlockOptions("FullAgenda", FULL_OPTIONS).valid).to.equal(
      true,
    );
    expect(valid({})).to.equal(true);
  });

  it("accepts the serialized options of a full set", () => {
    const serialized = FullAgenda(FULL_OPTIONS).serializeSync();
    expect(
      ValidateBlockOptions("FullAgenda", serialized.options).valid,
    ).to.equal(true);
  });

  it("accepts a part switched off as `false`", () => {
    expect(
      valid({ sidebar: false, toolbar: false, legend: false, create: false }),
    ).to.equal(true);
  });

  it("accepts every colour form of a calendar", () => {
    const colored = (color: string): RawBlockOptions => ({
      calendars: [{ id: "a", label: "A", color }],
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
      valid({ calendars: [{ id: "a", label: "A", color: "teal" }] }),
    ).to.equal(false);
    expect(valid({ calendars: [{ id: "a", label: "A", color: 3 }] })).to.equal(
      false,
    );
  });

  it("refuses values outside its enums", () => {
    expect(valid({ conflicts: "merge" })).to.equal(false);
    expect(valid({ overlap: "grid" })).to.equal(false);
    expect(valid({ recurringEdit: "never" })).to.equal(false);
    expect(valid({ create: { trigger: "hover" } })).to.equal(false);
    expect(valid({ details: { container: "sheet" } })).to.equal(false);
    expect(valid({ details: { size: "xl" } })).to.equal(false);
    expect(valid({ sidebar: { position: "top" } })).to.equal(false);
  });

  it("refuses a view and a section of a later part", () => {
    expect(valid({ views: ["year"] })).to.equal(false);
    expect(valid({ views: [{ type: "timeline" }] })).to.equal(false);
    expect(valid({ views: [{ type: "resources" }] })).to.equal(false);
    expect(valid({ views: ["week", "month", "day", "list"] })).to.equal(true);
    expect(valid({ sidebar: { sections: ["unscheduled"] } })).to.equal(false);
    expect(valid({ sidebar: { sections: ["notices"] } })).to.equal(false);
  });

  it("refuses a field kind of a later part", () => {
    expect(valid({ fields: [{ id: "guest", kind: "relation" }] })).to.equal(
      false,
    );
    expect(valid({ fields: [{ id: "count", kind: "number" }] })).to.equal(
      false,
    );
  });
});

describe("[unit] interfaces/dms-base — FullAgenda ranges and shapes", () => {
  it("refuses values outside its ranges", () => {
    expect(valid({ weekStartsOn: 3 })).to.equal(false);
    expect(valid({ hiddenDays: [7] })).to.equal(false);
    expect(valid({ dayStart: "7h" })).to.equal(false);
    expect(valid({ dayEnd: "25:00" })).to.equal(false);
    expect(valid({ dayEnd: "24:30" })).to.equal(false);
    expect(valid({ dayEnd: "24:00" })).to.equal(true);
    expect(valid({ scrollTime: "8am" })).to.equal(false);
    expect(valid({ slotMinutes: 2 })).to.equal(false);
    expect(valid({ hourHeight: 8 })).to.equal(false);
    expect(valid({ undoSeconds: -1 })).to.equal(false);
    expect(valid({ undoSeconds: 0 })).to.equal(true);
    expect(valid({ views: [{ type: "days", duration: 0 }] })).to.equal(false);
    expect(valid({ views: [{ type: "list", slotMinutes: 1 }] })).to.equal(
      false,
    );
    expect(valid({ views: [{ type: "week", hiddenDays: [9] }] })).to.equal(
      false,
    );
  });

  it("refuses a time zone that is not an IANA one", () => {
    expect(valid({ timeZone: "Brussels" })).to.equal(false);
    expect(valid({ timeZone: "Europe/Brussels" })).to.equal(true);
  });

  it("refuses a text that is neither a string nor a composed text", () => {
    expect(valid({ title: 42 })).to.equal(false);
    expect(valid({ title: { key: "" } })).to.equal(false);
    expect(valid({ title: { key: "agenda.title" } })).to.equal(true);
    expect(valid({ legend: { title: 3 } })).to.equal(false);
    expect(valid({ sidebar: { tip: [] } })).to.equal(false);
    expect(valid({ calendars: [{ id: "a", label: 1 }] })).to.equal(false);
  });

  it("refuses an option of the wrong type", () => {
    expect(valid({ fetchUrl: 12 })).to.equal(false);
    expect(valid({ saveUrl: true })).to.equal(false);
    expect(valid({ search: "yes" })).to.equal(false);
    expect(valid({ weekNumbers: 1 })).to.equal(false);
    expect(valid({ height: "" })).to.equal(false);
    expect(valid({ realtimeTopic: 3 })).to.equal(false);
    expect(valid({ calendars: "design" })).to.equal(false);
    expect(valid({ views: "week" })).to.equal(false);
  });
});

describe("[unit] interfaces/dms-base — FullAgenda objects", () => {
  it("refuses a key of an object that is missing or of the wrong type", () => {
    expect(valid({ calendars: [{ label: "A" }] })).to.equal(false);
    expect(valid({ calendars: [{ id: "", label: "A" }] })).to.equal(false);
    expect(
      valid({ calendars: [{ id: "a", label: "A", editable: "no" }] }),
    ).to.equal(false);
    expect(valid({ fields: [{ label: "Subject" }] })).to.equal(false);
    expect(valid({ fields: [{ id: "title", required: "yes" }] })).to.equal(
      false,
    );
    expect(
      valid({ fields: [{ id: "place", options: [{ label: "Liège" }] }] }),
    ).to.equal(false);
    expect(
      valid({ facets: [{ id: "p", label: "P", field: "location" }] }),
    ).to.equal(false);
    expect(
      valid({
        facets: [{ id: "p", label: "P", field: "", options: [] }],
      }),
    ).to.equal(false);
    expect(valid({ views: [{ label: "Week" }] })).to.equal(false);
  });

  it("refuses an action without its target, and a condition without its values", () => {
    expect(valid({ eventActions: [{ id: "a", label: "A" }] })).to.equal(false);
    expect(valid({ toolbarActions: [{ id: "a", label: "A" }] })).to.equal(
      false,
    );
    const target = { type: "page", url: "/x" };
    expect(
      valid({
        eventActions: [
          { id: "a", label: "A", target, visibleWhen: { field: "done" } },
        ],
      }),
    ).to.equal(false);
    expect(
      valid({ eventActions: [{ id: "a", label: "A", tone: "pink", target }] }),
    ).to.equal(false);
  });

  it("refuses a toggle of a part that is not a boolean", () => {
    expect(valid({ toolbar: { today: "yes" } })).to.equal(false);
    expect(valid({ eventContent: { avatar: 1 } })).to.equal(false);
    expect(valid({ legend: { counts: "no" } })).to.equal(false);
    expect(valid({ create: { buttonLabel: 4 } })).to.equal(false);
  });
});
