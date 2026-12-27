import assert from "node:assert/strict";
import { mock, test } from "node:test";
import type { PeriodRequest } from "@antelopejs/interface-dms/period-request";
import { DashboardApiController } from "./dashboard";

const dashboard = new DashboardApiController();

/** What a route answers when the server's clock says `now`. */
function at<Answer>(now: string, read: () => Answer): Answer {
  mock.timers.enable({ apis: ["Date"], now: Date.parse(now) });
  try {
    return read();
  } finally {
    mock.timers.reset();
  }
}

/** The days a reader picked, as their browser sends them. */
function daysRequest(
  timeZone: string,
  preset: PeriodRequest["preset"],
  from: string,
  to: string,
): PeriodRequest {
  return {
    preset,
    range: { from: new Date(from), to: new Date(to) },
    comparison: "none",
    timeZone,
  };
}

const READERS = [
  {
    reader: "Brussels, 00:30 on July 15, last 7 days",
    now: "2026-07-14T22:30:00Z",
    period: daysRequest(
      "Europe/Brussels",
      "last-7-days",
      "2026-07-08T22:00:00Z",
      "2026-07-15T21:59:59.999Z",
    ),
    first: "2026-07-09",
    last: "2026-07-15",
    count: 7,
  },
  {
    reader: "Los Angeles, 19:00 on December 26, this month",
    now: "2026-12-27T03:00:00Z",
    period: daysRequest(
      "America/Los_Angeles",
      "this-month",
      "2026-12-01T08:00:00Z",
      "2027-01-01T07:59:59.999Z",
    ),
    first: "2026-12-01",
    last: "2026-12-26",
    count: 26,
  },
  {
    reader: "Auckland (UTC+13), 15:00 on December 27, yesterday",
    now: "2026-12-27T02:00:00Z",
    period: daysRequest(
      "Pacific/Auckland",
      "yesterday",
      "2026-12-25T11:00:00Z",
      "2026-12-26T10:59:59.999Z",
    ),
    first: "2026-12-26",
    last: "2026-12-26",
    count: 1,
  },
  {
    reader: "Auckland (UTC+13), 09:00 on December 27, last 24 hours",
    now: "2026-12-26T20:00:00Z",
    period: daysRequest(
      "Pacific/Auckland",
      "last-24h",
      "2026-12-25T20:00:00Z",
      "2026-12-26T20:00:00Z",
    ),
    first: "2026-12-27",
    last: "2026-12-27",
    count: 1,
  },
];

const TOKYO = "Asia/Tokyo";
const HOUR_MS = 3_600_000;

/** A window that ends now, as the browser sends it again each minute. */
function rollingRequest(
  preset: "last-hour" | "last-24h",
  now: string,
): PeriodRequest {
  const to = new Date(now);
  const hours = preset === "last-hour" ? 1 : 24;
  return {
    preset,
    range: { from: new Date(to.getTime() - hours * HOUR_MS), to },
    comparison: "none",
    timeZone: TOKYO,
  };
}

/** Instants of one day in Tokyo, which UTC cuts in two at 09:00. */
const TOKYO_DAY = [
  "2026-12-26T15:00:00Z",
  "2026-12-26T23:59:00Z",
  "2026-12-27T00:01:00Z",
  "2026-12-27T14:59:00Z",
];

/** Resolves when every case has run. */
export const settled = Promise.all([
  test("a short ranking starts the full one; fails when the limit cuts the products before they are ranked", () => {
    const ranked = (limit: string) =>
      dashboard
        .getTopProducts(
          limit,
          { preset: "this-month", comparison: "none" },
          undefined,
        )
        .items.map(({ title, value }) => ({ title, value }));
    assert.deepEqual(ranked("10"), ranked("25").slice(0, 10));
  }),
  ...READERS.map(({ reader, now, period, first, last, count }) =>
    test(`the sales cover the reader's days: ${reader}; fails when the days are those of UTC`, () => {
      const days = at(now, () =>
        dashboard.getSales(period).series[0].data.map(({ x }) => x),
      );
      assert.deepEqual(
        [days[0], days.at(-1), days.length],
        [first, last, count],
      );
    }),
  ),
  ...(["last-hour", "last-24h"] as const).map((preset) =>
    test(`the ${preset} figures hold through the reader's day; fails when they are drawn from the instant of the request`, () => {
      const answers = TOKYO_DAY.map((now) =>
        at(now, () => {
          const period = rollingRequest(preset, now);
          return {
            orders: dashboard.getKpi("orders", period),
            products: dashboard.getTopProducts("5", period, undefined),
          };
        }),
      );
      for (const answer of answers) assert.deepEqual(answer, answers[0]);
    }),
  ),
  ...["revenue", "orders", "customers", "sessions"].map((metric) =>
    test(`${metric} of the last hour stay under the last 24 hours; fails when an hour is given the figure of a day`, () => {
      const [now] = TOKYO_DAY;
      const read = (preset: "last-hour" | "last-24h") =>
        at(now, () => dashboard.getKpi(metric, rollingRequest(preset, now)));
      const [hour, day] = [read("last-hour").value, read("last-24h").value];
      assert.ok(hour <= day / 8, `${hour} in an hour, ${day} in 24`);
    }),
  ),
]);
