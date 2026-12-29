// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import type { CalendarEvent } from "../layers/dms-ui/app/types/calendar.generated";
import { CATEGORIES, WEEK_EVENTS } from "./fixtures/calendarData";
import { CalendarRoute, onlyChange } from "./fixtures/calendarRoute";
import {
  clickAt,
  mountCalendar,
  one,
  renderOpenedBody,
  settle,
  stubGridGeometry,
  submitForm,
  typeInto,
  useCalendarHarness,
  weekPoint,
} from "./fixtures/calendarHarness";

useCalendarHarness();

const route = () =>
  new CalendarRoute({ events: WEEK_EVENTS, categories: CATEGORIES });
const SPRINT_CHIP = "[data-calendar-occurrence=e1]";

describe("the details of an event", () => {
  it.each(["drawer", "modal"] as const)(
    "show the form in the %s that showed the event: Edit swaps its body, it opens no second container and sets no size; fails on a form opened in a container of its own",
    async (container) => {
      const { el, overlay, settle } = await mountCalendar(route(), {
        views: ["week"],
        editing: { details: { container } },
      });
      await clickAt(one(el, SPRINT_CHIP), { x: 0, y: 0 });
      const [opened] = overlay.opened;
      expect(overlay.opened).toHaveLength(1);
      expect(opened?.kind).toBe(container);
      if (!opened) throw new Error("Nothing opened.");

      const body = await renderOpenedBody(opened);
      expect(body.querySelector("[data-calendar-event-form]")).toBeNull();
      one(body, "[data-calendar-details-edit]").click();
      await settle();

      expect(one(body, "[data-calendar-event-form]")).toBeDefined();
      expect(overlay.opened).toHaveLength(1);
      expect(opened.props.size).toBeUndefined();
      expect(
        opened.patches.every((patch) =>
          Object.keys(patch).every((key) => key === "title"),
        ),
      ).toBe(true);
    },
  );

  it.each([
    { room: "open", editDirectly: false, form: false, edit: true },
    { room: "open", editDirectly: true, form: true, edit: false },
    { room: "closed", editDirectly: false, form: false, edit: false },
    { room: "closed", editDirectly: true, form: false, edit: false },
  ])(
    "of an event on the $room room, editDirectly $editDirectly: form $form, Edit $edit; fails on details that ignore a read-only resource",
    async ({ room, editDirectly, form, edit }) => {
      const booked = new CalendarRoute({
        events: [{ ...WEEK_EVENTS[0], resourceIds: [room] }],
        categories: CATEGORIES,
      });
      const { el, overlay } = await mountCalendar(booked, {
        views: ["week"],
        resources: {
          items: [
            { id: "open", label: "Open" },
            { id: "closed", label: "Closed", editable: false },
          ],
        },
        editing: { details: { editDirectly } },
      });
      await clickAt(one(el, SPRINT_CHIP), { x: 0, y: 0 });
      const [opened] = overlay.opened;
      if (!opened) throw new Error("Nothing opened.");

      const body = await renderOpenedBody(opened);
      expect(body.querySelector("[data-calendar-event-form]") !== null).toBe(
        form,
      );
      expect(body.querySelector("[data-calendar-details-edit]") !== null).toBe(
        edit,
      );
    },
  );

  it("leave the calendar on its week once an all-day event of its first day is saved west of UTC (fails when the day is read as midnight UTC, the day before there)", async () => {
    const seen = new CalendarRoute({
      events: [
        { id: "off", title: "Offsite", start: "2026-10-26", end: "2026-10-26" },
      ],
    });
    const { el } = await mountCalendar(seen, {
      views: ["week"],
      time: { zone: "America/New_York" },
      editing: { details: { container: "popover" } },
    });
    await clickAt(one(el, "[data-calendar-occurrence=off]"), { x: 0, y: 0 });
    await clickAt(one(el, "[data-calendar-details-edit]"), { x: 0, y: 0 });
    await typeInto(one(el, "[data-form-field=title] input"), "Team offsite");
    await submitForm(el);
    expect(seen.posts).toHaveLength(1);
    expect(seen.lastRead.query).toMatchObject({ from: "2026-10-26" });
  });

  it("open a new event's form in a drawer of the same kind as the read view; fails on a create that opens a modal while events open in a drawer", async () => {
    const { el, overlay } = await mountCalendar(route(), { views: ["week"] });
    await clickAt(one(el, "[data-calendar-create]"), { x: 0, y: 0 });
    expect(overlay.opened.map((opened) => opened.kind)).toEqual(["drawer"]);
    expect(overlay.modals).toBe(0);
  });
});

describe("popover anchoring and default category", () => {
  it("anchors the popover on an occurrence whose id contains quotes and backslashes", async () => {
    const specialId = 'ev"1\\a';
    const seen = new CalendarRoute({
      events: [
        {
          id: specialId,
          title: "Special",
          start: "2026-10-26T09:00:00+01:00",
          end: "2026-10-26T10:00:00+01:00",
        },
      ],
    });
    const { el } = await mountCalendar(seen, {
      views: ["week"],
      editing: { details: { container: "popover" } },
    });
    const chip = [
      ...el.querySelectorAll<HTMLElement>("[data-calendar-occurrence]"),
    ].find(
      (node) => node.getAttribute("data-calendar-occurrence") === specialId,
    );
    if (!chip) throw new Error("Special occurrence chip not rendered.");
    await clickAt(chip, { x: 0, y: 0 });
    expect(one(el, "[data-calendar-details-view]").textContent).toContain(
      "09:00 – 10:00",
    );
  });

  it("picks the first visible editable category for a new event when earlier categories are hidden in the legend", async () => {
    const seen = new CalendarRoute({ events: [], categories: CATEGORIES });
    const { el, settle } = await mountCalendar(seen, {
      views: ["week"],
      editing: { details: { container: "popover" } },
    });
    one(el, "[data-calendar-category=design]").click();
    await settle();
    stubGridGeometry(el);
    await clickAt(
      one(el, "[data-calendar-grid-body]"),
      weekPoint(1, 15 * 60 + 10),
    );
    await typeInto(one(el, "[data-form-field=title] input"), "Kickoff");
    await submitForm(el);
    expect(onlyChange(seen.lastPost).patch?.categoryId).toBe("eng");
  });
});

describe("an event of several days that ends at midnight", () => {
  const MIGRATION: CalendarEvent = {
    id: "n1",
    title: "Migration",
    start: "2026-10-26T22:00:00+01:00",
    end: "2026-10-28T00:00:00+01:00",
  };

  it("reads as ending on Wednesday at 00:00, in its details and in its chip's name; fails on a text that writes the last day it covers beside its end time", async () => {
    const { el } = await mountCalendar(
      new CalendarRoute({ events: [MIGRATION] }),
      {
        views: ["week"],
        editing: { details: { container: "popover" } },
      },
    );
    const chip = one(el, "[data-calendar-occurrence=n1]");
    await clickAt(chip, { x: 0, y: 0 });
    expect
      .soft(one(el, "[data-calendar-details-when]").textContent)
      .toBe("Mon 26 Oct 22:00 – Wed 28 Oct 00:00");
    expect
      .soft(chip.getAttribute("aria-label"))
      .toContain("Wednesday, 28 October 2026");
  });
});

describe("a datetime field of the read view", () => {
  it.each([
    ["with an offset", "2026-10-30T09:00:00+01:00"],
    ["read in the calendar's zone", "2026-10-30T09:00"],
  ])(
    "reads as a day and a time, stored %s; fails on the stored text shown as it is",
    async (_name, due) => {
      const { el } = await mountCalendar(
        new CalendarRoute({ events: [{ ...WEEK_EVENTS[0], data: { due } }] }),
        {
          views: ["week"],
          editing: {
            fields: [{ id: "due", kind: "datetime", label: "Due" }],
            details: { container: "popover" },
          },
        },
      );
      await clickAt(one(el, SPRINT_CHIP), { x: 0, y: 0 });

      const text = one(el, "[data-calendar-details-field=due] dd").textContent;
      expect(text).toContain("30 Oct");
      expect(text).toContain("· 09:00");
    },
  );
});

describe("a double click on an event, where a double click on empty time creates one", () => {
  const LEAVE = {
    id: "leave",
    title: "Leave",
    start: "2026-10-27",
    end: "2026-10-28",
  };

  it.each([
    ["in the hours", SPRINT_CHIP],
    ["in the all-day row", "[data-calendar-occurrence=leave]"],
  ])(
    "opens the event alone, %s; fails when the form of a new event takes the place of its details",
    async (_name, chip) => {
      const { el } = await mountCalendar(
        new CalendarRoute({ events: [...WEEK_EVENTS, LEAVE] }),
        {
          views: ["week"],
          editing: {
            create: { trigger: "doubleClick" },
            details: { container: "popover" },
          },
        },
      );
      stubGridGeometry(el);
      one(el, "[data-calendar-all-day]").getBoundingClientRect = () =>
        new DOMRect(0, -40, 1056, 39);
      const point = weekPoint(1, 9 * 60);
      await clickAt(one(el, chip), point);
      await clickAt(one(el, chip), point);
      one(el, chip).dispatchEvent(
        new MouseEvent("dblclick", {
          bubbles: true,
          clientX: point.x,
          clientY: point.y,
        }),
      );
      await settle();

      expect(one(el, "[data-calendar-details-view]")).toBeDefined();
      expect(el.querySelector("[data-calendar-event-form]")).toBeNull();
    },
  );
});
