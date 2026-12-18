// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { CalendarRoute } from "./fixtures/calendarRoute";
import {
  buttonLabelled,
  mountCalendar,
  useCalendarHarness,
} from "./fixtures/calendarHarness";

useCalendarHarness();

const route = () => new CalendarRoute({ events: [] });
const rangeOf = (seen: CalendarRoute) => {
  const { from, to } = seen.lastRead.query;
  return `${from} ${to}`;
};

describe("the range of the resources and timeline views", () => {
  it("reads one day for a resources view: fails on a resources view that spans a week", async () => {
    const seen = route();
    await mountCalendar(seen, { views: ["resources"] });
    expect(rangeOf(seen)).toBe("2026-10-26 2026-10-26");
  });

  it("reads seven days for a timeline, from the week start: fails on a timeline that spans one day", async () => {
    const seen = route();
    await mountCalendar(seen, { views: ["timeline"] });
    expect(rangeOf(seen)).toBe("2026-10-26 2026-11-01");
  });

  it("reads 21 days for a timeline of 21 days on its first load: fails on a timeline whose duration collapses to its default", async () => {
    const seen = route();
    await mountCalendar(seen, {
      views: [{ type: "timeline", duration: 21 }],
    });
    expect(rangeOf(seen)).toBe("2026-10-26 2026-11-15");
  });

  it("reads the days a resources view is given: fails on a resources view that ignores its duration", async () => {
    const seen = route();
    await mountCalendar(seen, { views: [{ type: "resources", duration: 3 }] });
    expect(rangeOf(seen)).toBe("2026-10-26 2026-10-28");
  });

  it("moves by its duration on next and previous: fails on a step of a week or of one day", async () => {
    const seen = route();
    const { el, settle } = await mountCalendar(seen, {
      views: [{ type: "timeline", duration: 21 }],
    });
    buttonLabelled(el, "dms.calendar.toolbar.next").click();
    await settle();
    expect(rangeOf(seen)).toBe("2026-11-16 2026-12-06");
    buttonLabelled(el, "dms.calendar.toolbar.previous").click();
    await settle();
    buttonLabelled(el, "dms.calendar.toolbar.previous").click();
    await settle();
    expect(rangeOf(seen)).toBe("2026-10-05 2026-10-25");
  });

  it("steps a one-day resources view by a day: fails on a step of its anchor week", async () => {
    const seen = route();
    const { el, settle } = await mountCalendar(seen, { views: ["resources"] });
    buttonLabelled(el, "dms.calendar.toolbar.next").click();
    await settle();
    expect(rangeOf(seen)).toBe("2026-10-27 2026-10-27");
  });
});
