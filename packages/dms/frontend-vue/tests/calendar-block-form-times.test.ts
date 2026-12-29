// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import type { CalendarField } from "../layers/dms-ui/app/types/calendar.generated";
import { CATEGORIES } from "./fixtures/calendarData";
import {
  ACTION_URL,
  CalendarRoute,
  onlyChange,
} from "./fixtures/calendarRoute";
import {
  all,
  clickAt,
  fieldValue,
  mountCalendar,
  one,
  onePress,
  settle,
  stubGridGeometry,
  submitForm,
  typeInto,
  useCalendarHarness,
  weekPoint,
} from "./fixtures/calendarHarness";

useCalendarHarness();

const OPTIONS = {
  views: ["week" as const],
  editing: { details: { container: "popover" as const } },
};

const withFields = (fields: CalendarField[]) => ({
  ...OPTIONS,
  editing: { ...OPTIONS.editing, fields },
});

const inputOf = (el: HTMLElement, field: string, nth = 0): HTMLElement => {
  const input = all(one(el, `[data-form-field=${field}]`), "input")[nth];
  if (!input) throw new Error(`The ${field} field has no input ${nth}.`);
  return input;
};

describe("a form that lists no time field", () => {
  it("creates the event on the slot clicked; fails on a create that names no start", async () => {
    const seen = new CalendarRoute({ events: [], categories: CATEGORIES });
    const { el } = await mountCalendar(seen, withFields([{ id: "title" }]));
    stubGridGeometry(el);
    await clickAt(
      one(el, "[data-calendar-grid-body]"),
      weekPoint(1, 15 * 60 + 10),
    );
    await typeInto(inputOf(el, "title"), "Kickoff");
    await submitForm(el);
    expect(onlyChange(seen.lastPost).patch).toEqual({
      title: "Kickoff",
      start: "2026-10-27T15:00:00+01:00",
      end: "2026-10-27T16:00:00+01:00",
      allDay: false,
    });
  });
});

async function editEvent(el: HTMLElement): Promise<void> {
  await clickAt(one(el, "[data-calendar-occurrence=e1]"), { x: 0, y: 0 });
  await clickAt(one(el, "[data-calendar-details-edit]"), { x: 0, y: 0 });
}

describe("the start of an all-day event in a form that lists no end", () => {
  it("moves the end along, past the old one too; fails on a form that refuses the save under a field it does not show", async () => {
    const seen = new CalendarRoute({
      events: [
        {
          id: "e1",
          title: "Leave",
          start: "2026-10-26",
          end: "2026-10-27",
          allDay: true,
        },
      ],
    });
    const { el } = await mountCalendar(
      seen,
      withFields([{ id: "title" }, { id: "start" }]),
    );
    await editEvent(el);
    await typeInto(inputOf(el, "start"), "2026-10-30");
    await submitForm(el);
    expect(seen.posts).toHaveLength(1);
    expect(onlyChange(seen.lastPost)).toMatchObject({
      patch: { start: "2026-10-30", end: "2026-10-31" },
      previous: { start: "2026-10-26", end: "2026-10-27" },
    });
  });
});

describe("an event that starts the second time a fall-back day reads 02:30", () => {
  it("keeps that start when only the end is changed, in what Undo sends back too; fails on a start moved to the first 02:30", async () => {
    const seen = new CalendarRoute({
      events: [
        {
          id: "e1",
          title: "Night check",
          start: "2026-10-25T02:30:00+01:00",
          end: "2026-10-25T03:30:00+01:00",
        },
      ],
    });
    const { el } = await mountCalendar(seen, OPTIONS, {
      query: { "team.date": "2026-10-25" },
    });
    await editEvent(el);
    await typeInto(inputOf(el, "end", 1), "04:00");
    await submitForm(el);
    expect(onlyChange(seen.lastPost)).toMatchObject({
      patch: {
        start: "2026-10-25T02:30:00+01:00",
        end: "2026-10-25T04:00:00+01:00",
      },
      previous: {
        start: "2026-10-25T02:30:00+01:00",
        end: "2026-10-25T03:30:00+01:00",
      },
    });
  });

  it("reads an end typed in that hour as the second one too; fails on an end sent before the start", async () => {
    const seen = new CalendarRoute({
      events: [
        {
          id: "e1",
          title: "Night check",
          start: "2026-10-25T02:30:00+01:00",
          end: "2026-10-25T03:30:00+01:00",
        },
      ],
    });
    const { el } = await mountCalendar(seen, OPTIONS, {
      query: { "team.date": "2026-10-25" },
    });
    await editEvent(el);
    await typeInto(inputOf(el, "end", 1), "02:45");
    await submitForm(el);
    expect(onlyChange(seen.lastPost).patch).toMatchObject({
      start: "2026-10-25T02:30:00+01:00",
      end: "2026-10-25T02:45:00+01:00",
    });
  });

  it("hands that start to an action and to a delete; fails on the first 02:30, an hour early", async () => {
    const seen = new CalendarRoute({
      events: [
        {
          id: "e1",
          title: "Night check",
          start: "2026-10-25T02:30:00+01:00",
          end: "2026-10-25T03:30:00+01:00",
        },
      ],
    });
    const { el } = await mountCalendar(
      seen,
      {
        ...OPTIONS,
        eventActions: [
          {
            id: "check-in",
            label: "Check in",
            shortcut: "I",
            target: {
              type: "api",
              url: `${ACTION_URL}?at={{row.start}}`,
              method: "POST",
              successMessage: "Checked in",
            },
          },
        ],
      },
      { query: { "team.date": "2026-10-25" } },
    );
    one(el, "[data-calendar-occurrence=e1]").focus();
    onePress("I", undefined, { shiftKey: true });
    await settle();
    expect(
      seen.actionCalls.map(({ url }) =>
        decodeURIComponent(url.slice(`${ACTION_URL}?at=`.length)),
      ),
    ).toEqual(["2026-10-25T02:30:00+01:00"]);
    one(el, "[data-calendar-occurrence=e1]").focus();
    onePress("Delete");
    await settle();
    expect(onlyChange(seen.lastPost).previous).toMatchObject({
      start: "2026-10-25T02:30:00+01:00",
      end: "2026-10-25T03:30:00+01:00",
    });
  });
});

describe("an event that ends at midnight, once it is turned all-day", () => {
  const openAllDay = async () => {
    const seen = new CalendarRoute({
      events: [
        {
          id: "e1",
          title: "Release",
          start: "2026-10-26T22:00:00+01:00",
          end: "2026-10-28T00:00:00+01:00",
        },
      ],
    });
    const { el } = await mountCalendar(seen, OPTIONS);
    await editEvent(el);
    await clickAt(inputOf(el, "allDay"), { x: 0, y: 0 });
    return { el, seen };
  };

  it("shows the last day it covers, and saves that day (fails on a form that shows the 28th and saves the 27th)", async () => {
    const { el, seen } = await openAllDay();
    expect(fieldValue(el, "end")).toBe("2026-10-27");
    await submitForm(el);
    expect(onlyChange(seen.lastPost).patch).toMatchObject({
      allDay: true,
      start: "2026-10-26",
      end: "2026-10-27",
    });
  });

  it("saves the end picked next (fails on an end saved a day before the one picked)", async () => {
    const { el, seen } = await openAllDay();
    await typeInto(inputOf(el, "end"), "2026-10-30");
    await submitForm(el);
    expect(onlyChange(seen.lastPost).patch).toMatchObject({
      start: "2026-10-26",
      end: "2026-10-30",
    });
  });

  it("ends at the same midnight once it is timed again (fails on an end left a day early)", async () => {
    const { el } = await openAllDay();
    await clickAt(inputOf(el, "allDay"), { x: 0, y: 0 });
    expect([fieldValue(el, "end"), fieldValue(el, "end", 1)]).toEqual([
      "2026-10-28",
      "00:00",
    ]);
  });
});

describe("an event that ends when it starts", () => {
  const openMilestone = async (end: string) => {
    const seen = new CalendarRoute({
      events: [
        { id: "e1", title: "Go live", start: "2026-10-26T10:00:00+01:00", end },
      ],
    });
    const { el } = await mountCalendar(seen, OPTIONS);
    await editEvent(el);
    return { el, seen };
  };

  it("is renamed, its times left alone (fails on a form that refuses the end nobody changed)", async () => {
    const { el, seen } = await openMilestone("2026-10-26T10:00:00+01:00");
    await typeInto(inputOf(el, "title"), "Launch");
    await submitForm(el);
    expect(onlyChange(seen.lastPost).patch).toEqual({ title: "Launch" });
  });

  it("is refused when the user is the one who sets that end (fails on a form that stops checking the order)", async () => {
    const { el, seen } = await openMilestone("2026-10-26T11:00:00+01:00");
    await typeInto(inputOf(el, "end", 1), "10:00");
    await submitForm(el);
    expect(one(el, "[data-field-error=end]").textContent).toBe(
      "dms.calendar.form.end_before_start",
    );
    expect(seen.posts).toHaveLength(0);
  });
});
