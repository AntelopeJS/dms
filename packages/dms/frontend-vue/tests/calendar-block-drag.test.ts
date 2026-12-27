// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { CATEGORIES, SPRINT, STANDUP } from "./fixtures/calendarData";
import { CalendarRoute, onlyChange } from "./fixtures/calendarRoute";
import type {
  CalendarEvent,
  CalendarSaveResponse,
} from "../layers/dms-ui/app/types/calendar.generated";
import {
  all,
  chipsOf,
  clickAt,
  dragThrough,
  mountCalendar,
  one,
  onePress,
  pointerAt,
  pressToast,
  settle,
  stubGridGeometry,
  toastOffering,
  useCalendarHarness,
  weekPoint,
} from "./fixtures/calendarHarness";

useCalendarHarness();

const route = (...events: Array<typeof SPRINT>) =>
  new CalendarRoute({ events, categories: CATEGORIES });

const MOVED = {
  start: "2026-10-27T11:00:00+01:00",
  end: "2026-10-27T12:00:00+01:00",
  allDay: false,
};
const ORIGINAL = {
  start: "2026-10-26T09:00:00+01:00",
  end: "2026-10-26T10:00:00+01:00",
  allDay: false,
};

async function dragSprint(el: HTMLElement): Promise<void> {
  stubGridGeometry(el);
  await dragThrough(
    one(el, "[data-calendar-occurrence=e1]"),
    weekPoint(0, 9 * 60 + 10),
    weekPoint(1, 11 * 60 + 10),
  );
}

describe("a drag", () => {
  it("posts one move with its patch, what it replaces and the revision the user saw; fails on a drag that posts nothing, two changes or no previous", async () => {
    const seen = route(SPRINT);
    const { el } = await mountCalendar(seen, {
      views: ["week"],
      saving: { conflicts: "detect" },
    });
    await dragSprint(el);
    expect(seen.posts).toHaveLength(1);
    expect(seen.lastPost).toMatchObject({
      conflicts: "detect",
      from: "2026-10-26",
      to: "2026-11-01",
      view: "week",
    });
    expect(onlyChange(seen.lastPost)).toEqual({
      kind: "move",
      id: "e1",
      patch: MOVED,
      previous: ORIGINAL,
      revision: "r1",
    });
  });

  it("draws the event at its new time before the route answers; fails on a block that waits for the answer", async () => {
    const held = Promise.withResolvers<Record<string, never>>();
    const seen = route(SPRINT);
    seen.willAnswer(held.promise);
    const { el, settle } = await mountCalendar(seen, { views: ["week"] });
    await dragSprint(el);
    expect(chipsOf(el, "Sprint planning")[0]?.textContent).toContain("11:00");
    held.resolve({});
    await settle();
    expect(chipsOf(el, "Sprint planning")[0]?.textContent).toContain("11:00");
  });

  it("offers Undo for a moment and posts the inverse move when it is pressed; fails on an Undo that is missing or repeats the move", async () => {
    const seen = route(SPRINT);
    const { el } = await mountCalendar(seen, { views: ["week"] });
    await dragSprint(el);
    const saved = toastOffering("dms.block_save.undo");
    expect(saved.title).toBe('dms.block_save.saved_toast {"count":1}');
    await pressToast(saved, "dms.block_save.undo");
    expect(seen.posts).toHaveLength(2);
    expect(onlyChange(seen.lastPost)).toMatchObject({
      kind: "move",
      id: "e1",
      patch: ORIGINAL,
      previous: MOVED,
    });
  });

  it("posts a resize when the end handle is dragged: the end moves, the start stays; fails on a resize sent as a move or one that moves the start", async () => {
    const seen = route(SPRINT);
    const { el } = await mountCalendar(seen, { views: ["week"] });
    stubGridGeometry(el);
    await dragThrough(
      one(el, "[data-calendar-occurrence=e1] [data-calendar-resize=end]"),
      weekPoint(0, 9 * 60 + 58),
      weekPoint(0, 12 * 60),
    );
    expect(onlyChange(seen.lastPost)).toMatchObject({
      kind: "resize",
      id: "e1",
      patch: { ...ORIGINAL, end: "2026-10-26T12:00:00+01:00" },
      previous: ORIGINAL,
    });
  });
});

describe("a drag cancelled with Escape", () => {
  const RELEASED_AT = weekPoint(0, 14 * 60 + 10);

  async function cancelDrag(el: HTMLElement): Promise<void> {
    stubGridGeometry(el);
    const from = weekPoint(0, 9 * 60 + 10);
    one(el, "[data-calendar-occurrence=e1]").dispatchEvent(
      pointerAt("pointerdown", from),
    );
    window.dispatchEvent(pointerAt("pointermove", RELEASED_AT));
    await settle();
    onePress("Escape");
    await settle();
  }

  it.each([
    { over: "the grid", selector: "[role=gridcell][data-calendar-day]" },
    { over: "the event", selector: "[data-calendar-occurrence=e1]" },
  ])(
    "opens nothing when the button is released over $over, and the next click opens again (fails when the click of the release is let through, or when every later click is lost)",
    async ({ selector }) => {
      const seen = route(SPRINT);
      const { el } = await mountCalendar(seen, {
        views: ["week"],
        editing: { details: { container: "popover" } },
      });
      await cancelDrag(el);
      window.dispatchEvent(pointerAt("pointerup", RELEASED_AT, 0));
      await clickAt(one(el, selector), RELEASED_AT);
      expect(all(el, "[data-calendar-details]")).toHaveLength(0);
      expect(seen.posts).toHaveLength(0);
      await clickAt(one(el, selector), RELEASED_AT);
      expect(all(el, "[data-calendar-details]")).toHaveLength(1);
    },
  );

  it("leaves the next press its click when the release never reached the page (fails when the trap outlives the cancelled press)", async () => {
    const { el } = await mountCalendar(route(SPRINT), {
      views: ["week"],
      editing: { details: { container: "popover" } },
    });
    await cancelDrag(el);
    const chip = one(el, "[data-calendar-occurrence=e1]");
    chip.dispatchEvent(pointerAt("pointerdown", RELEASED_AT));
    window.dispatchEvent(pointerAt("pointerup", RELEASED_AT, 0));
    await clickAt(chip, RELEASED_AT);
    expect(all(el, "[data-calendar-details]")).toHaveLength(1);
  });
});

describe("the route's answers to a drag", () => {
  it("offers Overwrite on a conflict and sends the change again over the stored event with overwrite; fails on a conflict that is dropped or resent without the stored revision", async () => {
    const seen = route(SPRINT);
    seen.willAnswer({
      conflicts: [
        {
          index: 0,
          current: {
            ...SPRINT,
            start: "2026-10-26T08:00:00+01:00",
            revision: "r2",
          },
        },
      ],
    });
    const { el } = await mountCalendar(seen, {
      views: ["week"],
      saving: { conflicts: "detect" },
    });
    await dragSprint(el);
    const conflict = toastOffering("dms.block_save.overwrite");
    expect(conflict.title).toContain("conflict_title");
    await pressToast(conflict, "dms.block_save.overwrite");
    expect(seen.posts).toHaveLength(2);
    expect(seen.lastPost.overwrite).toBe(true);
    expect(onlyChange(seen.lastPost)).toMatchObject({
      kind: "move",
      id: "e1",
      patch: MOVED,
      revision: "r2",
      previous: { start: "2026-10-26T08:00:00+01:00" },
    });
  });

  it("asks the route's question, then sends the same change again with force when the user accepts; fails on a question that is never asked or a resend without force", async () => {
    const seen = route(SPRINT);
    seen.willAnswer({ confirm: { title: "Room A is double booked" } });
    const { el, overlay } = await mountCalendar(seen, { views: ["week"] });
    await dragSprint(el);
    expect(overlay.confirms.map((question) => question.title)).toEqual([
      "Room A is double booked",
    ]);
    expect(seen.posts).toHaveLength(2);
    expect(seen.lastPost.force).toBe(true);
    expect(onlyChange(seen.lastPost)).toMatchObject({
      kind: "move",
      patch: MOVED,
    });
  });

  it("shows the refusal of a drag in a toast even when it names a field, and puts the event back; fails on a refusal left to a form that is not open", async () => {
    const seen = route(SPRINT);
    seen.willAnswer({
      errors: [
        {
          index: 0,
          message: "A meeting ends by 21:00",
          field: "end",
          retryable: false,
        },
      ],
    });
    const { el, toasts } = await mountCalendar(seen, { views: ["week"] });
    await dragSprint(el);
    expect(toasts.map((toast) => toast.description)).toContain(
      "A meeting ends by 21:00",
    );
    expect(chipsOf(el, "Sprint planning")[0]?.textContent).toContain("09:00");
  });

  it("puts the event back and sends nothing more when the user declines the question; fails on a block that writes anyway", async () => {
    const seen = route(SPRINT);
    seen.willAnswer({ confirm: { title: "Room A is double booked" } });
    const { el, overlay } = await mountCalendar(seen, { views: ["week"] });
    overlay.confirmAnswer = false;
    await dragSprint(el);
    expect(seen.posts).toHaveLength(1);
    expect(chipsOf(el, "Sprint planning")[0]?.textContent).toContain("09:00");
  });
});

describe("a drag of an occurrence of a recurring event", () => {
  const dragStandup = async (el: HTMLElement) => {
    stubGridGeometry(el);
    await dragThrough(
      one(el, "[data-calendar-occurrence^=standup]"),
      weekPoint(0, 9 * 60 + 5),
      weekPoint(1, 11 * 60 + 5),
    );
  };

  it.each(["occurrence", "series"] as const)(
    "asks which part to change and posts the %s answered with the occurrence's day; fails on a scope that is never asked or never sent",
    async (scope) => {
      const seen = route(STANDUP);
      const { el, overlay } = await mountCalendar(
        seen,
        { views: ["week"], recurrence: { edit: "ask" } },
        { query: { "team.date": "2026-10-26" } },
      );
      overlay.scopeAnswer = scope;
      await dragStandup(el);
      expect(overlay.modals).toBe(1);
      expect(onlyChange(seen.lastPost)).toMatchObject({
        kind: "move",
        id: "standup",
        occurrence: "2026-10-26",
        scope,
      });
    },
  );

  it("asks nothing when recurrence.edit names the scope; fails on a block that asks anyway", async () => {
    const seen = route(STANDUP);
    const { el, overlay } = await mountCalendar(
      seen,
      { views: ["week"], recurrence: { edit: "series" } },
      { query: { "team.date": "2026-10-26" } },
    );
    await dragStandup(el);
    expect(overlay.modals).toBe(0);
    expect(onlyChange(seen.lastPost)).toMatchObject({ scope: "series" });
  });
});

async function dragStandupTwice(
  seen: CalendarRoute,
  answer: PromiseWithResolvers<CalendarSaveResponse>,
) {
  seen.willAnswer(answer.promise);
  const mounted = await mountCalendar(seen, {
    views: ["week"],
    recurrence: { edit: "occurrence" },
  });
  stubGridGeometry(mounted.el);
  await dragThrough(
    one(mounted.el, "[data-calendar-occurrence^=standup]"),
    weekPoint(0, 9 * 60 + 5),
    weekPoint(1, 10 * 60 + 5),
  );
  stubGridGeometry(mounted.el);
  await dragThrough(
    one(mounted.el, "[data-calendar-occurrence^=standup]"),
    weekPoint(1, 10 * 60 + 5),
    weekPoint(2, 14 * 60 + 5),
  );
  expect(seen.posts).toHaveLength(1);
  return mounted;
}

describe("a second drag while the first change of the same event is written", () => {
  it("sends the second change with the revision the first write answered; fails on a change that keeps the revision the user first saw", async () => {
    const answer = Promise.withResolvers<{ events: Array<typeof SPRINT> }>();
    const seen = route(SPRINT);
    seen.willAnswer(answer.promise);
    const { el, settle } = await mountCalendar(seen, {
      views: ["week"],
      saving: { conflicts: "detect" },
    });
    await dragSprint(el);
    stubGridGeometry(el);
    await dragThrough(
      one(el, "[data-calendar-occurrence=e1]"),
      weekPoint(1, 11 * 60 + 10),
      weekPoint(2, 13 * 60 + 10),
    );
    expect(seen.posts).toHaveLength(1);
    answer.resolve({ events: [{ ...SPRINT, ...MOVED, revision: "r2" }] });
    await settle();
    expect(seen.posts).toHaveLength(2);
    expect(onlyChange(seen.lastPost)).toMatchObject({
      kind: "move",
      id: "e1",
      patch: { start: "2026-10-28T13:00:00+01:00" },
      revision: "r2",
    });
  });

  describe("of an occurrence of a recurring event", () => {
    const DETACHED_DAY = "2026-10-26";
    const SERIES_AFTER_DETACH: CalendarEvent = {
      ...STANDUP,
      recurrence: {
        frequency: "weekly",
        timeZone: "Europe/Brussels",
        exceptions: [DETACHED_DAY],
      },
      revision: "s2",
    };

    it("moves the new event the route answered for that day, not the made-up id of the drawn one; fails on a change sent to the id standup@2026-10-26", async () => {
      const answer = Promise.withResolvers<CalendarSaveResponse>();
      const seen = route(STANDUP);
      const { settle } = await dragStandupTwice(seen, answer);
      answer.resolve({
        events: [
          SERIES_AFTER_DETACH,
          {
            id: "standup-new-1",
            title: "Standup",
            start: "2026-10-27T10:00:00+01:00",
            end: "2026-10-27T10:15:00+01:00",
            revision: "1",
          },
        ],
      });
      await settle();
      expect(seen.posts).toHaveLength(2);
      const change = onlyChange(seen.lastPost);
      expect(change).toMatchObject({
        kind: "move",
        id: "standup-new-1",
        revision: "1",
        patch: { start: "2026-10-28T14:00:00+01:00" },
      });
      expect(change.occurrence).toBeUndefined();
      expect(change.scope).toBeUndefined();
    });

    it("sends it again as a change of that day when the answer names no new event: the series, the day, its scope, both patches in one; fails on an id of the drawn event or a patch of the second drag alone", async () => {
      const answer = Promise.withResolvers<CalendarSaveResponse>();
      const seen = route(STANDUP);
      const { settle } = await dragStandupTwice(seen, answer);
      answer.resolve({ events: [SERIES_AFTER_DETACH] });
      await settle();
      expect(seen.posts).toHaveLength(2);
      expect(onlyChange(seen.lastPost)).toMatchObject({
        id: "standup",
        occurrence: DETACHED_DAY,
        scope: "occurrence",
        patch: {
          start: "2026-10-28T14:00:00+01:00",
          end: "2026-10-28T14:15:00+01:00",
        },
        revision: "s2",
      });
    });
  });
});

describe("a calendar for a role without the edit grant", () => {
  it("is read-only when the server withholds the source.saveUrl: nothing is moved, resized, created or edited; fails on a block that draws the handles or opens the form without a saveUrl", async () => {
    const seen = route(SPRINT);
    const { el, settle } = await mountCalendar(seen, {
      views: ["week"],
      source: { saveUrl: undefined },
    });
    stubGridGeometry(el);
    expect(all(el, "[data-calendar-resize]")).toHaveLength(0);
    expect(all(el, "[data-calendar-create]")).toHaveLength(0);
    await dragThrough(
      one(el, "[data-calendar-occurrence=e1]"),
      weekPoint(0, 9 * 60 + 10),
      weekPoint(1, 11 * 60 + 10),
    );
    one(el, "[data-calendar-grid-body]").dispatchEvent(
      new MouseEvent("click", { bubbles: true, clientX: 270, clientY: 730 }),
    );
    await settle();
    expect(seen.posts).toHaveLength(0);
    expect(all(el, "[data-calendar-event-form]")).toHaveLength(0);
    one(el, "[data-calendar-occurrence=e1]").click();
    await settle();
    expect(all(el, "[data-calendar-details-edit]")).toHaveLength(0);
  });
});

describe("a drag of a whole series on the day the clocks change", () => {
  it("draws the other days with the wall-clock length of the day dropped; fails on a length carried in elapsed time", async () => {
    const seen = route({
      id: "night",
      title: "Night shift",
      start: "2026-10-19T01:00:00+02:00",
      end: "2026-10-19T05:00:00+02:00",
      recurrence: { frequency: "daily", timeZone: "Europe/Brussels" },
    });
    const { el } = await mountCalendar(
      seen,
      { views: ["week"], recurrence: { edit: "series" } },
      { query: { "team.date": "2026-10-25" } },
    );
    stubGridGeometry(el);
    await dragThrough(
      one(el, "[data-calendar-occurrence='night@2026-10-25']"),
      weekPoint(6, 60 + 10),
      weekPoint(6, 10),
    );
    expect(onlyChange(seen.lastPost)).toMatchObject({
      scope: "series",
      patch: {
        start: "2026-10-25T00:00:00+02:00",
        end: "2026-10-25T04:00:00+01:00",
      },
    });
    const monday = one(el, "[data-calendar-occurrence='night@2026-10-19']");
    expect(monday.textContent).toContain("00:00 – 04:00");
  });
});
