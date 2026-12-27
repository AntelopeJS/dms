// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { CATEGORIES, SPRINT } from "./fixtures/calendarData";
import { printSheetOnScreen } from "./fixtures/calendarPrintSheet";
import { CalendarRoute } from "./fixtures/calendarRoute";
import {
  all,
  clickAt,
  mountCalendar,
  one,
  useCalendarHarness,
} from "./fixtures/calendarHarness";

useCalendarHarness();

const route = () =>
  new CalendarRoute({ events: [SPRINT], categories: CATEGORIES });

const OPTIONS = { views: ["week" as const] };

const pageRules = () =>
  [...document.head.querySelectorAll("style")].filter((style) =>
    style.textContent.includes("@page"),
  );

describe("a calendar whose toolbar has no print part", () => {
  afterEach(() => vi.restoreAllMocks());

  it("draws no Print button, marks no root and adds no @page rule, so printing the page keeps its own sheet; fails on a calendar that always takes over the printed sheet", async () => {
    const { el } = await mountCalendar(route(), {
      ...OPTIONS,
      toolbar: { refresh: true },
    });
    expect(el.querySelector("[data-calendar-print]")).toBeNull();
    expect(el.querySelector("[data-calendar-printable]")).toBeNull();
    expect(pageRules()).toHaveLength(0);
  });

  it("does the same with print switched off; fails on a print part that defaults to on", async () => {
    const { el } = await mountCalendar(route(), {
      ...OPTIONS,
      toolbar: { print: false },
    });
    expect(el.querySelector("[data-calendar-print]")).toBeNull();
    expect(pageRules()).toHaveLength(0);
  });
});

describe("a calendar whose toolbar has the print part", () => {
  afterEach(() => vi.restoreAllMocks());

  it("draws the Print button, which prints the page; fails on a button that does nothing", async () => {
    const print = vi.spyOn(window, "print").mockImplementation(() => {});
    const { el } = await mountCalendar(route(), {
      ...OPTIONS,
      toolbar: { print: true },
    });
    const button = one(el, "[data-calendar-print]");
    expect(button.getAttribute("aria-label")).toBe(
      "dms.calendar.toolbar.print",
    );
    await clickAt(button, { x: 0, y: 0 });
    expect(print).toHaveBeenCalledTimes(1);
  });

  it("marks its root so the print stylesheet reaches this calendar only; fails on a root left unmarked", async () => {
    const { el } = await mountCalendar(route(), {
      ...OPTIONS,
      toolbar: { print: true },
    });
    expect(
      all(el, "[data-dms-calendar][data-calendar-printable]"),
    ).toHaveLength(1);
  });

  it("adds one A4 landscape @page rule while it is mounted and takes it away when it is gone; fails on a rule left behind for the next page", async () => {
    const { unmount } = await mountCalendar(route(), {
      ...OPTIONS,
      toolbar: { print: true },
    });
    const [rule, ...others] = pageRules();
    expect(others).toHaveLength(0);
    expect(rule?.textContent).toContain("A4 landscape");
    unmount();
    expect(pageRules()).toHaveLength(0);
  });
});

describe("the printed sheet", () => {
  let sheet: HTMLStyleElement | undefined;

  afterEach(() => {
    sheet?.remove();
    sheet = undefined;
  });

  async function printed(view: "month" | "week" | "year") {
    const { el } = await mountCalendar(route(), {
      views: [view, "day"],
      toolbar: { print: true, refresh: true },
      sidebar: false,
    });
    sheet = document.createElement("style");
    sheet.textContent = await printSheetOnScreen();
    document.head.append(sheet);
    return el;
  }

  const shownCount = (el: HTMLElement, selector: string) =>
    all(el, selector).filter(
      (node) => window.getComputedStyle(node).display !== "none",
    ).length;

  it.each([
    ["month", "[data-calendar-day] button", 42],
    ["week", "[data-calendar-day-header] button", 7],
    ["year", "[data-calendar-year] button[data-calendar-day]", 365],
  ] as const)(
    "keeps the days of the %s and drops the toolbar's controls (fails when every button is hidden)",
    async (view, days, count) => {
      const el = await printed(view);
      expect(shownCount(el, days)).toBe(count);
      expect(shownCount(el, "[data-calendar-print]")).toBe(0);
    },
  );
});
