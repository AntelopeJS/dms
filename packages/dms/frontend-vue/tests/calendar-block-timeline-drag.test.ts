// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { CATEGORIES } from "./fixtures/calendarData";
import { CalendarRoute, onlyChange } from "./fixtures/calendarRoute";
import type {
  CalendarEvent,
  CalendarResource,
  CalendarSlot,
  CalendarView,
  CalendarPropsSerialized,
} from "../layers/dms-ui/app/types/calendar.generated";
import {
  all,
  clickAt,
  dragThrough,
  mountCalendar,
  one,
  stubTimelineGeometry,
  timelinePoint,
  useCalendarHarness,
} from "./fixtures/calendarHarness";

useCalendarHarness();

const ROOMS: CalendarResource[] = [
  { id: "room-a", label: "Room A" },
  { id: "room-b", label: "Room B" },
  { id: "vault", label: "Vault", editable: false },
];
const SLOTS: CalendarSlot[] = [
  { id: "S1", label: "S1", start: "08:00", end: "10:00" },
  { id: "S2", label: "S2", start: "10:00", end: "12:00" },
];

const standup: CalendarEvent = {
  id: "e1",
  title: "Standup",
  start: "2026-10-26T09:00:00+01:00",
  end: "2026-10-26T10:00:00+01:00",
  resourceIds: ["room-a"],
};

const route = (...events: CalendarEvent[]) =>
  new CalendarRoute({ events, categories: CATEGORIES });

const timeline = (
  view: Omit<CalendarView, "type">,
  options: CalendarPropsSerialized = {},
): CalendarPropsSerialized => ({
  views: [{ type: "timeline", ...view }],
  resources: ROOMS,
  details: { container: "popover" },
  ...options,
});

const BY_HOUR = {
  scale: "hour" as const,
  duration: 1,
  dayStart: "08:00",
  dayEnd: "12:00",
};

const hourPoint = (hour: number, minutes: number, row: number) =>
  timelinePoint(4, hour - 8, minutes / 60, { resourceRows: row });
const chip = (el: HTMLElement, row: string, id: string) =>
  one(el, `[data-calendar-resource=${row}] [data-calendar-occurrence=${id}]`);

async function mounted(
  seen: CalendarRoute,
  options: CalendarPropsSerialized,
): Promise<HTMLElement> {
  const { el } = await mountCalendar(seen, options);
  stubTimelineGeometry(el);
  return el;
}

describe("moving an event on a timeline by hour", () => {
  it("moves it in time, keeping its length, by the shift between where it was grabbed and where it drops: fails on a drop that sets the start to the pointer", async () => {
    const seen = route(standup);
    const el = await mounted(seen, timeline({ ...BY_HOUR, slotMinutes: 30 }));
    await dragThrough(
      chip(el, "room-a", "e1"),
      hourPoint(9, 10, 0),
      hourPoint(11, 10, 0),
    );
    expect(onlyChange(seen.lastPost)).toMatchObject({
      kind: "move",
      patch: {
        start: "2026-10-26T11:00:00+01:00",
        end: "2026-10-26T12:00:00+01:00",
      },
      previous: { start: "2026-10-26T09:00:00+01:00" },
    });
  });

  it("snaps the shift to the step of the hours, 30 minutes here: fails on a shift snapped to 15 minutes or not at all", async () => {
    const seen = route(standup);
    const el = await mounted(seen, timeline({ ...BY_HOUR, slotMinutes: 30 }));
    await dragThrough(
      chip(el, "room-a", "e1"),
      hourPoint(9, 10, 0),
      hourPoint(10, 50, 0),
    );
    expect(onlyChange(seen.lastPost).patch).toMatchObject({
      start: "2026-10-26T10:30:00+01:00",
      end: "2026-10-26T11:30:00+01:00",
    });
  });

  it("snaps to the slotMinutes the view is given: fails on a step that ignores slotMinutes", async () => {
    const seen = route(standup);
    const el = await mounted(seen, timeline({ ...BY_HOUR, slotMinutes: 20 }));
    await dragThrough(
      chip(el, "room-a", "e1"),
      hourPoint(9, 10, 0),
      hourPoint(10, 50, 0),
    );
    expect(onlyChange(seen.lastPost).patch).toMatchObject({
      start: "2026-10-26T10:40:00+01:00",
    });
  });

  it("moves it to another resource's row in one move with the new resourceIds: fails on a move that leaves resourceIds out", async () => {
    const seen = route(standup);
    const el = await mounted(seen, timeline(BY_HOUR));
    await dragThrough(
      chip(el, "room-a", "e1"),
      hourPoint(9, 10, 0),
      hourPoint(9, 10, 1),
    );
    expect(onlyChange(seen.lastPost)).toMatchObject({
      kind: "move",
      patch: { resourceIds: ["room-b"] },
      previous: { resourceIds: ["room-a"] },
    });
  });

  it("draws the ghost in the row it would drop on, and the event moves there before the answer: fails on a ghost left in the origin row", async () => {
    const held = Promise.withResolvers<Record<string, never>>();
    const seen = route(standup);
    seen.willAnswer(held.promise);
    const el = await mounted(seen, timeline(BY_HOUR));
    await dragThrough(
      chip(el, "room-a", "e1"),
      hourPoint(9, 10, 0),
      hourPoint(9, 10, 1),
    );
    expect(
      all(el, "[data-calendar-resource=room-b] [data-calendar-occurrence=e1]"),
    ).toHaveLength(1);
    expect(
      all(el, "[data-calendar-resource=room-a] [data-calendar-occurrence=e1]"),
    ).toHaveLength(0);
    held.resolve({});
  });

  it("refuses a drop on a read-only resource's row, and the event stays: fails on a drop that posts", async () => {
    const seen = route(standup);
    const el = await mounted(seen, timeline(BY_HOUR));
    await dragThrough(
      chip(el, "room-a", "e1"),
      hourPoint(9, 10, 0),
      hourPoint(9, 10, 2),
    );
    expect(seen.posts).toHaveLength(0);
    expect(
      all(el, "[data-calendar-resource=room-a] [data-calendar-occurrence=e1]"),
    ).toHaveLength(1);
  });

  it("keeps an all-day event all-day, moved by days: fails on an all-day event turned into an hour-long one", async () => {
    const trip: CalendarEvent = {
      id: "trip",
      title: "Trip",
      start: "2026-10-26",
      end: "2026-10-26",
      allDay: true,
      resourceIds: ["room-a"],
    };
    const seen = route(trip);
    const { el } = await mountCalendar(
      seen,
      timeline({ ...BY_HOUR, duration: 2 }),
    );
    stubTimelineGeometry(el);
    await dragThrough(
      chip(el, "room-a", "trip"),
      timelinePoint(8, 1, 0.5, { resourceRows: 0 }),
      timelinePoint(8, 5, 0.5, { resourceRows: 0 }),
    );
    expect(onlyChange(seen.lastPost).patch).toMatchObject({
      allDay: true,
      start: "2026-10-27",
      end: "2026-10-27",
    });
  });
});

describe("resizing an event on a timeline by hour", () => {
  it("changes its end, snapped to the step of the hours: fails on a resize that moves the start", async () => {
    const seen = route(standup);
    const el = await mounted(seen, timeline({ ...BY_HOUR, slotMinutes: 30 }));
    await dragThrough(
      one(chip(el, "room-a", "e1"), "[data-calendar-resize=end]"),
      hourPoint(9, 58, 0),
      hourPoint(11, 40, 0),
    );
    expect(onlyChange(seen.lastPost)).toMatchObject({
      kind: "resize",
      patch: {
        start: "2026-10-26T09:00:00+01:00",
        end: "2026-10-26T11:30:00+01:00",
      },
    });
  });
});

describe("moving and resizing on a timeline by slot", () => {
  const BY_SLOT = { scale: "slot" as const, duration: 1 };
  const slotPoint = (slot: number, row: number) =>
    timelinePoint(2, slot, 0.5, { resourceRows: row });

  it("moves an event by whole slots, to the start of the slot it drops on wherever in the slot: fails on a drop that follows the pointer to a quarter hour", async () => {
    const seen = route(standup);
    const el = await mounted(seen, timeline(BY_SLOT, { slots: SLOTS }));
    await dragThrough(
      chip(el, "room-a", "e1"),
      timelinePoint(2, 0, 0.2, { resourceRows: 0 }),
      timelinePoint(2, 1, 0.8, { resourceRows: 0 }),
    );
    expect(onlyChange(seen.lastPost).patch).toMatchObject({
      start: "2026-10-26T11:00:00+01:00",
      end: "2026-10-26T12:00:00+01:00",
    });
  });

  it("moves by the exact distance between slot starts, whatever minute they start on: fails on a shift rounded to a quarter hour", async () => {
    const seen = route(standup);
    const el = await mounted(
      seen,
      timeline(BY_SLOT, {
        slots: [
          { id: "S1", label: "S1", start: "08:10", end: "10:00" },
          { id: "S2", label: "S2", start: "10:20", end: "12:00" },
        ],
      }),
    );
    await dragThrough(
      chip(el, "room-a", "e1"),
      timelinePoint(2, 0, 0.5, { resourceRows: 0 }),
      timelinePoint(2, 1, 0.5, { resourceRows: 0 }),
    );
    expect(onlyChange(seen.lastPost).patch).toMatchObject({
      start: "2026-10-26T11:10:00+01:00",
      end: "2026-10-26T12:10:00+01:00",
    });
  });

  it("leaves the event where it was when it drops in its own slot: fails on a drop that posts a no-op move", async () => {
    const seen = route(standup);
    const el = await mounted(seen, timeline(BY_SLOT, { slots: SLOTS }));
    await dragThrough(chip(el, "room-a", "e1"), slotPoint(0, 0), {
      ...slotPoint(0, 0),
      x: slotPoint(0, 0).x + 100,
    });
    expect(seen.posts).toHaveLength(0);
  });

  it("resizes its end to the end of the slot under the pointer: fails on an end at the slot's start", async () => {
    const seen = route(standup);
    const el = await mounted(seen, timeline(BY_SLOT, { slots: SLOTS }));
    await dragThrough(
      one(chip(el, "room-a", "e1"), "[data-calendar-resize=end]"),
      timelinePoint(2, 0, 0.95, { resourceRows: 0 }),
      slotPoint(1, 0),
    );
    expect(onlyChange(seen.lastPost)).toMatchObject({
      kind: "resize",
      patch: {
        start: "2026-10-26T09:00:00+01:00",
        end: "2026-10-26T12:00:00+01:00",
      },
    });
  });
});

describe("moving an event on a timeline by day", () => {
  it("moves it by whole days, keeping its time and length: fails on a drop that snaps it to midnight", async () => {
    const shift: CalendarEvent = {
      ...standup,
      start: "2026-10-26T09:30:00+01:00",
      end: "2026-10-26T10:30:00+01:00",
    };
    const seen = route(shift);
    const el = await mounted(seen, timeline({ scale: "day", duration: 2 }));
    await dragThrough(
      chip(el, "room-a", "e1"),
      timelinePoint(2, 0, 0.5, { resourceRows: 0 }),
      timelinePoint(2, 1, 0.5, { resourceRows: 0 }),
    );
    expect(onlyChange(seen.lastPost).patch).toMatchObject({
      start: "2026-10-27T09:30:00+01:00",
      end: "2026-10-27T10:30:00+01:00",
    });
  });
});

describe("creating on a timeline", () => {
  const formValue = (el: HTMLElement, field: string, nth: number) => {
    const input = all(one(el, `[data-form-field=${field}]`), "input")[nth];
    if (!(input instanceof HTMLInputElement))
      throw new Error(`The ${field} field has no input ${nth}.`);
    return input.value;
  };
  const picked = (el: HTMLElement, resource: string) =>
    one(el, `[data-form-field=resourceIds] [data-option=${resource}]`)
      .ariaPressed;

  it("opens the form on the hour clicked, snapped down to the step, for the row's resource: fails on a form without the resource or at the raw time", async () => {
    const el = await mounted(
      route(),
      timeline({ ...BY_HOUR, slotMinutes: 30 }),
    );
    await clickAt(
      one(el, "[data-calendar-timeline-body]"),
      hourPoint(9, 40, 1),
    );
    expect(formValue(el, "start", 0)).toBe("2026-10-26");
    expect(formValue(el, "start", 1)).toBe("09:30");
    expect(formValue(el, "end", 1)).toBe("10:30");
    expect(picked(el, "room-b")).toBe("true");
    expect(picked(el, "room-a")).toBe("false");
  });

  it("opens the form on the whole slot clicked: fails on a slot that gives an hour", async () => {
    const el = await mounted(
      route(),
      timeline({ scale: "slot", duration: 1 }, { slots: SLOTS }),
    );
    await clickAt(
      one(el, "[data-calendar-timeline-body]"),
      timelinePoint(2, 1, 0.3, { resourceRows: 0 }),
    );
    expect(formValue(el, "start", 1)).toBe("10:00");
    expect(formValue(el, "end", 1)).toBe("12:00");
  });

  it("opens the form of an all-day event on the day clicked of a timeline by day: fails on a day that gives a timed event", async () => {
    const el = await mounted(route(), timeline({ scale: "day", duration: 2 }));
    await clickAt(
      one(el, "[data-calendar-timeline-body]"),
      timelinePoint(2, 1, 0.5, { resourceRows: 0 }),
    );
    expect(formValue(el, "start", 0)).toBe("2026-10-27");
    expect(all(one(el, "[data-form-field=start]"), "input")).toHaveLength(1);
  });

  it("opens no form on a read-only resource's row: fails on a form opened over a locked row", async () => {
    const el = await mounted(route(), timeline(BY_HOUR));
    await clickAt(
      one(el, "[data-calendar-timeline-body]"),
      hourPoint(9, 10, 2),
    );
    expect(el.querySelector("[data-calendar-event-form]")).toBeNull();
  });

  it("picks the whole slots from the first to the last dragged over with create.trigger drag, in the row it began in: fails on a range cut inside a slot or moved to another row", async () => {
    const el = await mounted(
      route(),
      timeline(
        { scale: "slot", duration: 1 },
        { slots: SLOTS, create: { trigger: "drag" } },
      ),
    );
    await dragThrough(
      one(el, "[data-calendar-timeline-body]"),
      timelinePoint(2, 0, 0.2, { resourceRows: 1 }),
      timelinePoint(2, 1, 0.8, { resourceRows: 1 }),
    );
    expect(formValue(el, "start", 1)).toBe("08:00");
    expect(formValue(el, "end", 1)).toBe("12:00");
    expect(picked(el, "room-b")).toBe("true");
  });
});
