// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { CATEGORIES } from "./fixtures/calendarData";
import { CalendarRoute } from "./fixtures/calendarRoute";
import {
  all,
  clickAt,
  mountCalendar,
  one,
  useCalendarHarness,
} from "./fixtures/calendarHarness";

useCalendarHarness();

const route = () => new CalendarRoute({ events: [], categories: CATEGORIES });

const CREATE = { trigger: "click" as const };

describe("the title of the drawer of a new event", () => {
  it.each(["drawer", "modal"] as const)(
    "is the block's create button label, as the toolbar button reads it, in a %s; fails on a title fixed to the default words",
    async (container) => {
      const { el, overlay } = await mountCalendar(route(), {
        views: ["week"],
        editing: {
          details: { container },
          create: { ...CREATE, buttonLabel: "New booking" },
        },
      });
      expect(one(el, "[data-calendar-create]").textContent).toContain(
        "New booking",
      );
      await clickAt(one(el, "[data-calendar-create]"), { x: 0, y: 0 });
      expect(overlay.titles).toEqual(["New booking"]);
    },
  );

  it("is the toolbar button's default label when the block sets none; fails on a title that differs from the button", async () => {
    const { el, overlay } = await mountCalendar(route(), {
      views: ["week"],
      editing: { details: { container: "drawer" }, create: CREATE },
    });
    expect(one(el, "[data-calendar-create]").textContent).toContain(
      "dms.calendar.toolbar.new",
    );
    await clickAt(one(el, "[data-calendar-create]"), { x: 0, y: 0 });
    expect(overlay.titles).toEqual(["dms.calendar.toolbar.new"]);
  });
});

function startInput(el: HTMLElement, nth: number): HTMLInputElement {
  const input = all(one(el, "[data-form-field=start]"), "input")[nth];
  if (!(input instanceof HTMLInputElement))
    throw new Error(`The start field has no input ${nth}.`);
  return input;
}

describe("New event on a day the view hides", () => {
  it("starts at 09:00 on the next day shown; fails on a start on the hidden day, or back on the first day of the month's grid", async () => {
    vi.setSystemTime(new Date("2026-10-31T08:00:00Z"));
    const { el } = await mountCalendar(route(), {
      views: ["month"],
      time: { hiddenDays: [0, 6] },
      editing: { details: { container: "popover" } },
    });
    await clickAt(one(el, "[data-calendar-create]"), { x: 0, y: 0 });
    expect(startInput(el, 0).value).toBe("2026-11-02");
    expect(startInput(el, 1).value).toBe("09:00");
  });
});
