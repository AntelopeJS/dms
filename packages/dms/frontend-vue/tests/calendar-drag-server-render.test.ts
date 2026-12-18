// @vitest-environment jsdom
/**
 * The drag engine of a Calendar when its scope stops where the runtime has
 * no browser frame API, as the server render does when it ends: a throw
 * there turns the whole page into a client-only render.
 *
 * @packageDocumentation
 */
import { afterEach, describe, expect, it } from "vitest";
import { CATEGORIES, SPRINT } from "./fixtures/calendarData";
import { CalendarRoute } from "./fixtures/calendarRoute";
import { mountCalendar, useCalendarHarness } from "./fixtures/calendarHarness";

useCalendarHarness();

const FRAME_API = ["requestAnimationFrame", "cancelAnimationFrame"] as const;
const kept = FRAME_API.map((name) => ({
  name,
  descriptor: Object.getOwnPropertyDescriptor(globalThis, name),
}));

afterEach(() => {
  for (const { name, descriptor } of kept) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
  }
});

describe("the drag engine of a calendar", () => {
  it("stops with its scope where the runtime has no animation frame; fails on a teardown that reads cancelAnimationFrame unguarded", async () => {
    const { unmount } = await mountCalendar(
      new CalendarRoute({ events: [SPRINT], categories: CATEGORIES }),
      { views: ["week"] },
    );
    for (const name of FRAME_API) {
      expect(Reflect.deleteProperty(globalThis, name)).toBe(true);
      expect(Reflect.has(globalThis, name)).toBe(false);
    }
    expect(unmount).not.toThrow();
  });
});
