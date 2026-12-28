// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { CATEGORIES, SPRINT } from "./fixtures/calendarData";
import { CalendarRoute } from "./fixtures/calendarRoute";
import type {
  CalendarData,
  CalendarEvent,
  CalendarResource,
  CalendarResourceGroup,
} from "../layers/dms-ui/app/types/calendar.generated";
import {
  all,
  buttonLabelled,
  mountCalendar,
  one,
  useCalendarHarness,
} from "./fixtures/calendarHarness";
import { pressKey, tabStops } from "./helpers/radio-groups";

useCalendarHarness();

const ROOMS: CalendarResource[] = [
  { id: "room-a", label: "Room A", description: "Ground floor" },
  { id: "room-b", label: "Room B" },
  { id: "room-c", label: "Room C" },
];

const onA: CalendarEvent = { ...SPRINT, resourceIds: ["room-a"] };
const onAandB: CalendarEvent = {
  id: "shared",
  title: "Design review",
  start: "2026-10-26T14:00:00+01:00",
  end: "2026-10-26T15:00:00+01:00",
  resourceIds: ["room-a", "room-b"],
};
const onNone: CalendarEvent = {
  id: "loose",
  title: "Loose end",
  start: "2026-10-26T11:00:00+01:00",
  end: "2026-10-26T12:00:00+01:00",
};
const tomorrowOnB: CalendarEvent = {
  id: "next",
  title: "Standup B",
  start: "2026-10-27T09:00:00+01:00",
  end: "2026-10-27T09:30:00+01:00",
  resourceIds: ["room-b"],
};

const route = (data: Partial<CalendarData> = {}) =>
  new CalendarRoute({
    events: [onA, onAandB, onNone, tomorrowOnB],
    categories: CATEGORIES,
    ...data,
  });

const OPTIONS = {
  views: ["resources" as const],
  resources: { items: ROOMS },
};

const columnsOf = (el: HTMLElement) =>
  all(el, "[data-calendar-resource][data-calendar-day]").map(
    (column) =>
      `${column.dataset.calendarResource}:${column.dataset.calendarDay}`,
  );
const chipsIn = (el: HTMLElement, resource: string, day?: string) =>
  all(
    el,
    `[data-calendar-resource=${resource}]${day ? `[data-calendar-day="${day}"]` : ""} [data-calendar-occurrence]`,
  ).map((chip) => chip.dataset.calendarOccurrence);
const headers = (el: HTMLElement) =>
  all(el, "[data-calendar-resource-header]").map((cell) => ({
    id: cell.dataset.calendarResourceHeader,
    text: cell.textContent.trim(),
  }));

describe("the resources view", () => {
  it("draws a column per resource under a header of its label and description: fails on a view that draws a column per day", async () => {
    const { el } = await mountCalendar(route(), OPTIONS);
    expect(columnsOf(el)).toEqual([
      "room-a:2026-10-26",
      "room-b:2026-10-26",
      "room-c:2026-10-26",
    ]);
    expect(headers(el)).toEqual([
      { id: "room-a", text: "Room AGround floor" },
      { id: "room-b", text: "Room B" },
      { id: "room-c", text: "Room C" },
    ]);
  });

  it("draws an event in each resource it is planned on and leaves out one planned on none: fails on an event drawn once, in no column or in every column", async () => {
    const { el } = await mountCalendar(route(), OPTIONS);
    expect(chipsIn(el, "room-a")).toEqual(["e1", "shared"]);
    expect(chipsIn(el, "room-b")).toEqual(["shared"]);
    expect(chipsIn(el, "room-c")).toEqual([]);
    expect(all(el, "[data-calendar-occurrence=loose]")).toHaveLength(0);
  });

  it("draws the days of each resource side by side, resources first, with a day row only over several days: fails on days first, or a day row over one day", async () => {
    const one_day = await mountCalendar(route(), OPTIONS);
    expect(all(one_day.el, "[data-calendar-day-header]")).toHaveLength(0);
    const { el } = await mountCalendar(route(), {
      views: [{ type: "resources", days: 2 }],
      resources: { items: ROOMS.slice(0, 2) },
    });
    expect(columnsOf(el).slice(-4)).toEqual([
      "room-a:2026-10-26",
      "room-a:2026-10-27",
      "room-b:2026-10-26",
      "room-b:2026-10-27",
    ]);
    expect(
      all(el, "[data-calendar-day-header]").map(
        (cell) => cell.dataset.calendarDayHeader,
      ),
    ).toEqual(["2026-10-26", "2026-10-27", "2026-10-26", "2026-10-27"]);
    expect(chipsIn(el, "room-b", "2026-10-27")).toEqual(["next"]);
    expect(chipsIn(el, "room-b", "2026-10-26")).toEqual(["shared"]);
  });

  it("takes the resources the route answers over the block's for an id both declare: fails on a block that keeps its own label", async () => {
    const seen = route({
      resources: [
        { id: "room-a", label: "Atrium" },
        { id: "room-d", label: "Room D" },
      ],
    });
    const { el } = await mountCalendar(seen, OPTIONS);
    expect(headers(el).map((cell) => cell.text)).toEqual([
      "Atrium",
      "Room B",
      "Room C",
      "Room D",
    ]);
  });
});

describe("the slots of a time grid", () => {
  const SLOTS = [
    { id: "S1", label: "S1", start: "08:00", end: "10:00" },
    { id: "S2", label: "S2", start: "10:00", end: "12:00" },
    { id: "S3", label: "S3", start: "14:00", end: "18:00" },
  ];

  it.each(["day", "week", "days", "resources"] as const)(
    "draws a line at each slot start in the %s view: fails on a grid that draws none, or one per slot end",
    async (type) => {
      const { el } = await mountCalendar(route(), {
        ...OPTIONS,
        views: [type],
        resources: { ...OPTIONS.resources, slots: SLOTS },
      });
      expect(
        all(el, "[data-calendar-slot-line]").map(
          (line) => line.dataset.calendarSlotLine,
        ),
      ).toEqual(["S1", "S2", "S3"]);
    },
  );

  it("leaves out a slot that starts outside the hours shown: fails on a line drawn before dayStart or after dayEnd", async () => {
    const { el } = await mountCalendar(route(), {
      ...OPTIONS,
      views: [{ type: "day", dayStart: "09:00", dayEnd: "13:00" }],
      resources: { ...OPTIONS.resources, slots: SLOTS },
    });
    expect(
      all(el, "[data-calendar-slot-line]").map(
        (line) => line.dataset.calendarSlotLine,
      ),
    ).toEqual(["S2"]);
  });
});

describe("the resources section of the sidebar", () => {
  const GROUPS: CalendarResourceGroup[] = [
    { id: "liege", label: "Liège store" },
    { id: "namur", label: "Namur store" },
  ];
  const GROUPED: CalendarResource[] = [
    { id: "r1", label: "Anne", group: "namur" },
    { id: "r2", label: "Ben", group: "liege" },
    { id: "r3", label: "Cleo" },
    { id: "r4", label: "Dan", group: "liege" },
  ];
  const sidebar = { sections: ["resources" as const] };

  it("lists the resources of no group first, then each group in the order declared: fails on a flat list or on groups in the order of their first resource", async () => {
    const { el } = await mountCalendar(route(), {
      ...OPTIONS,
      resources: { items: GROUPED, groups: GROUPS },
      sidebar,
    });
    const sections = all(el, "[data-calendar-resource-section]").map(
      (section) => ({
        group: section.dataset.calendarResourceSection ?? "",
        heading: section.querySelector("p")?.textContent.trim() ?? "",
        resources: all(section, "[data-calendar-resource-toggle]").map(
          (toggle) => toggle.textContent.trim(),
        ),
      }),
    );
    expect(sections).toEqual([
      { group: "", heading: "", resources: ["Cleo"] },
      { group: "liege", heading: "Liège store", resources: ["Ben", "Dan"] },
      { group: "namur", heading: "Namur store", resources: ["Anne"] },
    ]);
  });

  it("is left out of a view that draws no resource: fails on a section shown over a week", async () => {
    const { el } = await mountCalendar(route(), {
      ...OPTIONS,
      views: ["week"],
      sidebar,
    });
    expect(el.querySelector("[data-calendar-resources]")).toBeNull();
  });

  it("hides and shows a column on a click: fails on a click that only ever hides", async () => {
    const { el, settle } = await mountCalendar(route(), {
      ...OPTIONS,
      sidebar,
    });
    one(el, "[data-calendar-resource-toggle=room-b]").click();
    await settle();
    expect(columnsOf(el)).toEqual(["room-a:2026-10-26", "room-c:2026-10-26"]);
    one(el, "[data-calendar-resource-toggle=room-b]").click();
    await settle();
    expect(columnsOf(el)).toHaveLength(3);
  });

  it("never hides the last resource shown: fails on a click that empties the view", async () => {
    const { el, settle } = await mountCalendar(route(), {
      ...OPTIONS,
      resources: { items: ROOMS.slice(0, 2) },
      sidebar,
    });
    one(el, "[data-calendar-resource-toggle=room-a]").click();
    await settle();
    one(el, "[data-calendar-resource-toggle=room-b]").click();
    await settle();
    expect(columnsOf(el)).toEqual(["room-b:2026-10-26"]);
  });
});

describe("resourcesAtOnce", () => {
  const sidebar = { sections: ["resources" as const] };
  const FOUR = [...ROOMS, { id: "room-d", label: "Room D" }];
  const shown = (el: HTMLElement) =>
    all(el, "[data-calendar-resource-header]").map(
      (cell) => cell.dataset.calendarResourceHeader,
    );
  const pick = async (
    mounted: { el: HTMLElement; settle: () => Promise<void> },
    id: string,
  ) => {
    one(mounted.el, `[data-calendar-resource-toggle=${id}]`).click();
    await mounted.settle();
  };

  it("shows the first resources by default: fails on a view that shows every resource or the last ones", async () => {
    const { el } = await mountCalendar(route(), {
      views: [{ type: "resources", resourcesAtOnce: 2 }],
      resources: { items: FOUR },
      sidebar,
    });
    expect(shown(el)).toEqual(["room-a", "room-b"]);
  });

  it("acts as a radio with 1: a click shows that resource alone, a click on it again keeps it: fails on a click that adds the resource or hides the last one", async () => {
    const mounted = await mountCalendar(route(), {
      views: [{ type: "resources", resourcesAtOnce: 1 }],
      resources: { items: FOUR },
      sidebar,
    });
    await pick(mounted, "room-c");
    expect(shown(mounted.el)).toEqual(["room-c"]);
    await pick(mounted, "room-c");
    expect(shown(mounted.el)).toEqual(["room-c"]);
    expect(
      one(mounted.el, "[data-calendar-resource-toggle=room-c]").getAttribute(
        "role",
      ),
    ).toBe("radio");
  });

  it("keeps at most N resources and drops the oldest picked: fails on a pick that drops the newest or exceeds N", async () => {
    const mounted = await mountCalendar(route(), {
      views: [{ type: "resources", resourcesAtOnce: 2 }],
      resources: { items: FOUR },
      sidebar,
    });
    await pick(mounted, "room-c");
    expect(shown(mounted.el)).toEqual(["room-b", "room-c"]);
    await pick(mounted, "room-d");
    expect(shown(mounted.el)).toEqual(["room-c", "room-d"]);
  });

  it("unpicks a picked resource while another stays: fails on a click on a picked resource that never unpicks", async () => {
    const mounted = await mountCalendar(route(), {
      views: [{ type: "resources", resourcesAtOnce: 2 }],
      resources: { items: FOUR },
      sidebar,
    });
    await pick(mounted, "room-a");
    expect(shown(mounted.el)).toEqual(["room-b"]);
  });

  it("drops a picked resource the route no longer answers: fails on a stale id that leaves no column", async () => {
    const seen = route({ resources: FOUR });
    const mounted = await mountCalendar(seen, {
      views: [{ type: "resources", resourcesAtOnce: 1 }],
      sidebar,
      toolbar: { refresh: true },
    });
    await pick(mounted, "room-d");
    expect(shown(mounted.el)).toEqual(["room-d"]);
    seen.data = { events: [], resources: FOUR.slice(0, 3) };
    buttonLabelled(mounted.el, "dms.calendar.toolbar.refresh").click();
    await mounted.settle();
    expect(shown(mounted.el)).toEqual(["room-a"]);
  });

  it("is kept for a view of its own: fails on a pick of one view applied to another", async () => {
    const mounted = await mountCalendar(route(), {
      views: [
        { type: "resources", id: "pair", label: "Pair", resourcesAtOnce: 2 },
        { type: "resources", id: "solo", label: "Solo", resourcesAtOnce: 1 },
      ],
      resources: { items: FOUR },
      sidebar,
    });
    await pick(mounted, "room-d");
    buttonLabelled(mounted.el, "Solo").click();
    await mounted.settle();
    expect(shown(mounted.el)).toEqual(["room-a"]);
  });
});

describe("the resources picked one at a time", () => {
  it("are one named radio group over their sections, where an arrow picks the next and keeps the period (fails when each is a tab stop outside any group, or the arrow turns the calendar's page)", async () => {
    const { el, settle } = await mountCalendar(route(), {
      views: [{ type: "resources", resourcesAtOnce: 1 }],
      resources: {
        items: [
          { id: "room-a", label: "Room A", group: "liege" },
          { id: "room-b", label: "Room B", group: "namur" },
        ],
        groups: [
          { id: "liege", label: "Liège" },
          { id: "namur", label: "Namur" },
        ],
      },
      sidebar: { sections: ["resources"] },
    });
    const group = one(el, "[data-calendar-resources] [role=radiogroup]");
    const room = (id: string) =>
      one(el, `[data-calendar-resource-toggle=${id}]`);
    const columns = () =>
      all(el, "[data-calendar-resource-header]").map(
        (cell) => cell.dataset.calendarResourceHeader,
      );
    const title = one(el, "[data-calendar-time-grid]").ariaLabel;
    expect(group.getAttribute("aria-label")).toBe(
      "dms.calendar.sidebar.resources",
    );
    expect(tabStops(group)).toEqual([room("room-a")]);

    room("room-a").focus();
    pressKey(room("room-a"), "ArrowRight");
    await settle();

    expect(columns()).toEqual(["room-b"]);
    expect(document.activeElement).toBe(room("room-b"));
    expect(tabStops(group)).toEqual([room("room-b")]);
    expect(one(el, "[data-calendar-time-grid]").ariaLabel).toBe(title);
  });
});
