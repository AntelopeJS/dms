// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { useApexChart } from "../layers/dms-ui/app/composables/chart/useApexChart";
import type { UseApexChartInput } from "../layers/dms-ui/app/composables/chart/useApexChart.types";
import type { ChartSeries } from "../layers/dms-ui/app/composables/chart/types";
import { sectionIn } from "./fixtures/axisCallbacks";

const SERIES: ChartSeries[] = [
  {
    name: "Orders",
    data: [
      { x: "Mon", y: 4 },
      { x: "Tue", y: 9 },
    ],
  },
];

function barOf(input: Partial<UseApexChartInput>) {
  const chart = useApexChart(() => ({
    type: "bar",
    series: SERIES,
    ...input,
  }));
  return sectionIn(sectionIn(chart.options.value, "plotOptions"), "bar");
}

describe("bar width", () => {
  it("a vertical ChartBar draws columns barWidth wide (fails when it reads columnWidth, which ChartBar has no option for)", () => {
    expect(barOf({ orientation: "vertical", barWidth: 30 })).toMatchObject({
      horizontal: false,
      columnWidth: 30,
    });
  });

  it("a horizontal ChartBar draws bars barWidth thick", () => {
    expect(barOf({ orientation: "horizontal", barWidth: 30 })).toMatchObject({
      horizontal: true,
      barHeight: 30,
    });
  });

  it("a ChartColumn keeps columnWidth, and ignores barWidth", () => {
    expect(
      barOf({ type: "column", columnWidth: 40, barWidth: 30 }),
    ).toMatchObject({ columnWidth: 40 });
  });
});
