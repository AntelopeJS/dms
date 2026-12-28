// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { CATEGORIES, SPRINT } from "./fixtures/calendarData";
import { CalendarRoute, onlyChange } from "./fixtures/calendarRoute";
import {
  all,
  mountCalendar,
  one,
  onePress,
  settle,
  useCalendarHarness,
} from "./fixtures/calendarHarness";

useCalendarHarness();

const route = () =>
  new CalendarRoute({ events: [SPRINT], categories: CATEGORIES });
const heightOf = (el: HTMLElement) => {
  const root = one(el, "[data-dms-calendar]");
  return { drawn: root.getAttribute("data-height"), style: root.style.height };
};

describe("the height of the block", () => {
  it("takes the height its parent gives when the block fills; fails on a block that keeps the 44rem it has elsewhere", async () => {
    const { el } = await mountCalendar(route(), {}, { fillsHeight: true });
    expect(heightOf(el)).toEqual({ drawn: "fill", style: "" });
  });

  it("fills a drawer or a modal body; fails on a block that does not read its container", async () => {
    const { el } = await mountCalendar(route(), {}, { container: true });
    expect(heightOf(el)).toEqual({ drawn: "fill", style: "" });
  });

  it("takes height: fill from the page that fills and 44rem where nothing gives it height; fails on a fill that collapses", async () => {
    const filling = await mountCalendar(
      route(),
      { height: "fill" },
      { fillsHeight: true },
    );
    expect(heightOf(filling.el).drawn).toBe("fill");
    const alone = await mountCalendar(route(), { height: "fill" });
    expect(heightOf(alone.el)).toEqual({ drawn: "44rem", style: "44rem" });
  });

  it("takes its CSS length otherwise, the default being 44rem, a length winning over the page's fill", async () => {
    const plain = await mountCalendar(route(), {});
    expect(heightOf(plain.el)).toEqual({ drawn: "44rem", style: "44rem" });
    const sized = await mountCalendar(
      route(),
      { height: "30rem" },
      { fillsHeight: true },
    );
    expect(heightOf(sized.el)).toEqual({ drawn: "30rem", style: "30rem" });
  });
});

describe("the keys of the calendar that has the focus", () => {
  it("moves the range with the arrows, goes back to today with T and switches the view with a letter; fails on keys that are not bound", async () => {
    const seen = route();
    await mountCalendar(seen, { views: ["week", "month"] });
    onePress("ArrowRight");
    await settle();
    expect(seen.lastRead.query).toMatchObject({
      from: "2026-11-02",
      view: "week",
    });
    onePress("ArrowLeft");
    onePress("ArrowLeft");
    await settle();
    expect(seen.lastRead.query).toMatchObject({ from: "2026-10-19" });
    onePress("t");
    await settle();
    expect(seen.lastRead.query).toMatchObject({ from: "2026-10-26" });
    onePress("m");
    await settle();
    expect(seen.lastRead.query).toMatchObject({ view: "month" });
  });

  it("leaves the keys to a text field outside the calendar; fails on keys read page-wide", async () => {
    const seen = route();
    await mountCalendar(seen, { views: ["week"] });
    const field = document.createElement("input");
    document.body.append(field);
    field.focus();
    onePress("ArrowRight", field);
    await settle();
    expect(seen.reads).toHaveLength(1);
    field.remove();
  });

  it("asks before Delete removes the event that has the focus, and posts a delete once the user agrees; fails on a delete without the question", async () => {
    const seen = route();
    const { el, overlay } = await mountCalendar(seen, { views: ["week"] });
    overlay.confirmAnswer = false;
    one(el, "[data-calendar-occurrence=e1]").focus();
    onePress("Delete");
    await settle();
    expect(overlay.confirms).toHaveLength(1);
    expect(seen.posts).toHaveLength(0);
    overlay.confirmAnswer = true;
    one(el, "[data-calendar-occurrence=e1]").focus();
    onePress("Delete");
    await settle();
    expect(onlyChange(seen.lastPost)).toMatchObject({
      kind: "delete",
      id: "e1",
      revision: "r1",
    });
  });
});

describe("what a screen reader hears of the period", () => {
  const heard = (el: HTMLElement) =>
    all(el, "[aria-live=polite]")
      .map((region) => region.textContent.trim())
      .filter(Boolean);
  const WEEKS = ["2 – 8 Nov 2026", "26 Oct – 1 Nov 2026", "October 2026"];
  const DAYS = [
    "Tuesday, 27 October 2026",
    "Monday, 26 October 2026",
    "October 2026",
  ];

  it.each([
    ["with its toolbar", {}, {}, WEEKS],
    ["with a date picker", { toolbar: { datePicker: true } }, {}, WEEKS],
    ["without a toolbar", { toolbar: false as const }, {}, WEEKS],
    ["in a narrow container", {}, { width: 500 }, DAYS],
  ])(
    "is nothing as the calendar opens %s, then the period of each move, once; fails on a region that stays empty, or two that say the same",
    async (_case, options, place, periods) => {
      const { el } = await mountCalendar(
        route(),
        { views: ["week", "month"], ...options },
        place,
      );
      expect(heard(el)).toEqual([]);
      const said: string[][] = [];
      for (const key of ["ArrowRight", "t", "m"]) {
        onePress(key);
        await settle();
        said.push(heard(el));
      }
      expect(said).toEqual(periods.map((period) => [period]));
    },
  );
});
