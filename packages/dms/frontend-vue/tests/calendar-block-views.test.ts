// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import {
  BACKEND,
  CATEGORIES,
  RETRO,
  REVIEW,
  SPRINT,
  STANDUP,
  WEEK_EVENTS,
} from "./fixtures/calendarData";
import type { CalendarEvent } from "../layers/dms-ui/app/types/calendar.generated";
import { CalendarRoute } from "./fixtures/calendarRoute";
import {
  all,
  buttonLabelled,
  chipsOf,
  mountCalendar,
  one,
  onePress,
  settle,
  useCalendarHarness,
} from "./fixtures/calendarHarness";
import { defined } from "./helpers/defined";
import { stubObjectUrls } from "./helpers/object-urls";

useCalendarHarness();

const route = (events = WEEK_EVENTS) =>
  new CalendarRoute({ events, categories: CATEGORIES });
const titlesIn = (el: HTMLElement) =>
  all(el, "[data-calendar-occurrence]").map((chip) => chip.textContent);

describe("each view draws the events of its range in the calendar's zone", () => {
  it("draws the day view: one day, the 09:00 Brussels event at 17:00 in Tokyo; fails on a view that draws instants in UTC or in the reader's zone", async () => {
    const { el } = await mountCalendar(route(), {
      views: ["day"],
      time: { zone: "Asia/Tokyo" },
    });
    expect(titlesIn(el)).toEqual(["Sprint planning17:00 – 18:00"]);
  });

  it("draws the week view: the week's four events and none of another week; fails on a range that spills over", async () => {
    const { el } = await mountCalendar(route(), {
      views: ["week"],
      time: { zone: "Asia/Tokyo" },
    });
    expect(titlesIn(el)).toEqual([
      "Offsite",
      "Sprint planning17:00 – 18:00",
      "Design critique22:00 – 23:00",
      "Backend sync19:00",
    ]);
  });

  it("draws the days view: three days from the anchor, with the all-day event left out of 26-28 October", async () => {
    const { el } = await mountCalendar(route(), { views: ["days"] });
    expect(titlesIn(el)).toEqual([
      "Sprint planning09:00 – 10:00",
      "Design critique14:00 – 15:00",
      "Backend sync11:00",
    ]);
  });

  it("draws the month view: six weeks from the Monday of the first week, each timed event as a dot with its start time", async () => {
    const { el, route: seen } = await mountCalendar(route(), {
      views: ["month"],
    });
    expect(titlesIn(el)).toEqual([
      "09:00Sprint planning",
      "14:00Design critique",
      "11:00Backend sync",
      "Offsite",
    ]);
    expect(seen.lastRead.query).toMatchObject({
      from: "2026-09-28",
      to: "2026-11-08",
    });
  });

  it("draws the list view: the events of 30 days under their day, the quarter review included and the year retro left out", async () => {
    const { el } = await mountCalendar(route(), { views: ["list"] });
    const list = one(el, "[aria-label='dms.calendar.list.label']");
    const days = all(list, "section").map((day) =>
      day.getAttribute("aria-label"),
    );
    expect(days).toEqual([
      "Monday, 26 October 2026",
      "Tuesday, 27 October 2026",
      "Wednesday, 28 October 2026",
      "Thursday, 29 October 2026",
      "Friday, 30 October 2026",
      "Monday, 23 November 2026",
    ]);
    expect(titlesIn(el).join("|")).not.toContain(RETRO.title);
    expect(titlesIn(el).join("|")).toContain(REVIEW.title);
  });

  it("heads each list day with its weekday once: Today beside the full date, a weekday beside the date without it; fails on a header that writes Tuesday beside Tuesday, 27 October 2026", async () => {
    const { el } = await mountCalendar(route(), { views: ["list"] });
    const list = one(el, "[aria-label='dms.calendar.list.label']");
    const headers = all(list, "h3").map((header) =>
      all(header, "span").map((part) => part.textContent?.trim()),
    );
    expect(headers).toEqual([
      ["dms.calendar.list.today", "Monday, 26 October 2026"],
      ["Tuesday", "27 October 2026"],
      ["Wednesday", "28 October 2026"],
      ["Thursday", "29 October 2026"],
      ["Friday", "30 October 2026"],
      ["Monday", "23 November 2026"],
    ]);
  });
});

describe("a zone whose offset is not a whole hour", () => {
  const nineUtc = {
    ...SPRINT,
    start: "2026-10-26T09:00:00Z",
    end: "2026-10-26T10:00:00Z",
  };

  it.each([
    ["Asia/Kathmandu", "14:45 – 15:45"],
    ["Australia/Eucla", "17:45 – 18:45"],
  ])(
    "draws the 09:00 UTC event of the day view in %s at %s; fails on an offset rounded to the half hour or the hour",
    async (timeZone, range) => {
      const { el } = await mountCalendar(route([nineUtc]), {
        views: ["day"],
        time: { zone: timeZone },
      });
      expect(titlesIn(el)).toEqual([`Sprint planning${range}`]);
    },
  );
});

describe("a weekly series", () => {
  it("keeps its 09:00 Brussels wall clock across the clock change while the block draws Tokyo; fails on a series that repeats the instant it started at", async () => {
    const { el, settle } = await mountCalendar(
      route([STANDUP]),
      { views: ["week"], time: { zone: "Asia/Tokyo" } },
      { query: { "team.date": "2026-10-19" } },
    );
    expect(titlesIn(el)).toEqual(["Standup16:00"]);
    buttonLabelled(el, "dms.calendar.toolbar.next").click();
    await settle();
    expect(titlesIn(el)).toEqual(["Standup17:00"]);
  });
});

describe("a daily series over the hour a spring-forward day skips", () => {
  it("keeps its hour on that day, after the gap; fails on an occurrence drawn with no length", async () => {
    const backup: CalendarEvent = {
      id: "backup",
      title: "Backup",
      start: "2027-03-20T02:00:00+01:00",
      end: "2027-03-20T03:00:00+01:00",
      recurrence: { frequency: "daily", timeZone: "Europe/Brussels" },
    };
    const { el } = await mountCalendar(
      route([backup]),
      { views: ["day"] },
      { query: { "team.date": "2027-03-28" } },
    );
    expect(titlesIn(el)).toEqual(["Backup03:00 – 04:00"]);
  });
});

describe("navigation and the view switcher read the route again", () => {
  it("asks for the range, the view and the zone, and again after each step", async () => {
    const {
      el,
      route: seen,
      settle,
    } = await mountCalendar(route(), {
      views: ["week", "month"],
    });
    expect(seen.lastRead.query).toEqual({
      from: "2026-10-26",
      to: "2026-11-01",
      view: "week",
      tz: "Europe/Brussels",
    });
    buttonLabelled(el, "dms.calendar.toolbar.next").click();
    await settle();
    expect(seen.lastRead.query).toMatchObject({
      from: "2026-11-02",
      to: "2026-11-08",
      view: "week",
    });
    one(el, "[data-segment=month]").click();
    await settle();
    expect(seen.lastRead.query).toEqual({
      from: "2026-10-26",
      to: "2026-12-06",
      view: "month",
      tz: "Europe/Brussels",
    });
    expect(seen.reads).toHaveLength(3);
  });

  it("leaves the day out of the address when it opens on the first shown day after a hidden today (fails when the hidden day itself is taken for the default)", async () => {
    vi.setSystemTime(new Date("2026-10-31T08:00:00Z"));
    const dateInUrl = () =>
      new URL(window.location.href).searchParams.get("team.date");
    await mountCalendar(route(), {
      views: ["day", "week"],
      time: { hiddenDays: [0, 6] },
    });
    onePress("ArrowRight");
    await settle();
    expect(dateInUrl()).toBe("2026-11-03");
    onePress("t");
    await settle();
    expect(dateInUrl()).toBeNull();
  });

  it("draws the day view in a container narrower than 640 pixels; fails on a block that keeps the week", async () => {
    const { route: seen } = await mountCalendar(
      route(),
      { views: ["week"] },
      { width: 500 },
    );
    expect(seen.lastRead.query).toMatchObject({
      from: "2026-10-26",
      to: "2026-10-26",
      view: "week:compact",
    });
  });
});

describe("the month view crowds a day", () => {
  it("draws two chips and a 'more' of three for five events on one day; fails on a cell that draws every chip or hides the count", async () => {
    const day = ["09", "10", "11", "12", "13"].map((hour, index) => ({
      id: `m${index}`,
      title: `Meeting ${index + 1}`,
      start: `2026-10-27T${hour}:00:00+01:00`,
      end: `2026-10-27T${hour}:30:00+01:00`,
    }));
    const { el } = await mountCalendar(route(day), { views: ["month"] });
    expect(chipsOf(el, "Meeting")).toHaveLength(2);
    expect(
      buttonLabelled(
        el,
        'dms.calendar.month.more_label {"count":3,"day":"Tuesday, 27 October 2026"}',
      ),
    ).toBeDefined();
  });

  it("gives the 'more' of a day the place of its third lane when a bar sits below it, though the day holds three events; fails on a 'more' drawn over a chip", async () => {
    const bar = (id: string, start: string, end: string): CalendarEvent => ({
      id,
      title: id,
      start,
      end,
      allDay: true,
    });
    const { el } = await mountCalendar(
      route([
        bar("a", "2026-10-26", "2026-10-27"),
        bar("b", "2026-10-27", "2026-10-30"),
        bar("c", "2026-10-27", "2026-10-29"),
        bar("d", "2026-10-27", "2026-10-28"),
      ]),
      { views: ["month"] },
    );
    const more = "button[aria-label^='dms.calendar.month.more_label']";
    expect(
      all(el, more).map((button) => button.getAttribute("aria-label")),
    ).toEqual([
      'dms.calendar.month.more_label {"count":2,"day":"Tuesday, 27 October 2026"}',
      'dms.calendar.month.more_label {"count":2,"day":"Wednesday, 28 October 2026"}',
    ]);
  });
});

describe("the legend, the search and a quickFilter narrow the events", () => {
  it("hides the events of a category the legend unchecks and shows them again; fails on a legend that only restyles the row", async () => {
    const { el, settle } = await mountCalendar(route(), { views: ["week"] });
    const design = one(el, "[data-calendar-category=design]");
    expect(design.getAttribute("aria-checked")).toBe("true");
    design.click();
    await settle();
    expect(titlesIn(el).join("|")).not.toContain(SPRINT.title);
    expect(titlesIn(el).join("|")).toContain(BACKEND.title);
    one(el, "[data-calendar-category=design]").click();
    await settle();
    expect(titlesIn(el).join("|")).toContain(SPRINT.title);
  });

  it("sends the search as q once typing pauses and keeps the events that hold the words; fails on a search that never reaches the route or filters nothing", async () => {
    const {
      el,
      route: seen,
      settle,
    } = await mountCalendar(route(), { views: ["week"], search: true });
    const search = one(el, "input");
    search.setAttribute("value", "backend");
    Object.assign(search, { value: "backend" });
    search.dispatchEvent(new Event("input", { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 400));
    await settle();
    expect(seen.lastRead.query.q).toBe("backend");
    expect(titlesIn(el)).toEqual(["Backend sync11:00"]);
  });

  it("finds the text of an HTML description as it reads; fails on a search that compares the entities as written", async () => {
    const budget = { ...BACKEND, description: "<p>Review R&amp;D budget</p>" };
    const { el } = await mountCalendar(
      route([SPRINT, budget]),
      { views: ["week"], search: true },
      { query: { "team.q": "R&D" } },
    );
    expect(titlesIn(el)).toEqual(["Backend sync11:00"]);
  });

  it("keeps the events of the picked quickFilter choice and tells the route; fails on a quickFilter drawn but never applied", async () => {
    const {
      el,
      route: seen,
      settle,
    } = await mountCalendar(route(), {
      views: ["week"],
      quickFilters: [
        {
          label: "Room",
          field: "location",
          options: [
            { value: "Room A", label: "Room A" },
            { value: "Room B", label: "Room B" },
          ],
        },
      ],
    });
    const select = one(el, "select");
    Object.assign(select, { value: "Room B" });
    select.dispatchEvent(new Event("change", { bubbles: true }));
    await settle();
    expect(titlesIn(el)).toEqual(["Design critique14:00 – 15:00"]);
    expect(seen.lastRead.query.quickFilter_location).toBe("Room B");
  });

  it("lists the quickFilter's allLabel entry, which clears the choice and stops telling the route; fails on a quickFilter that cannot go back to every event", async () => {
    const {
      el,
      route: seen,
      settle,
    } = await mountCalendar(route(), {
      views: ["week"],
      quickFilters: [
        {
          label: "Room",
          field: "location",
          allLabel: "Any room",
          options: [
            { value: "Room A", label: "Room A" },
            { value: "Room B", label: "Room B" },
          ],
        },
      ],
    });
    const select = one(el, "select");
    const pick = (value: string) => {
      Object.assign(select, { value });
      select.dispatchEvent(new Event("change", { bubbles: true }));
    };
    const every = titlesIn(el);
    pick("Room B");
    await settle();
    expect(titlesIn(el)).not.toEqual(every);
    const anyRoom = all(el, "option").find(
      (option) => option.textContent === "Any room",
    );
    expect(anyRoom).toBeDefined();
    pick(anyRoom?.getAttribute("value") ?? "no Any room entry");
    await settle();
    expect(titlesIn(el)).toEqual(every);
    expect(seen.lastRead.query.quickFilter_location).toBeUndefined();
  });
});

describe("an event whose dates are out of any calendar", () => {
  const odd = (fields: Partial<CalendarEvent>): CalendarEvent => ({
    id: "odd",
    title: "Odd",
    start: "2026-10-01T09:00:00Z",
    ...fields,
  });
  const weekWith = async (event: CalendarEvent) => {
    const { el } = await mountCalendar(route([BACKEND, event]), {
      views: ["week"],
    });
    return titlesIn(el);
  };

  it("leaves the other events of the week drawn; fails on day arithmetic that throws past the last date, or walks every day of the event", async () => {
    const daily = { frequency: "daily" } as const;
    for (const event of [
      odd({ start: "+275760-09-13T00:00:00Z" }),
      odd({ recurrence: { ...daily, interval: 1e15 } }),
      odd({ start: "-271821-04-20T00:00:00Z", end: "2026-10-26T10:00:00Z" }),
      odd({ allDay: true, start: "0101-01-01", end: "9999-12-31" }),
    ])
      expect(await weekWith(event)).toContain("Backend sync11:00");
  });

  it("draws a series of occurrences that last for centuries a bounded number of times", async () => {
    const series = odd({
      allDay: true,
      start: "2000-01-01",
      end: "9000-01-01",
      recurrence: { frequency: "daily" },
    });
    expect((await weekWith(series)).length).toBeLessThan(500);
  });

  it("keeps every day of a year of a daily series", async () => {
    const { el } = await mountCalendar(
      route([
        odd({
          allDay: true,
          start: "2020-01-01",
          recurrence: { frequency: "daily" },
        }),
      ]),
      { views: ["month"] },
    );
    expect(titlesIn(el)).toHaveLength(42);
  });
});

const urls = stubObjectUrls();

describe("the .ics export of what the calendar shows", () => {
  async function exported(...events: CalendarEvent[]): Promise<string> {
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockReturnValue();
    const { el } = await mountCalendar(route(events), {
      views: ["week"],
      toolbar: { exportIcs: true },
    });
    one(el, "[aria-label='dms.calendar.toolbar.export_ics']").click();
    const { image } = defined(urls.created.at(-1));
    return image.text();
  }

  it("keeps an entity that names no character as it is written; fails on an export one description stops", async () => {
    const text = await exported(
      { ...SPRINT, description: "&#99999999; &#x110000; &#233;&amp;" },
      BACKEND,
    );
    expect(text).toContain("DESCRIPTION:&#99999999\\; &#x110000\\; é&\r\n");
    expect(text).toContain("SUMMARY:Backend sync\r\n");
  });

  it("ends a line where a paragraph or a break of an HTML description ends; fails on an export that joins the last word of one to the first of the next", async () => {
    const text = await exported({
      ...SPRINT,
      description: "<p>Bring a laptop</p><p>Room 4<br>Floor 2</p>",
    });
    expect(text).toContain("DESCRIPTION:Bring a laptop\\nRoom 4\\nFloor 2\r\n");
  });

  it("writes every line break of a value as text, a lone carriage return too; fails on a value that ends its line", async () => {
    const text = await exported({
      ...SPRINT,
      title: "A\rATTENDEE:b\r\nC\nD",
    });
    expect(text).toContain("SUMMARY:A\\nATTENDEE:b\\nC\\nD\r\n");
    expect(text.replaceAll("\r\n", "")).not.toContain("\r");
  });

  it("reads a text of many opening brackets at once; fails on a search of tags that starts over at each bracket", async () => {
    const started = performance.now();
    const text = await exported(
      { ...SPRINT, description: "<".repeat(200_000) },
      BACKEND,
    );
    expect(text).toContain("SUMMARY:Backend sync\r\n");
    expect(performance.now() - started).toBeLessThan(5_000);
  });
});

describe("the busy days of the mini calendar", () => {
  it("are every day of the month shown for an event that began months before, and none outside a short one (fails when the days are counted from the event's own first day, up to a limit)", async () => {
    const busy = async (start: string, end: string) => {
      const { el, unmount } = await mountCalendar(
        new CalendarRoute({
          events: [{ id: "long", title: "Long", start, end }],
        }),
        { views: ["month"], sidebar: { sections: ["miniCalendar"] } },
      );
      const days = all(el, "[data-calendar-mini-calendar] [data-stub-day]")
        .filter((day) => day.querySelector("[aria-hidden=true]"))
        .map((day) => day.dataset.stubDay);
      unmount();
      return days;
    };

    const whole = await busy("2026-01-01", "2026-12-31");
    expect(whole).toHaveLength(31);
    expect(whole[0]).toBe("2026-10-01");
    expect(await busy("2026-10-13", "2026-10-14")).toEqual([
      "2026-10-13",
      "2026-10-14",
    ]);
  });
});
