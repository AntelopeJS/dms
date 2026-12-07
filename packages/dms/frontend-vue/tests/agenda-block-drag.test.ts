// @vitest-environment jsdom
/**
 * Dragging an event of the FullAgenda block: what it posts to its `saveUrl`,
 * the Undo it offers, and how the route's answers (a conflict, a question)
 * are handled on the shared block save core.
 *
 * @packageDocumentation
 */
import { describe, expect, it } from "vitest";
import { CALENDARS, SPRINT, STANDUP } from "./fixtures/agendaData";
import { AgendaRoute, onlyChange } from "./fixtures/agendaRoute";
import type { AgendaSaveResponse } from "../layers/dms-ui/app/types/full-agenda-save.generated";
import {
  all,
  chipsOf,
  dragThrough,
  mountAgenda,
  one,
  pressToast,
  stubGridGeometry,
  toastOffering,
  useAgendaHarness,
  weekPoint,
} from "./fixtures/agendaHarness";

useAgendaHarness();

const route = (...events: Array<typeof SPRINT>) =>
  new AgendaRoute({ events, calendars: CALENDARS });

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

/** Drags the sprint planning chip from Monday 09:00 to Tuesday 11:00. */
async function dragSprint(el: HTMLElement): Promise<void> {
  stubGridGeometry(el);
  await dragThrough(
    one(el, "[data-agenda-occurrence=e1]"),
    weekPoint(0, 9 * 60 + 10),
    weekPoint(1, 11 * 60 + 10),
  );
}

describe("a drag", () => {
  it("posts one move with its patch, what it replaces and the revision the user saw; fails on a drag that posts nothing, two changes or no previous", async () => {
    const seen = route(SPRINT);
    const { el } = await mountAgenda(seen, {
      views: ["week"],
      conflicts: "detect",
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
    const { el, settle } = await mountAgenda(seen, { views: ["week"] });
    await dragSprint(el);
    expect(chipsOf(el, "Sprint planning")[0]?.textContent).toContain("11:00");
    held.resolve({});
    await settle();
    expect(chipsOf(el, "Sprint planning")[0]?.textContent).toContain("11:00");
  });

  it("offers Undo for a moment and posts the inverse move when it is pressed; fails on an Undo that is missing or repeats the move", async () => {
    const seen = route(SPRINT);
    const { el } = await mountAgenda(seen, { views: ["week"] });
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
    const { el } = await mountAgenda(seen, { views: ["week"] });
    stubGridGeometry(el);
    await dragThrough(
      one(el, "[data-agenda-occurrence=e1] [data-agenda-resize=end]"),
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
    const { el } = await mountAgenda(seen, {
      views: ["week"],
      conflicts: "detect",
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
    const { el, overlay } = await mountAgenda(seen, { views: ["week"] });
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
    const { el, toasts } = await mountAgenda(seen, { views: ["week"] });
    await dragSprint(el);
    expect(toasts.map((toast) => toast.description)).toContain(
      "A meeting ends by 21:00",
    );
    expect(chipsOf(el, "Sprint planning")[0]?.textContent).toContain("09:00");
  });

  it("puts the event back and sends nothing more when the user declines the question; fails on a block that writes anyway", async () => {
    const seen = route(SPRINT);
    seen.willAnswer({ confirm: { title: "Room A is double booked" } });
    const { el, overlay } = await mountAgenda(seen, { views: ["week"] });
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
      one(el, "[data-agenda-occurrence^=standup]"),
      weekPoint(0, 9 * 60 + 5),
      weekPoint(1, 11 * 60 + 5),
    );
  };

  it.each(["occurrence", "series"] as const)(
    "asks which part to change and posts the %s answered with the occurrence's day; fails on a scope that is never asked or never sent",
    async (scope) => {
      const seen = route(STANDUP);
      const { el, overlay } = await mountAgenda(
        seen,
        { views: ["week"], recurringEdit: "ask" },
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

  it("asks nothing when recurringEdit names the scope; fails on a block that asks anyway", async () => {
    const seen = route(STANDUP);
    const { el, overlay } = await mountAgenda(
      seen,
      { views: ["week"], recurringEdit: "series" },
      { query: { "team.date": "2026-10-26" } },
    );
    await dragStandup(el);
    expect(overlay.modals).toBe(0);
    expect(onlyChange(seen.lastPost)).toMatchObject({ scope: "series" });
  });
});

/** Drags the standup of Monday to Tuesday 10:00, then, before the route answers, to Wednesday 14:00. */
async function dragStandupTwice(
  seen: AgendaRoute,
  answer: PromiseWithResolvers<AgendaSaveResponse>,
) {
  seen.willAnswer(answer.promise);
  const mounted = await mountAgenda(seen, {
    views: ["week"],
    recurringEdit: "occurrence",
  });
  stubGridGeometry(mounted.el);
  await dragThrough(
    one(mounted.el, "[data-agenda-occurrence^=standup]"),
    weekPoint(0, 9 * 60 + 5),
    weekPoint(1, 10 * 60 + 5),
  );
  stubGridGeometry(mounted.el);
  await dragThrough(
    one(mounted.el, "[data-agenda-occurrence^=standup]"),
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
    const { el, settle } = await mountAgenda(seen, {
      views: ["week"],
      conflicts: "detect",
    });
    await dragSprint(el);
    stubGridGeometry(el);
    await dragThrough(
      one(el, "[data-agenda-occurrence=e1]"),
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
    const SERIES_AFTER_DETACH = {
      ...STANDUP,
      recurrence: { ...STANDUP.recurrence, exceptions: [DETACHED_DAY] },
      revision: "s2",
    };

    it("moves the new event the route answered for that day, not the made-up id of the drawn one; fails on a change sent to the id standup@2026-10-26", async () => {
      const answer = Promise.withResolvers<AgendaSaveResponse>();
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
      const answer = Promise.withResolvers<AgendaSaveResponse>();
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

describe("an agenda without a saveUrl", () => {
  it("lets nothing be moved, resized, created or edited; fails on a block that draws the handles or opens the form anyway", async () => {
    const seen = route(SPRINT);
    const { el, settle } = await mountAgenda(seen, {
      views: ["week"],
      saveUrl: undefined,
    });
    stubGridGeometry(el);
    expect(all(el, "[data-agenda-resize]")).toHaveLength(0);
    expect(all(el, "[data-agenda-create]")).toHaveLength(0);
    await dragThrough(
      one(el, "[data-agenda-occurrence=e1]"),
      weekPoint(0, 9 * 60 + 10),
      weekPoint(1, 11 * 60 + 10),
    );
    one(el, "[data-agenda-grid-body]").dispatchEvent(
      new MouseEvent("click", { bubbles: true, clientX: 270, clientY: 730 }),
    );
    await settle();
    expect(seen.posts).toHaveLength(0);
    expect(all(el, "[data-agenda-event-form]")).toHaveLength(0);
    one(el, "[data-agenda-occurrence=e1]").click();
    await settle();
    expect(all(el, "[data-agenda-details-edit]")).toHaveLength(0);
  });
});
