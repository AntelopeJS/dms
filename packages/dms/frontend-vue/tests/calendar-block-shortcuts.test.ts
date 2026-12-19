// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import enGB from "../layers/dms-ui/app/entries/i18n/locales/ui-en-GB.json";
import frFR from "../layers/dms-ui/app/entries/i18n/locales/ui-fr-FR.json";
import shortcutsRegistry from "../layers/dms-ui/app/config/shortcuts-registry";
import { CATEGORIES, CRITIQUE, SPRINT } from "./fixtures/calendarData";
import { ACTION_URL, CalendarRoute } from "./fixtures/calendarRoute";
import type { CalendarEventActionSerialized } from "../layers/dms-ui/app/types/calendar.generated";
import {
  mountCalendar,
  onePress,
  one,
  settle,
  useCalendarHarness,
} from "./fixtures/calendarHarness";

useCalendarHarness();

const CHECK_IN: CalendarEventActionSerialized = {
  id: "check-in",
  label: "Check in",
  shortcut: "I",
  visibleWhen: { field: "status", in: ["booked"] },
  target: {
    type: "api",
    url: `${ACTION_URL}?id={{row.id}}`,
    method: "POST",
    successMessage: "Checked in",
  },
};

const BOOKED = { ...SPRINT, data: { status: "booked" } };
const FREE = { ...CRITIQUE, data: { status: "free" } };

const route = () =>
  new CalendarRoute({ events: [BOOKED, FREE], categories: CATEGORIES });

const OPTIONS = (actions: CalendarEventActionSerialized[] = [CHECK_IN]) => ({
  views: ["week" as const],
  eventActions: actions,
});

const shiftPress = (letter: string, target?: Element): boolean =>
  onePress(letter, target, { shiftKey: true });

describe("Shift and the letter of an event action", () => {
  it("runs the action on the event that has the focus, with its id; fails on a key that runs nothing or on the wrong event", async () => {
    const seen = route();
    const { el } = await mountCalendar(seen, OPTIONS());
    one(el, "[data-calendar-occurrence=e1]").focus();
    shiftPress("I");
    await settle();
    expect(seen.actionCalls).toEqual([
      { url: `${ACTION_URL}?id=e1`, method: "POST" },
    ]);
  });

  it("takes the letter in either case, for the key and for the option; fails on a case-sensitive match", async () => {
    const seen = route();
    const { el } = await mountCalendar(
      seen,
      OPTIONS([{ ...CHECK_IN, shortcut: "i" }]),
    );
    one(el, "[data-calendar-occurrence=e1]").focus();
    shiftPress("I");
    await settle();
    expect(seen.actionCalls).toHaveLength(1);
  });

  it("runs nothing on an event where the action is not offered; fails on a key that bypasses visibleWhen", async () => {
    const seen = route();
    const { el } = await mountCalendar(seen, OPTIONS());
    one(el, "[data-calendar-occurrence=e2]").focus();
    shiftPress("I");
    await settle();
    expect(seen.actionCalls).toHaveLength(0);
  });

  it("runs the first action of that letter that is offered on the event; fails on the first action of the letter whatever its condition", async () => {
    const seen = route();
    const hidden: CalendarEventActionSerialized = {
      ...CHECK_IN,
      id: "undo",
      visibleWhen: { field: "status", in: ["free"] },
      target: {
        type: "api",
        url: `${ACTION_URL}/undo?id={{row.id}}`,
        method: "POST",
        successMessage: "Undone",
      },
    };
    const { el } = await mountCalendar(seen, OPTIONS([hidden, CHECK_IN]));
    one(el, "[data-calendar-occurrence=e1]").focus();
    shiftPress("I");
    await settle();
    expect(seen.actionCalls).toEqual([
      { url: `${ACTION_URL}?id=e1`, method: "POST" },
    ]);
  });

  it("runs nothing and takes no key while no event has the focus; fails on a key read page-wide, which would swallow a capital letter typed elsewhere", async () => {
    const seen = route();
    const { el } = await mountCalendar(seen, OPTIONS());
    expect(shiftPress("I")).toBe(true);
    await settle();
    expect(seen.actionCalls).toHaveLength(0);
    one(el, "[data-calendar-occurrence=e1]").focus();
    expect(shiftPress("I")).toBe(false);
  });

  it("runs nothing on the letter alone; fails on an action bound to the bare key, which M, W, D and L would also meet", async () => {
    const seen = route();
    const { el } = await mountCalendar(seen, OPTIONS());
    one(el, "[data-calendar-occurrence=e1]").focus();
    onePress("i");
    await settle();
    expect(seen.actionCalls).toHaveLength(0);
  });

  it("leaves the keys of a text field outside the calendar alone; fails on a key read page-wide while a field has the focus", async () => {
    const seen = route();
    await mountCalendar(seen, OPTIONS());
    const field = document.createElement("input");
    document.body.append(field);
    field.focus();
    shiftPress("I", field);
    await settle();
    expect(seen.actionCalls).toHaveLength(0);
    field.remove();
  });
});

describe("the shortcut of the event actions on the settings page", () => {
  it("is listed as Shift and a letter, with the condition under which it runs; fails on a shortcut the page does not list", () => {
    const entry = shortcutsRegistry
      .find(({ component }) => component === "Calendar")
      ?.shortcuts.find((shortcut) => shortcut.key[0] === "$keyboard.shift");
    expect(entry).toMatchObject({
      key: ["$keyboard.shift", "$keyboard.letter_placeholder"],
      descriptionKey: "$dms.shortcuts.calendar.shift_letter.description",
      condition: {
        descriptionKey: "$dms.shortcuts.calendar.shift_letter.condition",
      },
    });
  });

  it.each([
    ["English", enGB],
    ["French", frFR],
  ])(
    "has its words in the %s catalog; fails on a key with no text",
    (_name, catalog) => {
      const { description, condition } =
        catalog.dms.shortcuts.calendar.shift_letter;
      expect(description).toMatch(/\S/);
      expect(condition).toMatch(/\S/);
    },
  );
});
