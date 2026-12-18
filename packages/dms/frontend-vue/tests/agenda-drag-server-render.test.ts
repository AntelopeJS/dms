// @vitest-environment jsdom
/**
 * The drag engine of a FullAgenda when its scope stops where the runtime has
 * no browser frame API, as the server render does when it ends: a throw
 * there turns the whole page into a client-only render.
 *
 * @packageDocumentation
 */
import { afterEach, describe, expect, it } from "vitest";
import { CALENDARS, SPRINT } from "./fixtures/agendaData";
import { AgendaRoute } from "./fixtures/agendaRoute";
import { mountAgenda, useAgendaHarness } from "./fixtures/agendaHarness";

useAgendaHarness();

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

describe("the drag engine of an agenda", () => {
  it("stops with its scope where the runtime has no animation frame; fails on a teardown that reads cancelAnimationFrame unguarded", async () => {
    const { unmount } = await mountAgenda(
      new AgendaRoute({ events: [SPRINT], calendars: CALENDARS }),
      { views: ["week"] },
    );
    for (const name of FRAME_API) {
      expect(Reflect.deleteProperty(globalThis, name)).toBe(true);
      expect(Reflect.has(globalThis, name)).toBe(false);
    }
    expect(unmount).not.toThrow();
  });
});
