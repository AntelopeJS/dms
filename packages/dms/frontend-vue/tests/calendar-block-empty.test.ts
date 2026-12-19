// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import type { CalendarPropsSerialized } from "../layers/dms-ui/app/types/calendar.generated";
import { CATEGORIES, WEEK_EVENTS } from "./fixtures/calendarData";
import { CalendarRoute } from "./fixtures/calendarRoute";
import {
  buttonLabelled,
  mountCalendar,
  one,
  useCalendarHarness,
} from "./fixtures/calendarHarness";

useCalendarHarness();

const empty = () => new CalendarRoute({ events: [], categories: CATEGORIES });
const ROOMS = [{ id: "room-a", label: "Room A" }];

const messageOf = (el: HTMLElement) =>
  one(el, "[data-calendar-empty] p").textContent.trim();
const hintOf = (el: HTMLElement) =>
  el.querySelector("[data-calendar-empty-hint]")?.textContent.trim();

const VIEWS: Array<[string, CalendarPropsSerialized, string]> = [
  ["week", { views: ["week"] }, "week"],
  ["month", { views: ["month"] }, "month"],
  ["day", { views: ["day"] }, "day"],
  ["days", { views: ["days"] }, "days"],
  ["list", { views: ["list"] }, "list"],
  ["year", { views: ["year"] }, "year"],
  [
    "resources over a day",
    { views: ["resources"], resources: { items: ROOMS } },
    "day",
  ],
  [
    "resources over a week",
    { views: [{ type: "resources", days: 7 }], resources: { items: ROOMS } },
    "week",
  ],
  [
    "timeline over a week",
    { views: ["timeline"], resources: { items: ROOMS } },
    "week",
  ],
  [
    "timeline over three days",
    { views: [{ type: "timeline", days: 3 }], resources: { items: ROOMS } },
    "days",
  ],
];

describe("an empty period says what the view covers", () => {
  it.each(VIEWS)(
    "words the %s view as no events %s; fails on one message for every view, or none where the period is empty",
    async (_name, options, cover) => {
      const { el } = await mountCalendar(empty(), options);
      expect(messageOf(el)).toBe(`dms.calendar.empty.${cover}`);
    },
  );

  it("calls a day other than today this day; fails on a day view that says today after the reader moved on", async () => {
    const { el, settle } = await mountCalendar(empty(), { views: ["day"] });
    expect(messageOf(el)).toBe("dms.calendar.empty.day");
    buttonLabelled(el, "dms.calendar.toolbar.next").click();
    await settle();
    expect(messageOf(el)).toBe("dms.calendar.empty.other_day");
  });

  it("says nothing over a period that holds events; fails on a message drawn over a full week", async () => {
    const { el } = await mountCalendar(
      new CalendarRoute({ events: WEEK_EVENTS, categories: CATEGORIES }),
      { views: ["week"] },
    );
    expect(el.querySelector("[data-calendar-empty]")).toBeNull();
  });
});

describe("the hint to add an event", () => {
  it.each([
    ["click", "dms.calendar.empty.hint_click"],
    ["doubleClick", "dms.calendar.empty.hint_double_click"],
    ["drag", "dms.calendar.empty.hint_drag"],
  ] as const)(
    "names the %s gesture of the create trigger; fails on a hint that always says click",
    async (trigger, hint) => {
      const { el } = await mountCalendar(empty(), {
        views: ["week"],
        editing: { create: { trigger } },
      });
      expect(hintOf(el)).toBe(hint);
    },
  );

  it("is left out where the caller cannot create: no save route, or create off; fails on a hint that invites a caller who cannot add one", async () => {
    const readOnly = await mountCalendar(empty(), {
      views: ["week"],
      source: { saveUrl: undefined },
    });
    expect(messageOf(readOnly.el)).toBe("dms.calendar.empty.week");
    expect(hintOf(readOnly.el)).toBeUndefined();
    const noCreate = await mountCalendar(empty(), {
      views: ["week"],
      editing: { create: false },
    });
    expect(messageOf(noCreate.el)).toBe("dms.calendar.empty.week");
    expect(hintOf(noCreate.el)).toBeUndefined();
  });

  it("points the list, which has no slots, to the button of the toolbar by its label; fails on a list that tells to click a slot", async () => {
    const { el } = await mountCalendar(empty(), {
      views: ["list"],
      editing: { create: { buttonLabel: "New booking" } },
    });
    expect(hintOf(el)).toBe(
      'dms.calendar.empty.hint_button {"label":"New booking"}',
    );
  });

  it("gives the list no hint without a toolbar to hold the button; fails on a hint to a button that is not there", async () => {
    const { el } = await mountCalendar(empty(), {
      views: ["list"],
      toolbar: false,
    });
    expect(messageOf(el)).toBe("dms.calendar.empty.list");
    expect(hintOf(el)).toBeUndefined();
  });
});
