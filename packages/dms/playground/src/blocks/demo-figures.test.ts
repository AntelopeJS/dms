import assert from "node:assert/strict";
import { test } from "node:test";
import type { PeriodRequest } from "@antelopejs/interface-dms/period-request";
import { BlocksGuardApiController } from "./guard-api";
import { BlocksLiveApiController } from "./live-api";

const guard = new BlocksGuardApiController();
const live = new BlocksLiveApiController();

const window = (from: string, to: string) => ({
  range: { from: new Date(from), to: new Date(to) },
});

/** Periods of the live pages, each longer than the one before. */
const PERIODS: PeriodRequest[] = [
  {
    preset: "last-hour",
    ...window("2026-12-27T14:00:00Z", "2026-12-27T15:00:00Z"),
    comparison: "none",
  },
  {
    preset: "last-24h",
    ...window("2026-12-26T15:00:00Z", "2026-12-27T15:00:00Z"),
    comparison: "none",
  },
  {
    preset: "custom",
    ...window("2026-12-20T00:00:00Z", "2026-12-22T23:59:59.999Z"),
    comparison: "none",
  },
  {
    preset: "last-7-days",
    ...window("2026-12-21T00:00:00Z", "2026-12-27T23:59:59.999Z"),
    comparison: "none",
  },
  { preset: "all", comparison: "none" },
];

/** Resolves when every case has run. */
export const settled = Promise.all([
  test("a longer period counts more requests; fails when all time or a custom range counts as one hour", async () => {
    const answers = await Promise.all(
      PERIODS.map((period) => live.getStats(period)),
    );
    const requests = answers.map(({ items }) => Number(items[0].value));
    assert.deepEqual(
      requests,
      [...new Set(requests)].sort((left, right) => left - right),
    );
  }),
  ...["last-24h", "last-7-days"].map((preset) =>
    test(`the points of the ${preset} call charts add up to the KPI; fails when each point is rounded on its own`, async () => {
      const [kpi, chart] = await Promise.all([
        guard.getCallsKpi(preset),
        guard.getCallsSeries(preset),
      ]);
      const sum = (points: number[]) =>
        points.reduce((total, point) => total + point, 0);
      assert.equal(sum(kpi.sparkline), kpi.value);
      assert.equal(sum(chart.series[0].data.map(({ y }) => y)), kpi.value);
    }),
  ),
]);
