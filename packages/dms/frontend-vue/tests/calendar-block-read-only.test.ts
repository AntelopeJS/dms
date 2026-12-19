// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { CATEGORIES, WEEK_EVENTS } from "./fixtures/calendarData";
import { CalendarRoute } from "./fixtures/calendarRoute";
import {
  mountCalendar,
  one,
  useCalendarHarness,
} from "./fixtures/calendarHarness";

useCalendarHarness();

const route = () =>
  new CalendarRoute({ events: WEEK_EVENTS, categories: CATEGORIES });

describe("a calendar served without a save route", () => {
  it("shows the Read-only pill and no New button; fails on a toolbar that offers New to a caller who cannot save, or says nothing of it", async () => {
    const { el } = await mountCalendar(route(), {
      views: ["week"],
      source: { saveUrl: undefined },
    });
    expect(one(el, "[data-calendar-read-only]").textContent.trim()).toBe(
      "dms.calendar.toolbar.read_only",
    );
    expect(el.querySelector("[data-calendar-create]")).toBeNull();
  });

  it("shows the New button and no pill once the route is served; fails on a pill drawn on an editable calendar", async () => {
    const { el } = await mountCalendar(route(), { views: ["week"] });
    expect(el.querySelector("[data-calendar-create]")).not.toBeNull();
    expect(el.querySelector("[data-calendar-read-only]")).toBeNull();
  });

  it("keeps the pill out of a calendar with no toolbar; fails on a pill drawn outside the toolbar", async () => {
    const { el } = await mountCalendar(route(), {
      views: ["week"],
      toolbar: false,
      source: { saveUrl: undefined },
    });
    expect(el.querySelector("[data-calendar-read-only]")).toBeNull();
  });
});
