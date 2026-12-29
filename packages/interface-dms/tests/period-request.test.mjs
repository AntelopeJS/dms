import assert from "node:assert/strict";
import test from "node:test";
import { Controller, Get, IsHTTPResult } from "@antelopejs/interface-api";
import { Period, readPeriodRequest } from "../dist/period-request.js";
import { serveRoute } from "./helpers/serve-route.mjs";

const BAD_REQUEST = 400;

/**
 * @param {Record<string, string>} query
 * @param {string} [cookie]
 */
function read(query, cookie) {
  return readPeriodRequest({
    url: new URL(`/kpi?${new URLSearchParams(query)}`, "http://localhost"),
    rawRequest: { headers: { cookie } },
  });
}

/** @param {Record<string, string>} query */
function refusal(query) {
  try {
    read(query);
  } catch (error) {
    if (IsHTTPResult(error)) return error;
    throw error;
  }
  throw new Error(`The period ${JSON.stringify(query)} was accepted`);
}

/** @param {{ from: Date, to: Date } | undefined} window */
const iso = (window) =>
  window && [window.from.toISOString(), window.to.toISOString()];

await test("reads the window and the previous month a this-month selector sends, its last millisecond included (fails a reader that drops the month's end or shifts it by a zone)", () => {
  const period = read({
    from: "2026-01-31T23:00:00.000Z",
    to: "2026-02-28T22:59:59.999Z",
    compareFrom: "2025-12-31T23:00:00.000Z",
    compareTo: "2026-01-31T22:59:59.999Z",
    preset: "this-month",
    comparison: "previous-period",
  });

  assert.equal(period.preset, "this-month");
  assert.equal(period.comparison, "previous-period");
  assert.deepEqual(iso(period.range), [
    "2026-01-31T23:00:00.000Z",
    "2026-02-28T22:59:59.999Z",
  ]);
  assert.deepEqual(iso(period.compare), [
    "2025-12-31T23:00:00.000Z",
    "2026-01-31T22:59:59.999Z",
  ]);
});

await test("keeps a week across the spring daylight saving change as the instants sent, 23 hours short (fails a reader that rebuilds days from the window's length)", () => {
  const period = read({
    from: "2026-03-22T23:00:00.000Z",
    to: "2026-03-29T21:59:59.999Z",
    preset: "last-7-days",
    comparison: "none",
  });

  assert.deepEqual(iso(period.range), [
    "2026-03-22T23:00:00.000Z",
    "2026-03-29T21:59:59.999Z",
  ]);
  assert.equal(period.compare, undefined);
});

await test("reads a custom range written with an offset as the same instant (fails a reader that drops the offset)", () => {
  const period = read({
    from: "2026-10-01T00:00:00+02:00",
    to: "2026-10-15T23:59:59.999+02:00",
    compareFrom: "2026-09-01T00:00+02:00",
    compareTo: "2026-09-15T23:59:59.999+02:00",
    preset: "custom",
    comparison: "custom",
  });

  assert.deepEqual(iso(period.range), [
    "2026-09-30T22:00:00.000Z",
    "2026-10-15T21:59:59.999Z",
  ]);
  assert.equal(period.comparison, "custom");
  assert.deepEqual(iso(period.compare)?.[0], "2026-08-31T22:00:00.000Z");
});

await test("reads a one-instant window, its bounds equal", () => {
  const at = "2026-10-01T12:00:00.000Z";
  assert.deepEqual(iso(read({ from: at, to: at }).range), [at, at]);
});

await test("reads `all` with a comparison as no window and no comparison, as the card shows it (fails a reader that trusts the `comparison` name alone)", () => {
  const period = read({ preset: "all", comparison: "previous-period" });

  assert.deepEqual(period, { preset: "all", comparison: "none" });
});

await test("reads a request without a period as `all` with no comparison", () => {
  assert.deepEqual(read({}), { comparison: "none" });
});

await test("calls a window sent without its comparison name custom", () => {
  const period = read({
    from: "2026-10-01T00:00:00.000Z",
    to: "2026-10-31T23:59:59.999Z",
    compareFrom: "2026-09-01T00:00:00.000Z",
    compareTo: "2026-09-30T23:59:59.999Z",
  });

  assert.equal(period.comparison, "custom");
});

const PRESETS =
  "last-hour, last-24h, today, yesterday, last-7-days, last-30-days, last-90-days, this-month, last-month, this-quarter, last-quarter, ytd, last-year, all, custom";

/** @type {Array<[Record<string, string>, string, Record<string, string>?]>} */
const MALFORMED = [
  [
    { from: "yesterday", to: "2026-10-31T23:59:59.999Z" },
    "not_an_instant",
    { name: "from", text: "yesterday" },
  ],
  [
    { from: "2026-10-01", to: "2026-10-31T23:59:59.999Z" },
    "not_an_instant",
    { name: "from", text: "2026-10-01" },
  ],
  [
    { from: "2026-02-01T00:00:00.000Z", to: "2026-02-30T00:00:00.000Z" },
    "not_an_instant",
    { name: "to", text: "2026-02-30T00:00:00.000Z" },
  ],
  [
    { from: "2026-10-01T00:00:00.000Z" },
    "bound_missing",
    { sent: "from", missing: "to" },
  ],
  [
    {
      compareTo: "2026-10-01T00:00:00.000Z",
      from: "2026-10-01T00:00:00.000Z",
      to: "2026-10-02T00:00:00.000Z",
    },
    "bound_missing",
    { sent: "compareTo", missing: "compareFrom" },
  ],
  [
    { from: "2026-10-31T00:00:00.000Z", to: "2026-10-01T00:00:00.000Z" },
    "bounds_reversed",
    { from: "from", to: "to" },
  ],
  [
    {
      preset: "fortnight",
      from: "2026-10-01T00:00:00.000Z",
      to: "2026-10-02T00:00:00.000Z",
    },
    "unknown_preset",
    { preset: "fortnight", presets: PRESETS },
  ],
  [
    { comparison: "previous-week" },
    "unknown_comparison",
    {
      comparison: "previous-week",
      comparisons: "none, previous-period, previous-year, custom",
    },
  ],
  [
    {
      preset: "all",
      from: "2026-10-01T00:00:00.000Z",
      to: "2026-10-02T00:00:00.000Z",
    },
    "all_with_bounds",
  ],
  [
    {
      preset: "all",
      compareFrom: "2026-09-01T00:00:00.000Z",
      compareTo: "2026-09-02T00:00:00.000Z",
    },
    "all_with_comparison",
  ],
  [{ preset: "this-month" }, "preset_without_bounds", { preset: "this-month" }],
  [
    {
      from: "2026-10-01T00:00:00.000Z",
      to: "2026-10-02T00:00:00.000Z",
      compareFrom: "2026-09-01T00:00:00.000Z",
      compareTo: "2026-09-02T00:00:00.000Z",
      comparison: "none",
    },
    "none_with_window",
  ],
];

await test("answers a malformed period with a 400 whose translation key and params name the fault, rather than a wrong range (fails a reader that drops what it cannot read, or that answers an English sentence the dashboard cannot translate)", () => {
  for (const [query, key, params] of MALFORMED) {
    const error = refusal(query);
    assert.equal(error.getStatus(), BAD_REQUEST, JSON.stringify(query));
    assert.deepEqual(
      JSON.parse(error.getBody()),
      { message: `$dms.refusals.period.${key}`, ...(params && { params }) },
      JSON.stringify(query),
    );
  }
});

await test("gives the time zone the dashboard's cookie names, and none for a zone the server does not know or no cookie (fails a reader that returns the raw cookie)", () => {
  assert.equal(
    read({}, "theme=dark; dms-time-zone=%22Europe%2FBrussels%22").timeZone,
    "Europe/Brussels",
    "as the dashboard writes it, URI-encoded JSON",
  );
  assert.equal(
    read({}, "dms-time-zone=Europe%2FBrussels").timeZone,
    "Europe/Brussels",
  );
  assert.equal(read({}, "dms-time-zone=Mars%2FOlympus").timeZone, undefined);
  assert.equal(read({}, "dms-time-zone=%22Europe").timeZone, undefined);
  assert.equal(read({}, "dms-time-zone=%E0%A4%A").timeZone, undefined);
  assert.equal(read({}).timeZone, undefined);
});

await test("gives the time zone sent with the bounds before the cookie's, for a day that starts at one instant in Hawaii and in Kiritimati (fails a reader of the cookie alone)", () => {
  const brussels = "dms-time-zone=%22Europe%2FBrussels%22";
  const day = {
    from: "2026-10-01T10:00:00.000Z",
    to: "2026-10-02T09:59:59.999Z",
    preset: "custom",
  };
  /**
   * @param {string} timeZone
   * @param {string} [cookie]
   */
  const zoneOf = (timeZone, cookie) =>
    read({ ...day, timeZone }, cookie).timeZone;

  assert.equal(zoneOf("Pacific/Kiritimati"), "Pacific/Kiritimati");
  assert.equal(zoneOf("Pacific/Honolulu", brussels), "Pacific/Honolulu");
  assert.equal(zoneOf("Mars/Olympus", brussels), "Europe/Brussels");
  assert.equal(zoneOf("Mars/Olympus"), undefined);
});

class PeriodProbe extends Controller("/") {
  /** @param {unknown} period */
  handler(period) {
    return period;
  }
}
Period()(PeriodProbe.prototype, "handler", 0);
const descriptor = Object.getOwnPropertyDescriptor(
  PeriodProbe.prototype,
  "handler",
);
if (!descriptor) throw new Error("The probe has no handler");
Get("/probe/period")(PeriodProbe.prototype, "handler", descriptor);

await test("@Period() hands the route its period, and answers 400 before the route runs on a malformed one", async () => {
  const served = await serveRoute(
    "/probe/period",
    undefined,
    "?from=2026-10-01T00:00:00.000Z&to=2026-10-31T23:59:59.999Z&preset=custom&comparison=none",
  );
  assert.equal(served.status, 200);
  assert.deepEqual(served.body, {
    preset: "custom",
    range: {
      from: new Date("2026-10-01T00:00:00.000Z"),
      to: new Date("2026-10-31T23:59:59.999Z"),
    },
    comparison: "none",
  });

  const refused = await serveRoute(
    "/probe/period",
    undefined,
    "?preset=this-month",
  );
  assert.equal(refused.status, BAD_REQUEST);
});
