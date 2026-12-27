// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { CATEGORIES, CRITIQUE } from "./fixtures/calendarData";
import { CalendarRoute, onlyChange } from "./fixtures/calendarRoute";
import type { CalendarEvent } from "../layers/dms-ui/app/types/calendar.generated";
import {
  all,
  buttonLabelled,
  clickAt,
  dragThrough,
  mountCalendar,
  one,
  onePress,
  pointerAt,
  pressToast,
  settle,
  submitForm,
  toastOffering,
  typeInto,
  useCalendarHarness,
} from "./fixtures/calendarHarness";

useCalendarHarness();

afterEach(() => {
  Reflect.deleteProperty(document, "elementFromPoint");
});

const PAID: CalendarEvent = {
  id: "l1",
  title: "Paid leave",
  start: "2026-10-28",
  end: "2026-10-30",
  allDay: true,
  categoryId: "eng",
  revision: "r1",
};
const TRAINING: CalendarEvent = {
  id: "l2",
  title: "Training",
  start: "2026-12-24",
  end: "2026-12-24",
  allDay: true,
  categoryId: "design",
};

const route = (...events: CalendarEvent[]) =>
  new CalendarRoute({ events, categories: CATEGORIES });

const YEAR = {
  views: ["year" as const],
  editing: { details: { container: "popover" as const } },
};

const cell = (el: HTMLElement, day: string): HTMLElement =>
  one(el, `button[data-calendar-day="${day}"]`);

const coloured = (el: HTMLElement): string[] =>
  all(el, "button[data-calendar-day]")
    .filter((button) => button.className.includes("bg-(--calendar-bar)"))
    .map((button) => button.dataset.calendarDay ?? "");

const valueOf = (input: HTMLElement): string => {
  if (!(input instanceof HTMLInputElement))
    throw new Error("The field draws no input.");
  return input.value;
};

const periodOf = (el: HTMLElement) =>
  one(
    el,
    "[data-calendar-period-picker], [data-calendar-period]",
  ).textContent.trim();

describe("the year planner", () => {
  it("draws twelve month rows of thirty-one cells with a button on each day the month has and none on 30 February; fails on a planner of another shape or a button for a day that does not exist", async () => {
    const { el } = await mountCalendar(route(), YEAR);
    const rows = all(el, "[data-calendar-month]");
    expect(rows).toHaveLength(12);
    for (const row of rows) expect(all(row, "td")).toHaveLength(31);
    const buttonsIn = (month: string) =>
      all(one(el, `[data-calendar-month="${month}"]`), "button").length;
    expect(buttonsIn("2026-01")).toBe(31);
    expect(buttonsIn("2026-02")).toBe(28);
    expect(buttonsIn("2026-04")).toBe(30);
    expect(el.querySelector('[data-calendar-day="2026-02-30"]')).toBeNull();
    expect(el.querySelector('[data-calendar-day="2026-02-28"]')).not.toBeNull();
    expect(all(el, "button[data-calendar-day]")).toHaveLength(365);
  });

  it("reads the year in the toolbar and asks for the whole of the year before and the year after with the arrows; fails on a period that reads as a month or a week, or on arrows that move by another span", async () => {
    const { el, route: seen, settle } = await mountCalendar(route(), YEAR);
    expect(periodOf(el)).toBe("2026");
    expect(seen.lastRead.query).toMatchObject({
      from: "2026-01-01",
      to: "2026-12-31",
      view: "year",
    });
    buttonLabelled(el, "dms.calendar.toolbar.next").click();
    await settle();
    expect(periodOf(el)).toBe("2027");
    expect(seen.lastRead.query).toMatchObject({
      from: "2027-01-01",
      to: "2027-12-31",
    });
    const previous = buttonLabelled(el, "dms.calendar.toolbar.previous");
    previous.click();
    await settle();
    previous.click();
    await settle();
    expect(periodOf(el)).toBe("2025");
    expect(seen.lastRead.query).toMatchObject({
      from: "2025-01-01",
      to: "2025-12-31",
    });
  });

  it("keeps every day, whatever time.hiddenDays says; fails on a planner that drops the days a block hides", async () => {
    const { el } = await mountCalendar(route(), {
      ...YEAR,
      time: { hiddenDays: [0, 6] },
    });
    expect(all(el, "button[data-calendar-day]")).toHaveLength(365);
  });

  it("colours exactly the days a leave covers, and names the event on each; fails on a planner that colours the days around it or leaves a day uncovered", async () => {
    const { el } = await mountCalendar(route(PAID, TRAINING), YEAR);
    expect(coloured(el)).toEqual([
      "2026-10-28",
      "2026-10-29",
      "2026-10-30",
      "2026-12-24",
    ]);
    expect(cell(el, "2026-10-29").getAttribute("aria-label")).toContain(
      "Paid leave",
    );
    expect(cell(el, "2026-10-27").getAttribute("aria-label")).not.toContain(
      "Paid leave",
    );
  });

  it("keeps a timed event on the day it falls on, behind an all-day event; fails on a planner that drops what is not all day", async () => {
    const overlap: CalendarEvent = {
      ...PAID,
      id: "l3",
      start: "2026-10-27",
      end: "2026-10-27",
    };
    const { el } = await mountCalendar(route(CRITIQUE, overlap), YEAR);
    const label = cell(el, "2026-10-27").getAttribute("aria-label") ?? "";
    expect(label).toContain("Design critique");
    expect(label.indexOf("Paid leave")).toBeLessThan(
      label.indexOf("Design critique"),
    );
    expect(coloured(el)).toContain("2026-10-27");
  });

  it("marks a day that holds several events and tells the title of each; fails on a marker that is missing or a name that tells the first event alone", async () => {
    const other: CalendarEvent = {
      ...TRAINING,
      id: "l4",
      start: "2026-10-29",
      end: "2026-10-29",
    };
    const { el } = await mountCalendar(route(PAID, other), YEAR);
    const label = cell(el, "2026-10-29").getAttribute("aria-label") ?? "";
    expect(label).toContain("Paid leave");
    expect(label).toContain("Training");
    expect(
      cell(el, "2026-10-29").querySelector("span[aria-hidden]"),
    ).not.toBeNull();
    expect(
      cell(el, "2026-10-28").querySelector("span[aria-hidden]"),
    ).toBeNull();
  });
});

describe("a click on a day", () => {
  it("opens the event of a day that holds one; fails on a click that does nothing there", async () => {
    const { el } = await mountCalendar(route(PAID), YEAR);
    await clickAt(cell(el, "2026-10-29"), { x: 0, y: 0 });
    expect(all(el, "[data-calendar-details-edit]")).toHaveLength(1);
  });

  it("creates nothing on an empty day when events are created by dragging, and opens the form when they are created by a click; fails on a click that creates under `drag` or does not under `click`", async () => {
    const dragged = await mountCalendar(route(PAID), {
      ...YEAR,
      editing: { ...YEAR.editing, create: { trigger: "drag" } },
    });
    await clickAt(cell(dragged.el, "2026-11-10"), { x: 0, y: 0 });
    expect(all(dragged.el, "[data-calendar-event-form]")).toHaveLength(0);
    const clicked = await mountCalendar(route(PAID), {
      ...YEAR,
      editing: { ...YEAR.editing, create: { trigger: "click" } },
    });
    await clickAt(cell(clicked.el, "2026-11-10"), { x: 0, y: 0 });
    expect(all(clicked.el, "[data-calendar-event-form]")).toHaveLength(1);
  });

  it("goes to the first view the calendar offers among day, list, week and month for a day that holds several events, and opens the first when it offers none; fails on a click that opens one of the events or that always picks the same view", async () => {
    const other: CalendarEvent = {
      ...TRAINING,
      id: "l4",
      start: "2026-10-29",
      end: "2026-10-29",
    };
    const withList = await mountCalendar(route(PAID, other), {
      ...YEAR,
      views: ["year", "week", "list"],
    });
    await clickAt(cell(withList.el, "2026-10-29"), { x: 0, y: 0 });
    expect(
      withList.el.querySelector("[data-calendar-view=list]"),
    ).not.toBeNull();
    expect(withList.route.lastRead.query).toMatchObject({ view: "list" });
    const alone = await mountCalendar(route(PAID, other), YEAR);
    await clickAt(cell(alone.el, "2026-10-29"), { x: 0, y: 0 });
    expect(all(alone.el, "[data-calendar-details-edit]")).toHaveLength(1);
  });

  it("drafts today, all day, from the toolbar's New; fails on a New that drafts the next hour in a view that draws no times", async () => {
    const seen = route();
    const { el } = await mountCalendar(seen, YEAR);
    one(el, "[data-calendar-create]").click();
    await settle();
    await typeInto(one(el, "[data-form-field=title] input"), "Offsite");
    await submitForm(el);
    expect(onlyChange(seen.lastPost)).toMatchObject({
      kind: "create",
      patch: { allDay: true, start: "2026-10-26", end: "2026-10-26" },
    });
  });
});

/** Answers where the pointer is over the planner: a point of the x axis per day. */
function pointDays(
  el: HTMLElement,
  days: string[],
): (day: string) => { x: number; y: number } {
  const byX = new Map(days.map((day, index) => [10 + index, cell(el, day)]));
  Object.defineProperty(document, "elementFromPoint", {
    configurable: true,
    value: (x: number) => byX.get(x) ?? null,
  });
  return (day) => ({ x: 10 + days.indexOf(day), y: 5 });
}

/** The drag engine draws its preview a frame after the pointer moves. */
const PREVIEW_FRAME_MS = 50;

const DRAG_DAYS = ["2026-10-29", "2026-11-03", "2026-11-04", "2026-11-10"];

describe("a drag over the planner", () => {
  it("moves a leave by whole days and posts one move; fails on a move that keeps the start, posts a resize or posts no allDay flag", async () => {
    const seen = route(PAID);
    const { el } = await mountCalendar(seen, YEAR);
    const at = pointDays(el, DRAG_DAYS);
    await dragThrough(
      cell(el, "2026-10-29"),
      at("2026-10-29"),
      at("2026-11-03"),
    );
    expect(onlyChange(seen.lastPost)).toEqual({
      kind: "move",
      id: "l1",
      patch: { start: "2026-11-02", end: "2026-11-04", allDay: true },
      previous: { start: "2026-10-28", end: "2026-10-30", allDay: true },
      revision: "r1",
    });
    expect(seen.lastPost).toMatchObject({
      from: "2026-01-01",
      to: "2026-12-31",
      view: "year",
    });
  });

  it("undoes the move of a leave whose route names no allDay as an all-day move, after an Overwrite too; fails on an Undo that makes it a timed event", async () => {
    const { allDay: _allDay, ...leave } = PAID;
    const seen = route(leave);
    seen.willAnswer({ conflicts: [{ index: 0, current: leave }] });
    const { el } = await mountCalendar(seen, YEAR);
    const at = pointDays(el, DRAG_DAYS);
    await dragThrough(
      cell(el, "2026-10-29"),
      at("2026-10-29"),
      at("2026-11-03"),
    );
    const before = { start: "2026-10-28", end: "2026-10-30", allDay: true };
    expect.soft(onlyChange(seen.lastPost).previous).toEqual(before);
    await pressToast(
      toastOffering("dms.block_save.overwrite"),
      "dms.block_save.overwrite",
    );
    expect.soft(onlyChange(seen.lastPost).previous).toEqual(before);
    await pressToast(
      toastOffering("dms.block_save.undo"),
      "dms.block_save.undo",
    );
    expect(seen.posts).toHaveLength(3);
    expect(onlyChange(seen.lastPost).patch).toEqual(before);
  });

  it("highlights the days the preview covers while the pointer is down; fails on a planner that draws nothing until the drop", async () => {
    const { el } = await mountCalendar(route(PAID), YEAR);
    const at = pointDays(el, DRAG_DAYS);
    cell(el, "2026-10-29").dispatchEvent(
      pointerAt("pointerdown", at("2026-10-29")),
    );
    window.dispatchEvent(pointerAt("pointermove", { x: 10, y: 14 }));
    window.dispatchEvent(pointerAt("pointermove", at("2026-11-03")));
    await new Promise((resolve) => setTimeout(resolve, PREVIEW_FRAME_MS));
    await settle();
    const lit = all(el, "button[data-calendar-day]")
      .filter((button) => button.className.includes("inset-ring-primary"))
      .map((button) => button.dataset.calendarDay);
    expect(lit).toEqual(["2026-11-02", "2026-11-03", "2026-11-04"]);
    window.dispatchEvent(pointerAt("pointerup", at("2026-11-03"), 0));
    await settle();
  });

  it("drafts a leave over the days dragged across on empty days when events are created by dragging; fails on a drag that opens no form or opens one on a single day", async () => {
    const { el } = await mountCalendar(route(PAID), {
      ...YEAR,
      editing: { ...YEAR.editing, create: { trigger: "drag" } },
    });
    const at = pointDays(el, DRAG_DAYS);
    await dragThrough(
      cell(el, "2026-11-03"),
      at("2026-11-03"),
      at("2026-11-10"),
    );
    expect(all(el, "[data-calendar-event-form]")).toHaveLength(1);
    expect(valueOf(one(el, "[data-form-field=start] input"))).toBe(
      "2026-11-03",
    );
    expect(valueOf(one(el, "[data-form-field=end] input"))).toBe("2026-11-10");
  });

  it("draws the days of a kept move as not saved yet in a staged calendar, and posts nothing; fails on a planner that draws a kept edit as saved", async () => {
    const seen = route(PAID);
    const { el } = await mountCalendar(seen, {
      ...YEAR,
      saving: { mode: "staged" },
    });
    const at = pointDays(el, DRAG_DAYS);
    await dragThrough(
      cell(el, "2026-10-29"),
      at("2026-10-29"),
      at("2026-11-03"),
    );
    expect(seen.posts).toHaveLength(0);
    expect(coloured(el)).toEqual(["2026-11-02", "2026-11-03", "2026-11-04"]);
    expect(cell(el, "2026-11-03").dataset.state).toBe("staged");
    expect(cell(el, "2026-11-03").getAttribute("aria-label")).toContain(
      "Paid leave",
    );
  });
});

describe("the keyboard on the planner", () => {
  it("keeps one day in the tab order, today at first; fails on a planner with a tab stop on every day", async () => {
    const { el } = await mountCalendar(route(), YEAR);
    const stops = all(el, "button[data-calendar-day]").filter(
      (button) => button.tabIndex === 0,
    );
    expect(stops.map((button) => button.dataset.calendarDay)).toEqual([
      "2026-10-26",
    ]);
  });

  it("moves the focus by a day with the left and right arrows and by a month with the up and down arrows, and no further than the year; fails on arrows that move the period", async () => {
    const { el, route: seen } = await mountCalendar(route(), YEAR);
    const reads = seen.reads.length;
    const press = (key: string) => {
      const active = document.activeElement;
      onePress(key, active instanceof HTMLElement ? active : document.body);
      return document.activeElement instanceof HTMLElement
        ? document.activeElement.dataset.calendarDay
        : undefined;
    };
    cell(el, "2026-10-26").focus();
    expect(press("ArrowRight")).toBe("2026-10-27");
    expect(press("ArrowDown")).toBe("2026-11-27");
    expect(press("ArrowLeft")).toBe("2026-11-26");
    expect(press("ArrowUp")).toBe("2026-10-26");
    cell(el, "2026-03-31").focus();
    expect(press("ArrowUp")).toBe("2026-02-28");
    cell(el, "2026-01-01").focus();
    expect(press("ArrowLeft")).toBe("2026-01-01");
    expect(press("ArrowUp")).toBe("2026-01-01");
    expect(seen.reads).toHaveLength(reads);
    await settle();
    expect(
      all(el, "button[data-calendar-day]")
        .filter((button) => button.tabIndex === 0)
        .map((button) => button.dataset.calendarDay),
    ).toEqual(["2026-01-01"]);
  });
});
