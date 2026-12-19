// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { CATEGORIES, SPRINT } from "./fixtures/calendarData";
import {
  CalendarRoute,
  PROPOSE_URL,
  onlyChange,
} from "./fixtures/calendarRoute";
import type {
  CalendarProposal,
  CalendarResource,
} from "../layers/dms-ui/app/types/calendar.generated";
import {
  all,
  buttonLabelled,
  clickAt,
  fieldValue,
  mountCalendar,
  one,
  submitForm,
  useCalendarHarness,
} from "./fixtures/calendarHarness";

useCalendarHarness();

const RESOURCES: CalendarResource[] = [
  { id: "room-a", label: "Room A" },
  { id: "room-b", label: "Room B" },
];

const OPTIONS = {
  views: ["week" as const],
  resources: { items: RESOURCES },
  propose: { param: "plan", url: PROPOSE_URL },
  editing: {
    details: { container: "popover" as const },
    fields: [
      { id: "title" },
      { id: "categoryId" },
      { id: "resourceIds" },
      { id: "start" },
      { id: "end" },
      { id: "purpose", kind: "text" as const, label: "Purpose" },
    ],
  },
};

const PROPOSAL: CalendarProposal = {
  start: "2026-10-28T14:00:00+01:00",
  end: "2026-10-28T15:00:00+01:00",
  title: "Focus hour",
  categoryId: "eng",
  resourceIds: ["room-b"],
  data: { purpose: "Interview" },
  message: "Room B is free",
};

const route = (...proposals: CalendarProposal[]) => {
  const seen = new CalendarRoute({ events: [SPRINT], categories: CATEGORIES });
  for (const proposal of proposals) seen.willPropose(proposal);
  return seen;
};

const isPressed = (el: HTMLElement, field: string, option: string) =>
  one(el, `[data-form-field=${field}] [data-option=${option}]`).ariaPressed;

describe("a link to the page that carries the booking key", () => {
  it("opens the form of a new event on the proposal's slot, prefilled with its title, category, room and custom field; fails on a form that opens on today's slot or drops a prefilled value", async () => {
    const { el } = await mountCalendar(route(PROPOSAL), OPTIONS, {
      query: { plan: "next" },
    });
    expect(all(el, "[data-calendar-event-form]")).toHaveLength(1);
    expect(fieldValue(el, "title")).toBe("Focus hour");
    expect(fieldValue(el, "start", 0)).toBe("2026-10-28");
    expect(fieldValue(el, "start", 1)).toBe("14:00");
    expect(fieldValue(el, "end", 1)).toBe("15:00");
    expect(fieldValue(el, "purpose")).toBe("Interview");
    expect(isPressed(el, "categoryId", "eng")).toBe("true");
    expect(isPressed(el, "resourceIds", "room-b")).toBe("true");
    expect(isPressed(el, "resourceIds", "room-a")).toBe("false");
  });

  it("posts a create that carries what the proposal prefilled; fails on a save that loses the room, the host or the custom field", async () => {
    const seen = route(PROPOSAL);
    const { el } = await mountCalendar(seen, OPTIONS, {
      query: { plan: "next" },
    });
    await submitForm(el);
    expect(onlyChange(seen.lastPost)).toMatchObject({
      kind: "create",
      patch: {
        title: "Focus hour",
        start: "2026-10-28T14:00:00+01:00",
        end: "2026-10-28T15:00:00+01:00",
        categoryId: "eng",
        resourceIds: ["room-b"],
        data: { purpose: "Interview" },
      },
    });
  });

  it("reads the proposal route with the key's value and the calendar's zone; fails on a read that leaves the zone out or sends the key under another name", async () => {
    const seen = route(PROPOSAL);
    await mountCalendar(seen, OPTIONS, { query: { plan: "next" } });
    expect(seen.proposalReads).toEqual([
      { url: PROPOSE_URL, query: { plan: "next", tz: "Europe/Brussels" } },
    ]);
  });

  it("shows the days of the proposal, a week this calendar was not on; fails on a form opened while the grid stays on the week of today", async () => {
    const seen = route({
      ...PROPOSAL,
      start: "2026-11-12T10:00:00+01:00",
      end: "2026-11-12T11:00:00+01:00",
    });
    await mountCalendar(seen, OPTIONS, { query: { plan: "next" } });
    const { from, to } = seen.lastRead.query;
    expect(from && to && from <= "2026-11-12" && "2026-11-12" <= to).toBe(true);
  });

  it("tells the message of the proposal in a toast once the form is open; fails on a message that is dropped", async () => {
    const { toasts } = await mountCalendar(route(PROPOSAL), OPTIONS, {
      query: { plan: "next" },
    });
    expect(toasts).toMatchObject([{ title: "Room B is free", color: "info" }]);
  });
});

describe("the key of booking mode in the page's query", () => {
  it("leaves the query at once and the other keys stay; fails on a key left behind, which books again on a reload, or on a query that loses the calendar's own keys", async () => {
    const { query, replaced } = await mountCalendar(route(PROPOSAL), OPTIONS, {
      query: { plan: "next", "team.view": "week" },
    });
    expect(replaced).toEqual([{ "team.view": "week" }]);
    expect(query()).toEqual({ "team.view": "week" });
  });

  it("books again when the same link is followed once the first form is closed; fails on a block that reads the key on its first mount only", async () => {
    const other = { ...PROPOSAL, title: "Second hour" };
    const seen = route(PROPOSAL, other);
    const { el, followLink } = await mountCalendar(seen, OPTIONS, {
      query: { plan: "next" },
    });
    await clickAt(buttonLabelled(el, "dms.calendar.details.cancel"), {
      x: 0,
      y: 0,
    });
    expect(all(el, "[data-calendar-event-form]")).toHaveLength(0);
    await followLink({ plan: "next" });
    expect(seen.proposalReads).toHaveLength(2);
    expect(fieldValue(el, "title")).toBe("Second hour");
  });

  it("is not read when the page carries no key: fails on a block that reads the proposal route on every mount", async () => {
    const seen = route(PROPOSAL);
    const { el, replaced } = await mountCalendar(seen, OPTIONS);
    expect(seen.proposalReads).toHaveLength(0);
    expect(replaced).toEqual([]);
    expect(all(el, "[data-calendar-event-form]")).toHaveLength(0);
  });

  it("is ignored by a calendar without `propose`, and stays in the query; fails on a block that reads the route of an option it was not given", async () => {
    const seen = route(PROPOSAL);
    const { el, replaced } = await mountCalendar(
      seen,
      { ...OPTIONS, propose: undefined },
      { query: { plan: "next" } },
    );
    expect(seen.proposalReads).toHaveLength(0);
    expect(replaced).toEqual([]);
    expect(all(el, "[data-calendar-event-form]")).toHaveLength(0);
  });

  it("books nothing on a calendar that cannot create events; fails on a form that opens where the block cannot save", async () => {
    const seen = route(PROPOSAL);
    const { el, replaced } = await mountCalendar(
      seen,
      { ...OPTIONS, source: { saveUrl: undefined } },
      { query: { plan: "next" } },
    );
    expect(seen.proposalReads).toHaveLength(0);
    expect(replaced).toEqual([{}]);
    expect(all(el, "[data-calendar-event-form]")).toHaveLength(0);
  });
});

describe("a proposal that cannot be booked", () => {
  it("shows the message the route gave when it has none to propose, and opens nothing; fails on a block that hides the reason or opens a form", async () => {
    const seen = route();
    seen.willFailPropose("No room is free in the next two weeks.");
    const { el, toasts } = await mountCalendar(seen, OPTIONS, {
      query: { plan: "next" },
    });
    expect(toasts).toMatchObject([
      { title: "No room is free in the next two weeks.", color: "warning" },
    ]);
    expect(all(el, "[data-calendar-event-form]")).toHaveLength(0);
  });

  it("falls back to the block's own words when the read fails with no message; fails on a failure shown with no words at all", async () => {
    const seen = route();
    seen.willFailPropose();
    const { toasts } = await mountCalendar(seen, OPTIONS, {
      query: { plan: "next" },
    });
    expect(toasts).toMatchObject([
      { title: "dms.calendar.propose.failed", color: "error" },
    ]);
  });

  it.each([
    [
      "ends before it starts",
      "2026-10-28T14:00:00+01:00",
      "2026-10-28T13:00:00+01:00",
    ],
    [
      "ends where it starts",
      "2026-10-28T14:00:00+01:00",
      "2026-10-28T14:00:00+01:00",
    ],
    ["starts at no instant", "tomorrow", "2026-10-28T15:00:00+01:00"],
    ["is a day, not a time", "2026-10-28", "2026-10-29"],
  ])(
    "opens no form on a proposal that %s, and says it failed; fails on a form drawn on an empty or backward slot",
    async (_case, start, end) => {
      const { el, toasts } = await mountCalendar(
        route({ ...PROPOSAL, start, end }),
        OPTIONS,
        { query: { plan: "next" } },
      );
      expect(all(el, "[data-calendar-event-form]")).toHaveLength(0);
      expect(toasts).toMatchObject([
        { title: "dms.calendar.propose.failed", color: "error" },
      ]);
    },
  );

  it("opens no form on a proposal whose room is not a list of ids; fails on a form half filled from an answer of the wrong shape", async () => {
    const seen = route();
    seen.willProposeBody({
      start: "2026-10-28T14:00:00+01:00",
      end: "2026-10-28T15:00:00+01:00",
      resourceIds: "room-b",
    });
    const { el } = await mountCalendar(seen, OPTIONS, {
      query: { plan: "next" },
    });
    expect(all(el, "[data-calendar-event-form]")).toHaveLength(0);
  });
});
