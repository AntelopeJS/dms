// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { CATEGORIES, SPRINT } from "./fixtures/calendarData";
import { CalendarRoute } from "./fixtures/calendarRoute";
import { mountCalendar, useCalendarHarness } from "./fixtures/calendarHarness";

useCalendarHarness();

describe("the description in the tooltip of an event chip", () => {
  it("reads as the plain text of the rich text, an escaped entity decoded once and a quote decoded; fails on a chip that decodes &amp; first, which turns &amp;lt; into <, or leaves &quot; as it is", async () => {
    const route = new CalendarRoute({
      events: [
        {
          ...SPRINT,
          description: "<p>Use &amp;lt;b&amp;gt; for &quot;bold&quot;</p>",
        },
      ],
      categories: CATEGORIES,
    });
    const { el } = await mountCalendar(
      route,
      { views: ["week"] },
      { tooltips: true },
    );
    const tips = [...el.querySelectorAll("[data-stub-tooltip]")].map(
      (tip) => tip.textContent,
    );
    expect(tips.find((tip) => tip.includes(SPRINT.title))).toContain(
      'Use &lt;b&gt; for "bold"',
    );
  });
});
