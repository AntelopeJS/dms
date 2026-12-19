// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { CATEGORIES, WEEK_EVENTS } from "./fixtures/calendarData";
import { CalendarRoute } from "./fixtures/calendarRoute";
import {
  all,
  mountCalendar,
  one,
  useCalendarHarness,
} from "./fixtures/calendarHarness";

useCalendarHarness();

const route = (categories = CATEGORIES) =>
  new CalendarRoute({ events: WEEK_EVENTS, categories });
const legendsOf = (el: HTMLElement) => all(el, "[data-calendar-legend]");

describe("the legend of the categories", () => {
  it("is the Categories section of the sidebar when the sidebar lists categories, and nowhere else; fails on a legend drawn twice or above the views while the sidebar has it", async () => {
    const { el } = await mountCalendar(route(), { views: ["week"] });
    const legends = legendsOf(el);
    expect(legends).toHaveLength(1);
    expect(legends[0]?.closest("[data-calendar-sidebar]")).not.toBeNull();
  });

  it("is one line above the views when the sidebar does not list categories; fails on a legend lost with the section", async () => {
    const { el } = await mountCalendar(route(), {
      views: ["week"],
      sidebar: { sections: ["miniCalendar"] },
    });
    const legends = legendsOf(el);
    expect(legends).toHaveLength(1);
    const [legend] = legends;
    expect(legend?.closest("[data-calendar-sidebar]")).toBeNull();
    const views = one(el, "[data-calendar-grid-body]");
    expect(
      legend?.compareDocumentPosition(views) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("is one line above the views when the calendar has no sidebar; fails on a legend that needs the sidebar to show", async () => {
    const { el } = await mountCalendar(route(), {
      views: ["week"],
      sidebar: false,
    });
    expect(el.querySelector("[data-calendar-sidebar]")).toBeNull();
    expect(legendsOf(el)).toHaveLength(1);
  });

  it("is left out when the calendar has no category; fails on an empty Categories heading", async () => {
    const { el } = await mountCalendar(route([]), { views: ["week"] });
    expect(legendsOf(el)).toHaveLength(0);
  });

  it("toggles and counts in either place, under the heading Categories; fails on a legend above the views that only lists", async () => {
    const { el, settle } = await mountCalendar(route(), {
      views: ["week"],
      sidebar: false,
    });
    const design = one(el, "[data-calendar-category=design]");
    expect(design.textContent).toContain("2");
    expect(design.getAttribute("aria-checked")).toBe("true");
    design.click();
    await settle();
    expect(
      one(el, "[data-calendar-category=design]").getAttribute("aria-checked"),
    ).toBe("false");
    expect(one(el, "[data-calendar-legend]").getAttribute("aria-label")).toBe(
      "dms.calendar.sidebar.categories",
    );
  });
});
