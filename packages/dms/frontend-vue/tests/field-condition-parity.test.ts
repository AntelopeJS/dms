// @vitest-environment jsdom
import { IncomingMessage, ServerResponse } from "node:http";
import { Socket } from "node:net";
import { HTTPResult, type RequestContext } from "@antelopejs/interface-api";
import type {
  Parameters as DataParameters,
  Validation,
} from "@antelopejs/interface-data-api/components";
import { StringType } from "@antelopejs/interface-dms/base/data-types/default/numbers";
import type { FieldCondition } from "@antelopejs/interface-dms/base/form-types";
import { withColumnConditions } from "@antelopejs/interface-dms/base/table-view/internal/column-conditions";
import { getTableViewMetaFor } from "@antelopejs/interface-dms/base/table-view/internal/meta";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { withConditionFields } from "../layers/dms-ui/app/composables/form/useForm";
import { SPRINT } from "./fixtures/calendarData";
import {
  mountCalendar,
  one,
  onePress,
  settle,
  useCalendarHarness,
} from "./fixtures/calendarHarness";
import { ACTION_URL, CalendarRoute } from "./fixtures/calendarRoute";

type Values = Parameters<typeof withConditionFields>[1];

interface ConditionCase {
  title: string;
  condition: FieldCondition;
  holds: Values[];
  fails: Values[];
}

const NOON = "2026-06-01T12:00:00.000Z";
const EMPTY = [
  {},
  { x: undefined },
  { x: null },
  { x: "" },
  { x: "  " },
  { x: "<p></p>" },
  { x: Number.NaN },
  { x: [] },
  { x: { street: "", city: null } },
  { x: { start: undefined, end: undefined } },
];
const FILLED = [
  { x: 0 },
  { x: false },
  { x: "a" },
  { x: "<p>a</p>" },
  { x: ["a"] },
  { x: { street: "", city: "Liège" } },
  { x: new Date(NOON) },
];
const NOT_COMPARABLE = [
  ...EMPTY,
  { x: "200000" },
  { x: true },
  { x: [200000] },
];

const CASES: ConditionCase[] = [
  {
    title: "in: a listed value, null being a field without a value",
    condition: { field: "x", in: ["lost", null, false] },
    holds: [{ x: "lost" }, { x: false }, { x: null }, {}],
    fails: [{ x: "won" }, { x: "" }, { x: 0 }],
  },
  {
    title: "greater: an amount in cents above the bound, not on it",
    condition: { field: "x", greater: 100000 },
    holds: [{ x: 100001 }],
    fails: [{ x: 100000 }, { x: 99999 }, ...NOT_COMPARABLE],
  },
  {
    title: "atLeast: an amount in cents on the bound or above",
    condition: { field: "x", atLeast: 100000 },
    holds: [{ x: 100000 }, { x: 100001 }],
    fails: [{ x: 99999 }, ...NOT_COMPARABLE],
  },
  {
    title: "less: an amount below the bound, not on it, nor an empty one as 0",
    condition: { field: "x", less: 0.5 },
    holds: [{ x: 0.49 }, { x: 0 }, { x: -3 }],
    fails: [{ x: 0.5 }, { x: 0.51 }, ...NOT_COMPARABLE],
  },
  {
    title: "atMost: an amount on the bound or below, nor an empty one as 0",
    condition: { field: "x", atMost: 0 },
    holds: [{ x: 0 }, { x: -0.01 }],
    fails: [{ x: 0.01 }, ...NOT_COMPARABLE],
  },
  {
    title: "greater than a day: from the next day on",
    condition: { field: "x", greater: "2026-06-01" },
    holds: [{ x: "2026-06-02" }, { x: new Date("2026-06-02T00:00:00Z") }],
    fails: [
      { x: "2026-06-01" },
      { x: new Date("2026-06-01T23:59:59.999Z") },
      { x: 1.8e12 },
      ...NOT_COMPARABLE,
    ],
  },
  {
    title: "atLeast a day: from its first instant on",
    condition: { field: "x", atLeast: "2026-06-01" },
    holds: [
      { x: "2026-06-01" },
      { x: new Date("2026-06-01T00:00:00Z") },
      { x: "2026-06-01T00:30:00+02:00" },
    ],
    fails: [{ x: new Date("2026-05-31T23:59:59.999Z") }, ...NOT_COMPARABLE],
  },
  {
    title: "less than a day: before its first instant",
    condition: { field: "x", less: "2026-06-01" },
    holds: [{ x: "2026-05-31" }, { x: new Date("2026-05-31T23:59:59.999Z") }],
    fails: [{ x: "2026-06-01" }, { x: new Date(NOON) }, ...NOT_COMPARABLE],
  },
  {
    title: "atMost a day: up to its last instant",
    condition: { field: "x", atMost: "2026-06-01" },
    holds: [
      { x: "2026-06-01" },
      { x: new Date("2026-06-01T23:59:59.999Z") },
      { x: "2026-06-01T23:59:59" },
    ],
    fails: [{ x: "2026-06-02" }, ...NOT_COMPARABLE],
  },
  {
    title: "atLeast an instant, whatever the zone it is written in",
    condition: { field: "x", atLeast: new Date(NOON) },
    holds: [
      { x: new Date(NOON) },
      { x: "2026-06-01T14:00:00+02:00" },
      { x: "2026-06-01T12:00:00" },
    ],
    fails: [
      { x: new Date("2026-06-01T11:59:59.999Z") },
      { x: "2026-06-01T13:59:59+02:00" },
      { x: "2026-06-01" },
      ...NOT_COMPARABLE,
    ],
  },
  {
    title: "empty",
    condition: { field: "x", empty: true },
    holds: EMPTY,
    fails: FILLED,
  },
  {
    title: "filled",
    condition: { field: "x", filled: true },
    holds: FILLED,
    fails: EMPTY,
  },
  {
    title: "a field named as a member of Object.prototype, which the row lacks",
    condition: { field: "constructor", empty: true },
    holds: [{}],
    fails: [{ constructor: "Atlas" }],
  },
  {
    title: "not around a comparison: true while the field is empty",
    condition: { not: { field: "x", greater: 10 } },
    holds: [{ x: 10 }, { x: null }, {}],
    fails: [{ x: 11 }],
  },
  {
    title: "all, any and not, nested",
    condition: {
      all: [
        { field: "amount", atLeast: 1000 },
        {
          any: [
            { field: "stage", in: ["won"] },
            { not: { any: [{ field: "owner", filled: true }] } },
          ],
        },
      ],
    },
    holds: [
      { amount: 1000, stage: "won", owner: "Ada" },
      { amount: 1000, stage: "lead" },
    ],
    fails: [
      { amount: 999, stage: "won" },
      { amount: 1000, stage: "lead", owner: "Ada" },
      { stage: "won" },
    ],
  },
];

const served = <Value>(value: Value): Value =>
  z.custom<Value>().parse(JSON.parse(JSON.stringify(value)));

const formShows = (condition: FieldCondition, values: Values): boolean =>
  !withConditionFields(
    [{ id: "target", visibleWhen: served(condition) }],
    served(values),
    {},
  ).hidden.has("target");

const HOUR = 3_600_000;
const FIRST_EVENT = Date.parse("2026-10-26T01:00:00Z");
const hourAfter = (hours: number): string =>
  new Date(FIRST_EVENT + hours * HOUR).toISOString();

async function calendarOffers(
  condition: FieldCondition,
  rows: Values[],
): Promise<boolean[]> {
  const route = new CalendarRoute({
    events: rows.map((values, index) => ({
      ...SPRINT,
      id: `e${index}`,
      start: hourAfter(index),
      end: hourAfter(index + 1),
      data: z.record(z.string(), z.json()).parse(served(values)),
    })),
  });
  const { el } = await mountCalendar(route, {
    views: ["week"],
    eventActions: [
      {
        id: "check-in",
        label: "Check in",
        shortcut: "I",
        visibleWhen: served(condition),
        target: {
          type: "api",
          url: `${ACTION_URL}?id={{row.id}}`,
          method: "POST",
          successMessage: "Checked in",
        },
      },
    ],
  });
  for (const index of rows.keys()) {
    one(el, `[data-calendar-occurrence=e${index}]`).focus();
    onePress("I", undefined, { shiftKey: true });
    await settle();
  }
  const called = route.actionCalls.map(({ url }) => url);
  return rows.map((_, index) => called.includes(`${ACTION_URL}?id=e${index}`));
}

function unreadContext(): RequestContext {
  const rawRequest = new IncomingMessage(new Socket());
  return {
    rawRequest,
    rawResponse: new ServerResponse(rawRequest),
    url: new URL("http://localhost/"),
    routeParameters: {},
    response: new HTTPResult(),
  };
}

async function routeWrites(
  condition: FieldCondition,
  values: Values,
): Promise<boolean> {
  class DealController {
    readonly location = "/api/deals";
  }
  const controller = new DealController();
  getTableViewMetaFor(controller).setColumn("target", {
    name: "Target",
    type: new StringType(),
    visibleWhen: condition,
  });
  const written: Validation.WrittenBody[] = [];
  const route = withColumnConditions(
    {
      func: async (
        _context: RequestContext,
        _params: DataParameters.NewParameters,
        body: Validation.WrittenBody,
      ) => {
        written.push(body);
      },
      args: [],
      method: "post",
    },
    "new",
  );
  const body = { ...values, target: "sent" };
  await route.func.call(controller, unreadContext(), {}, body);
  return written.some((saved) => Object.hasOwn(saved, "target"));
}

describe("a condition answers the same in the form, the table route and the calendar", () => {
  useCalendarHarness();
  beforeAll(() => vi.stubEnv("TZ", "Asia/Tokyo"));
  afterAll(() => vi.unstubAllEnvs());

  it.each(CASES)(
    "$title (fails when one side reads a value another way)",
    async ({ condition, holds, fails }) => {
      const rows = [...holds, ...fails];
      const offered = await calendarOffers(condition, rows);
      const readings = await Promise.all(
        rows.map(async (values, index) => ({
          values,
          form: formShows(condition, values),
          route: await routeWrites(condition, values),
          calendar: offered[index],
        })),
      );
      const all = (answer: boolean) => (values: Values) => ({
        values,
        form: answer,
        route: answer,
        calendar: answer,
      });
      expect(readings).toEqual([
        ...holds.map(all(true)),
        ...fails.map(all(false)),
      ]);
    },
  );
});
