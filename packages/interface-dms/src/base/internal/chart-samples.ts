import type { BlockSample } from "../block-registry";

const WEEK = ["Mon", "Tue", "Wed", "Thu", "Fri"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr"];
const CITIES = ["Paris", "Lyon", "Nantes", "Lille"];
const SKILLS = ["Speed", "Power", "Range", "Reliability", "Cost"];
const HOURS = ["9h", "12h", "15h", "18h"];

/** One series: each label of `labels` paired with the same-position entry of `values`. */
function series<Y>(name: string, labels: string[], values: Y[]) {
  return { name, data: labels.map((x, index) => ({ x, y: values[index] })) };
}

/** What the mockup's Components tab draws each chart block type with. */
export const CHART_SAMPLES = {
  ChartLine: {
    options: {
      title: "Orders this week",
      xaxisType: "category",
      staticDataset: [
        series("Orders", WEEK, [12, 18, 15, 24, 21]),
        series("Returns", WEEK, [2, 3, 2, 4, 3]),
      ],
    },
  },
  ChartArea: {
    options: {
      title: "Visits and signups",
      xaxisType: "category",
      staticDataset: [
        series("Visits", WEEK, [320, 410, 380, 520, 480]),
        series("Signups", WEEK, [40, 65, 52, 88, 76]),
      ],
    },
  },
  ChartRangeArea: {
    options: {
      title: "Temperature range",
      xaxisType: "category",
      staticDataset: [
        series("This week", WEEK, [
          [12, 19],
          [11, 18],
          [13, 21],
          [14, 24],
          [12, 20],
        ]),
        series("Last week", WEEK, [
          [10, 16],
          [9, 15],
          [11, 17],
          [12, 19],
          [10, 16],
        ]),
      ],
    },
  },
  ChartBar: {
    options: {
      title: "Sales by city",
      xaxisType: "category",
      staticDataset: [
        series("2025", CITIES, [420, 280, 190, 150]),
        series("2026", CITIES, [510, 330, 240, 170]),
      ],
    },
  },
  ChartColumn: {
    options: {
      title: "Revenue and costs",
      xaxisType: "category",
      staticDataset: [
        series("Revenue", MONTHS, [30, 36, 41, 48]),
        series("Costs", MONTHS, [22, 25, 27, 29]),
      ],
    },
  },
  ChartScatter: {
    options: {
      title: "Order size and delivery time",
      xaxisType: "numeric",
      staticDataset: [
        {
          name: "Parcels",
          data: [
            { x: 1, y: 2.1 },
            { x: 2, y: 3.4 },
            { x: 3, y: 3.1 },
            { x: 4, y: 4.8 },
            { x: 5, y: 5.2 },
          ],
        },
        {
          name: "Pallets",
          data: [
            { x: 2, y: 5.5 },
            { x: 3, y: 6.1 },
            { x: 4, y: 7.4 },
            { x: 5, y: 8.2 },
            { x: 6, y: 9 },
          ],
        },
      ],
    },
  },
  ChartDonut: {
    options: {
      title: "Traffic sources",
      centralLabel: "Visits",
      staticDataset: [
        { label: "Direct", value: 46 },
        { label: "Search", value: 31 },
        { label: "Referral", value: 23 },
      ],
    },
  },
  ChartPie: {
    options: {
      title: "Plans",
      staticDataset: [
        { label: "Starter", value: 52 },
        { label: "Pro", value: 33 },
        { label: "Team", value: 15 },
      ],
    },
  },
  ChartMixed: {
    options: {
      title: "Revenue and margin",
      xaxisType: "category",
      seriesDefs: [
        { name: "Revenue", type: "column" },
        { name: "Margin", type: "line" },
      ],
      staticDataset: [
        series("Revenue", MONTHS, [30, 36, 41, 48]),
        series("Margin", MONTHS, [24, 27, 31, 34]),
      ],
    },
  },
  ChartRadar: {
    options: {
      title: "Team skills",
      staticDataset: [
        series("Team A", SKILLS, [80, 65, 90, 70, 55]),
        series("Team B", SKILLS, [60, 85, 70, 80, 75]),
      ],
    },
  },
  ChartRadialBar: {
    options: {
      title: "Quota used",
      staticDataset: [
        { label: "Storage", value: 72 },
        { label: "Bandwidth", value: 54 },
        { label: "Seats", value: 88 },
      ],
    },
  },
  ChartHeatmap: {
    options: {
      title: "Orders by hour",
      staticDataset: [
        series("Mon", HOURS, [4, 12, 9, 6]),
        series("Tue", HOURS, [5, 14, 11, 8]),
        series("Wed", HOURS, [3, 10, 13, 7]),
      ],
    },
  },
  ChartCandlestick: {
    options: {
      title: "ACME share price",
      xaxisType: "category",
      staticDataset: [
        series("ACME", WEEK, [
          [100, 108, 97, 105],
          [105, 111, 103, 109],
          [109, 112, 101, 103],
          [103, 107, 99, 106],
          [106, 115, 105, 113],
        ]),
      ],
    },
  },
} satisfies { [type: string]: BlockSample };
