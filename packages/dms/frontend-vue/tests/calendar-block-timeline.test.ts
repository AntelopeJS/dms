// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { CATEGORIES } from "./fixtures/calendarData";
import { CalendarRoute } from "./fixtures/calendarRoute";
import type {
  CalendarEvent,
  CalendarTimelineView,
  CalendarPropsSerialized,
  CalendarResource,
  CalendarResourceGroup,
  CalendarSlot,
} from "../layers/dms-ui/app/types/calendar.generated";
import {
  all,
  mountCalendar,
  one,
  useCalendarHarness,
} from "./fixtures/calendarHarness";

useCalendarHarness();

const ROOMS: CalendarResource[] = [
  { id: "room-a", label: "Room A", description: "Ground floor" },
  { id: "room-b", label: "Room B" },
  { id: "vault", label: "Vault", editable: false },
];

const SLOTS: CalendarSlot[] = [
  { id: "S1", label: "S1", start: "08:00", end: "10:00" },
  { id: "S2", label: "S2", start: "10:00", end: "12:00" },
];

const ev = (
  id: string,
  start: string,
  end: string,
  resourceIds?: string[],
  more: Partial<CalendarEvent> = {},
): CalendarEvent => ({
  id,
  title: `Event ${id}`,
  start,
  end,
  resourceIds,
  ...more,
});

const route = (...events: CalendarEvent[]) =>
  new CalendarRoute({ events, categories: CATEGORIES });

const timeline = (
  options: CalendarPropsSerialized = {},
  view: Omit<CalendarTimelineView, "type"> = {},
): CalendarPropsSerialized => ({
  views: [{ type: "timeline", ...view }],
  ...options,
  resources: { items: ROOMS, ...options.resources },
});

const labels = (el: HTMLElement) =>
  all(el, "[data-calendar-column-header]").map((cell) =>
    cell.textContent.trim(),
  );
const rows = (el: HTMLElement) =>
  all(el, "[data-calendar-resource]").map(
    (row) => row.dataset.calendarResource,
  );
const boxOf = (el: HTMLElement, resource: string, id: string) => {
  const chip = one(
    el,
    `[data-calendar-resource=${resource}] [data-calendar-occurrence=${id}]`,
  );
  const box = chip.closest<HTMLElement>("[data-calendar-timeline-item]");
  if (!box) throw new Error("The chip has no box.");
  return {
    left: box.style.left,
    width: box.style.width,
    top: box.style.top,
  };
};

describe("the rows of the timeline", () => {
  it("draws a row per resource with its label and description, in the order declared: fails on a timeline that draws a column per resource", async () => {
    const { el } = await mountCalendar(route(), timeline());
    expect(rows(el)).toEqual(["room-a", "room-b", "vault"]);
    expect(
      one(el, "[data-calendar-resource=room-a] [data-calendar-row-header]")
        .textContent,
    ).toContain("Ground floor");
  });

  it("draws an event on each resource it is planned on and leaves out one planned on none: fails on an event drawn once, or in a row of no resource", async () => {
    const { el } = await mountCalendar(
      route(
        ev("both", "2026-10-26T09:00:00+01:00", "2026-10-26T10:00:00+01:00", [
          "room-a",
          "room-b",
        ]),
        ev("loose", "2026-10-26T09:00:00+01:00", "2026-10-26T10:00:00+01:00"),
      ),
      timeline({}, { scale: "hour" }),
    );
    expect(
      all(el, "[data-calendar-occurrence]").map(
        (chip) =>
          `${chip.closest("[data-calendar-resource]")?.getAttribute("data-calendar-resource")}:${chip.getAttribute("data-calendar-occurrence")}`,
      ),
    ).toEqual(["room-a:both", "room-b:both"]);
  });

  it("stacks events that overlap in a row in lanes and grows the row: fails on events drawn over each other", async () => {
    const { el } = await mountCalendar(
      route(
        ev("one", "2026-10-26T09:00:00+01:00", "2026-10-26T11:00:00+01:00", [
          "room-a",
        ]),
        ev("two", "2026-10-26T10:00:00+01:00", "2026-10-26T12:00:00+01:00", [
          "room-a",
        ]),
        ev("later", "2026-10-26T11:00:00+01:00", "2026-10-26T12:00:00+01:00", [
          "room-a",
        ]),
      ),
      timeline({}, { scale: "hour" }),
    );
    expect(boxOf(el, "room-a", "one").top).toBe("4px");
    expect(boxOf(el, "room-a", "two").top).toBe("32px");
    expect(boxOf(el, "room-a", "later").top).toBe("4px");
    expect(one(el, "[data-calendar-resource=room-a]").style.height).toBe(
      "64px",
    );
    expect(one(el, "[data-calendar-resource=room-b]").style.height).toBe(
      "44px",
    );
  });
});

describe("the groups of the timeline", () => {
  const GROUPS: CalendarResourceGroup[] = [
    { id: "liege", label: "Liège store" },
    { id: "namur", label: "Namur store", collapsed: true },
  ];
  const GROUPED: CalendarResource[] = [
    { id: "r1", label: "Anne", group: "namur" },
    { id: "r2", label: "Ben", group: "liege" },
    { id: "r3", label: "Cleo" },
    { id: "r4", label: "Dan", group: "liege" },
  ];
  const options = { resources: { items: GROUPED, groups: GROUPS } };

  const layoutOf = (el: HTMLElement) =>
    all(el, "[data-calendar-group], [data-calendar-resource]").map(
      (row) => row.dataset.calendarGroup ?? row.dataset.calendarResource,
    );

  it("lists the resources of no group, then each group under its header: fails on a flat list", async () => {
    const { el } = await mountCalendar(route(), timeline(options));
    expect(layoutOf(el)).toEqual(["r3", "liege", "r2", "r4", "namur"]);
  });

  it("starts a collapsed group folded, its header keeping its count: fails on a group that ignores collapsed or loses its count when folded", async () => {
    const { el } = await mountCalendar(route(), timeline(options));
    const header = one(el, "[data-calendar-group=namur]");
    expect(one(header, "[data-calendar-group-count]").textContent.trim()).toBe(
      "1",
    );
    expect(
      one(header, "[data-calendar-group-toggle]").getAttribute("aria-expanded"),
    ).toBe("false");
    expect(el.querySelector("[data-calendar-resource=r1]")).toBeNull();
  });

  it("folds and unfolds a group on its control, whose accessible name says which: fails on a control that never folds or never unfolds", async () => {
    const { el, settle } = await mountCalendar(route(), timeline(options));
    const toggle = () =>
      one(el, "[data-calendar-group=liege] [data-calendar-group-toggle]");
    expect(toggle().getAttribute("aria-label")).toBe(
      'dms.calendar.timeline.fold_group {"name":"Liège store"}',
    );
    toggle().click();
    await settle();
    expect(layoutOf(el)).toEqual(["r3", "liege", "namur"]);
    expect(
      one(
        el,
        "[data-calendar-group=liege] [data-calendar-group-count]",
      ).textContent.trim(),
    ).toBe("2");
    expect(toggle().getAttribute("aria-label")).toBe(
      'dms.calendar.timeline.unfold_group {"name":"Liège store"}',
    );
    toggle().click();
    await settle();
    expect(layoutOf(el)).toEqual(["r3", "liege", "r2", "r4", "namur"]);
  });

  it("opens a group the route answers as collapsed folded as well: fails on a group folded by the block's options only", async () => {
    const seen = new CalendarRoute({
      events: [],
      resources: GROUPED,
      resourceGroups: [{ id: "liege", label: "Liège store", collapsed: true }],
    });
    const { el } = await mountCalendar(
      seen,
      timeline({ resources: { items: undefined } }),
    );
    expect(layoutOf(el)).toEqual(["r1", "r3", "liege"]);
  });
});

describe("the columns of the timeline by scale", () => {
  const day = "2026-10-26T08:00:00+01:00";

  it("draws each hour from dayStart to dayEnd for a scale of hour: fails on columns that run past dayEnd or start at midnight", async () => {
    const { el } = await mountCalendar(
      route(),
      timeline(
        {},
        { scale: "hour", days: 1, dayStart: "08:00", dayEnd: "12:00" },
      ),
    );
    expect(labels(el)).toEqual(["08:00", "09:00", "10:00", "11:00"]);
  });

  it("draws the hours to midnight when dayEnd is not after dayStart, as a time grid does (fails when the timeline is left without a column)", async () => {
    const { el } = await mountCalendar(
      route(),
      timeline(
        {},
        { scale: "hour", days: 1, dayStart: "22:00", dayEnd: "06:00" },
      ),
    );
    expect(labels(el)).toEqual(["22:00", "23:00"]);
  });

  it("draws a column per slot of each day for a scale of slot, the time between slots left out: fails on columns for the hours between slots", async () => {
    const { el } = await mountCalendar(
      route(ev("a", day, day, ["room-a"])),
      timeline({ resources: { slots: SLOTS } }, { scale: "slot", days: 2 }),
    );
    expect(labels(el)).toEqual(["S1", "S2", "S1", "S2"]);
  });

  it("draws a column per day for a scale of day: fails on a timeline by day that draws hours", async () => {
    const { el } = await mountCalendar(
      route(),
      timeline({}, { scale: "day", days: 3 }),
    );
    expect(labels(el)).toHaveLength(3);
    expect(all(el, "[data-calendar-day-header]")).toHaveLength(0);
  });

  it("draws hours for a slot scale without slots: fails on a timeline with no column", async () => {
    const { el } = await mountCalendar(
      route(),
      timeline(
        {},
        { scale: "slot", days: 1, dayStart: "08:00", dayEnd: "10:00" },
      ),
    );
    expect(labels(el)).toEqual(["08:00", "09:00"]);
  });

  it("defaults to slot when the block has slots, to hours over one day and to days over several: fails on a default that ignores the slots or the days", async () => {
    const withSlots = await mountCalendar(
      route(),
      timeline({ resources: { slots: SLOTS } }, { days: 1 }),
    );
    expect(labels(withSlots.el)).toEqual(["S1", "S2"]);
    const oneDay = await mountCalendar(
      route(),
      timeline({}, { days: 1, dayStart: "08:00", dayEnd: "10:00" }),
    );
    expect(labels(oneDay.el)).toEqual(["08:00", "09:00"]);
    const severalDays = await mountCalendar(route(), timeline({}, { days: 4 }));
    expect(labels(severalDays.el)).toHaveLength(4);
  });

  it("draws the 21 days of a timeline of 21 days on its first load: fails on a range that collapses to one day", async () => {
    const { el } = await mountCalendar(route(), timeline({}, { days: 21 }));
    expect(labels(el)).toHaveLength(21);
  });

  it("leaves out the hour a spring-forward day skips: fails on a column that draws 02:00 on 28 March 2027", async () => {
    const { el } = await mountCalendar(
      route(),
      timeline(
        {},
        { scale: "hour", days: 1, dayStart: "01:00", dayEnd: "05:00" },
      ),
      { query: { "team.date": "2027-03-28" } },
    );
    expect(labels(el)).toEqual(["01:00", "03:00", "04:00"]);
  });

  it("keeps the hour a fall-back day repeats in one column: fails on a column for each of the two 02:00 hours", async () => {
    const { el } = await mountCalendar(
      route(),
      timeline(
        {},
        { scale: "hour", days: 1, dayStart: "01:00", dayEnd: "05:00" },
      ),
      { query: { "team.date": "2026-10-25" } },
    );
    expect(labels(el)).toEqual(["01:00", "02:00", "03:00", "04:00"]);
  });

  it("leaves a hidden weekday out of the columns: fails on a column for Saturday", async () => {
    const { el } = await mountCalendar(
      route(),
      timeline({ time: { hiddenDays: [0, 6] } }, { days: 7 }),
    );
    expect(labels(el)).toHaveLength(5);
  });
});

describe("where an event lies along the columns", () => {
  const options = (extra: CalendarPropsSerialized = {}) =>
    timeline(
      { resources: { slots: SLOTS }, ...extra },
      { scale: "hour", days: 2, dayStart: "08:00", dayEnd: "12:00" },
    );

  it("lies from its start to its end inside the hours: fails on a stretch measured from midnight", async () => {
    const { el } = await mountCalendar(
      route(
        ev("a", "2026-10-26T09:00:00+01:00", "2026-10-26T11:00:00+01:00", [
          "room-a",
        ]),
      ),
      options(),
    );
    expect(boxOf(el, "room-a", "a")).toMatchObject({
      left: "12.5%",
      width: "25%",
    });
  });

  it("spans the day columns of an all-day event: fails on an all-day event drawn as a sliver", async () => {
    const { el } = await mountCalendar(
      route(
        ev("trip", "2026-10-27", "2026-10-27", ["room-a"], { allDay: true }),
      ),
      options(),
    );
    expect(boxOf(el, "room-a", "trip")).toMatchObject({
      left: "50%",
      width: "50%",
    });
  });

  it("runs on from the last slot of a day into the first slots of the next, the time between left out: fails on a stretch that covers the night", async () => {
    const { el } = await mountCalendar(
      route(
        ev("night", "2026-10-26T11:00:00+01:00", "2026-10-27T09:00:00+01:00", [
          "room-a",
        ]),
      ),
      timeline({ resources: { slots: SLOTS } }, { scale: "slot", days: 2 }),
    );
    expect(boxOf(el, "room-a", "night")).toMatchObject({
      left: "37.5%",
      width: "25%",
    });
  });

  it("gives a timeline by day the whole day to a timed event: fails on a shift drawn over part of its day cell", async () => {
    const { el } = await mountCalendar(
      route(
        ev("shift", "2026-10-27T09:30:00+01:00", "2026-10-27T18:30:00+01:00", [
          "room-a",
        ]),
      ),
      timeline({}, { scale: "day", days: 2 }),
    );
    expect(boxOf(el, "room-a", "shift")).toMatchObject({
      left: "50%",
      width: "50%",
    });
  });

  it("ends at the edge of the next slot when it ends in a break: fails on a stretch that counts the break as time", async () => {
    const { el } = await mountCalendar(
      route(
        ev("short", "2026-10-26T11:00:00+01:00", "2026-10-26T13:00:00+01:00", [
          "room-a",
        ]),
      ),
      timeline({ resources: { slots: SLOTS } }, { scale: "slot", days: 2 }),
    );
    expect(boxOf(el, "room-a", "short")).toMatchObject({
      left: "37.5%",
      width: "12.5%",
    });
  });

  it("keeps an event that falls in a break between slots visible, as a thin stretch: fails on an event that vanishes", async () => {
    const { el } = await mountCalendar(
      route(
        ev("lunch", "2026-10-26T12:30:00+01:00", "2026-10-26T13:30:00+01:00", [
          "room-a",
        ]),
      ),
      timeline({ resources: { slots: SLOTS } }, { scale: "slot", days: 1 }),
    );
    expect(one(el, "[data-calendar-occurrence=lunch]")).toBeTruthy();
  });
});

describe("the now line", () => {
  it("is drawn where a column shows the current time, 09:00 here: fails on a line in a timeline by day or at a wrong column", async () => {
    const { el } = await mountCalendar(
      route(),
      timeline(
        {},
        { scale: "hour", days: 1, dayStart: "08:00", dayEnd: "12:00" },
      ),
    );
    expect(one(el, "[data-calendar-now]").style.left).toBe("25%");
    const byDay = await mountCalendar(route(), timeline({}, { scale: "day" }));
    expect(byDay.el.querySelector("[data-calendar-now]")).toBeNull();
  });
});

describe("resourcesAtOnce on a timeline", () => {
  it("draws the rows of the resources picked, the first ones by default: fails on a timeline that draws every row", async () => {
    const { el } = await mountCalendar(
      route(),
      timeline({}, { resourcesAtOnce: 2 }),
    );
    expect(rows(el)).toEqual(["room-a", "room-b"]);
  });
});

describe("a read-only resource on a timeline", () => {
  it("is marked with a lock and draws its events read-only: fails on a row that looks editable", async () => {
    const { el } = await mountCalendar(
      route(
        ev("sealed", "2026-10-26T09:00:00+01:00", "2026-10-26T10:00:00+01:00", [
          "vault",
        ]),
      ),
      timeline({}, { scale: "hour" }),
    );
    expect(
      el.querySelector(
        "[data-calendar-resource=vault] [data-calendar-row-header] [aria-label='dms.calendar.timeline.read_only']",
      ),
    ).not.toBeNull();
    expect(
      el.querySelector("[data-calendar-resource=vault] [data-calendar-resize]"),
    ).toBeNull();
  });
});

describe("an hour timeline left open", () => {
  it("stays where it was scrolled when the day changes and its range does not (fails when each new range object scrolls it back to its start)", async () => {
    vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
    vi.setSystemTime(new Date("2026-10-26T22:59:30Z"));
    const { el, settle } = await mountCalendar(
      route(),
      timeline({}, { scale: "hour", days: 7 }),
      { query: { "team.date": "2026-10-26" } },
    );
    const scroller = one(el, "[data-calendar-timeline] > div");
    scroller.scrollLeft = 340;

    vi.advanceTimersByTime(60_000);
    await settle();

    expect(scroller.scrollLeft).toBe(340);
  });
});
