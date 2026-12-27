// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import type {
  CalendarCategory,
  CalendarEvent,
} from "../layers/dms-ui/app/types/calendar.generated";
import { CalendarRoute } from "./fixtures/calendarRoute";
import {
  all,
  mountCalendar,
  one,
  useCalendarHarness,
  type MountedCalendar,
} from "./fixtures/calendarHarness";

useCalendarHarness();

const CATEGORIES: CalendarCategory[] = [
  { id: "sales", label: "Sales" },
  { id: "sales, eu", label: "Sales in Europe" },
];
const PLACES = ["Paris", "Paris, FR", "Ghent, BE", "Room 100%2C"];

const EVENTS: CalendarEvent[] = PLACES.map((location, index) => ({
  id: `e${index}`,
  title: `At ${location}`,
  start: `2026-10-26T1${index}:00:00+01:00`,
  end: `2026-10-26T1${index}:30:00+01:00`,
  location,
  categoryId: index === 1 ? "sales, eu" : "sales",
}));

const openAt = (query: Record<string, string>): Promise<MountedCalendar> =>
  mountCalendar(
    new CalendarRoute({ events: EVENTS }),
    {
      views: ["week"],
      categories: CATEGORIES,
      quickFilters: [
        {
          label: "Place",
          field: "location",
          options: PLACES.map((value) => ({ value, label: value })),
        },
      ],
    },
    { query },
  );

const shownIds = (el: HTMLElement) =>
  all(el, "[data-calendar-occurrence]").map(
    (chip) => chip.dataset.calendarOccurrence,
  );

const savedLink = () =>
  Object.fromEntries(new URL(window.location.href).searchParams);

describe("a link saved with a filter in use", () => {
  it.each(PLACES)(
    "opens again on the events at %s alone; fails on a value split at its comma, or unescaped when it was not escaped",
    async (place) => {
      const { el, settle, unmount } = await openAt({});
      const select = one(el, "select");
      Object.assign(select, { value: place });
      select.dispatchEvent(new Event("change", { bubbles: true }));
      await settle();
      const link = savedLink();
      unmount();

      const opened = await openAt(link);
      expect(shownIds(opened.el)).toEqual([`e${PLACES.indexOf(place)}`]);
    },
  );

  it("opens again with the hidden category whose id holds a comma hidden, and that one alone; fails on an id split into another category", async () => {
    const { el, settle, unmount } = await openAt({});
    one(el, "[data-calendar-category='sales, eu']").click();
    await settle();
    const link = savedLink();
    unmount();

    expect(shownIds((await openAt(link)).el)).toEqual(["e0", "e2", "e3"]);
  });
});

describe("a link saved before a comma in a value was escaped", () => {
  it.each([
    ["Paris", ["e0"]],
    ["Paris,Room 100%2C", ["e0", "e3"]],
    ["Paris, FR", ["e1"]],
    ["Ghent, BE,Paris", ["e0", "e2"]],
  ])(
    "opens with the filter %s it was saved with; fails on a reader that takes only the escaped form",
    async (location, ids) => {
      const { el } = await openAt({ "team.quickFilter_location": location });
      expect(shownIds(el)).toEqual(ids);
    },
  );

  it("opens with the categories it hid; fails on a list read as one id", async () => {
    const { el } = await openAt({ "team.hidden": "sales,sales, eu" });
    expect(shownIds(el)).toEqual([]);
  });
});
