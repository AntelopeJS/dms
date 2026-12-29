const WEEKS = ["W1", "W2", "W3", "W4", "W5"] as const;
const ORDERS = [18, 26, 22, 31, 28] as const;
const RETURNS = [6, 9, 5, 8, 7] as const;

/** Two-series column chart sample data shared by the design specimen and chart atom sample. */
export function sampleColumnSeries(s: (key: string) => string) {
  return [
    {
      name: s("chart_orders"),
      data: WEEKS.map((week, index) => ({ x: week, y: ORDERS[index] ?? 0 })),
    },
    {
      name: s("chart_returns"),
      data: WEEKS.map((week, index) => ({ x: week, y: RETURNS[index] ?? 0 })),
    },
  ];
}
