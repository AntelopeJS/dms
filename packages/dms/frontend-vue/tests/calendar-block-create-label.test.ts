// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { CATEGORIES } from "./fixtures/calendarData";
import { CalendarRoute } from "./fixtures/calendarRoute";
import {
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
