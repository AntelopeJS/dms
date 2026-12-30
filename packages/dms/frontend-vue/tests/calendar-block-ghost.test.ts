// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import type { CalendarCategory } from "../layers/dms-ui/app/types/calendar.generated";
import { CalendarRoute } from "./fixtures/calendarRoute";
import {
  mountCalendar,
  one,
  pointerAt,
  settle,
  stubGridGeometry,
  useCalendarHarness,
  weekPoint,
} from "./fixtures/calendarHarness";

useCalendarHarness();

const HOLIDAY: CalendarCategory = {
  id: "holiday",
  label: "Holiday",
  color: "#cc0000",
  editable: false,
};
const DESIGN: CalendarCategory = {
  id: "design",
  label: "Design",
  color: "#0055cc",
};
const CLIENT: CalendarCategory = {
  id: "client",
  label: "Client",
  color: "#1a7a4a",
};

async function startCreateDrag(el: HTMLElement): Promise<HTMLElement> {
  stubGridGeometry(el);
  const from = weekPoint(0, 9 * 60);
  const to = weekPoint(0, 11 * 60);
  one(el, "[data-calendar-grid-body]").dispatchEvent(
    pointerAt("pointerdown", from),
  );
  window.dispatchEvent(pointerAt("pointermove", { x: from.x, y: from.y + 8 }));
  window.dispatchEvent(pointerAt("pointermove", to));
  await settle();
  return one(el, "[data-calendar-ghost]");
}

const DRAG_CREATE = {
  views: ["week" as const],
  editing: { create: { trigger: "drag" as const } },
};

describe("the colour of the drag ghost when creating an event", () => {
  it("uses the first visible editable category, skipping a read-only one that comes first; fails when the ghost paints with a non-editable category", async () => {
    const seen = new CalendarRoute({
      events: [],
      categories: [HOLIDAY, CLIENT],
    });
    const { el } = await mountCalendar(seen, DRAG_CREATE);
    const ghost = await startCreateDrag(el);
    expect(ghost.style.getPropertyValue("--calendar-bar").trim()).toBe(
      "#1a7a4a",
    );
  });

  it("skips hidden editable categories as well as read-only ones; fails when a hidden or read-only category paints the ghost", async () => {
    const seen = new CalendarRoute({
      events: [],
      categories: [HOLIDAY, DESIGN, CLIENT],
    });
    const { el } = await mountCalendar(seen, {
      ...DRAG_CREATE,
      sidebar: false,
    });
    one(el, "[data-calendar-category=design]").click();
    await settle();
    const ghost = await startCreateDrag(el);
    expect(ghost.style.getPropertyValue("--calendar-bar").trim()).toBe(
      "#1a7a4a",
    );
  });

  it.each([
    { label: "every category is read-only", categories: [HOLIDAY], hide: null },
    {
      label: "the only editable category is hidden",
      categories: [HOLIDAY, CLIENT],
      hide: "client",
    },
  ])(
    "falls back to the default calendar colour when $label; fails when a read-only category paints the ghost",
    async ({ categories, hide }) => {
      const seen = new CalendarRoute({ events: [], categories });
      const { el } = await mountCalendar(seen, {
        ...DRAG_CREATE,
        sidebar: false,
      });
      if (hide) {
        one(el, `[data-calendar-category=${hide}]`).click();
        await settle();
      }
      const ghost = await startCreateDrag(el);
      expect(ghost.style.getPropertyValue("--calendar-bar").trim()).toBe(
        "var(--ui-primary)",
      );
    },
  );
});
