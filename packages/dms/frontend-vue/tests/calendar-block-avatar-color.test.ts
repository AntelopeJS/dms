// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import type { CalendarAvatar } from "../layers/dms-ui/app/types/calendar.generated";
import { CATEGORIES, SPRINT } from "./fixtures/calendarData";
import { CalendarRoute } from "./fixtures/calendarRoute";
import {
  mountCalendar,
  one,
  useCalendarHarness,
} from "./fixtures/calendarHarness";

useCalendarHarness();

async function avatarOf(avatar: CalendarAvatar): Promise<HTMLElement> {
  const route = new CalendarRoute({
    events: [{ ...SPRINT, end: "2026-10-26T12:00:00+01:00", avatar }],
    categories: CATEGORIES,
  });
  const { el } = await mountCalendar(route, { views: ["week"] });
  return one(el, "[data-stub=UAvatar]");
}

describe("the colour of an event's avatar", () => {
  it.each([
    ["error", "var(--ui-error)"],
    ["#0a7d5a", "#0a7d5a"],
  ] as const)(
    "paints %s, not the colour of the event's category",
    async (color, css) => {
      const avatar = await avatarOf({ initials: "CR", color });
      expect(avatar.getAttribute("style")).toContain(css);
    },
  );

  it("leaves an avatar without a colour as the theme draws it", async () => {
    const avatar = await avatarOf({ initials: "CR" });
    expect(avatar.getAttribute("style")).toBeNull();
  });
});
