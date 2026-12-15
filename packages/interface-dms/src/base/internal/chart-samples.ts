import type { BlockSample, BlockSampleVariant } from "../block-registry";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const WEEK = ["Mon", "Tue", "Wed", "Thu", "Fri"];
const CITIES = ["Paris", "Lyon", "Nantes", "Lille", "Nice"];
const QUARTERS = ["Q1", "Q2", "Q3", "Q4"];
const HALF_YEAR = ["Jan", "Feb", "Mar", "Apr", "May", "Jun"];
const SKILLS = ["Speed", "Power", "Range", "Reliability", "Cost", "Support"];
const HOURS = ["6h", "9h", "12h", "15h", "18h", "21h"];
const SESSIONS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"];

/** One series: each label of `labels` paired with the same-position entry of `values`. */
function series<Y>(name: string, labels: string[], values: Y[]) {
  return { name, data: labels.map((x, index) => ({ x, y: values[index] })) };
}

/** The tab every static chart ends with: no series to draw. */
function emptyVariant(sample: BlockSample): BlockSampleVariant {
  return {
    id: "empty",
    label: "Empty",
    options: { ...sample.options, staticDataset: [] },
  };
}

const LINE_OPTIONS = {
  title: "Orders this week",
  description: "Orders, returns and refunds per day",
  xaxisType: "category",
  legendPosition: "bottom",
  strokeWidth: 3,
  annotations: [{ y: 20, label: "Target", dashed: true }],
  staticDataset: [
    series("Orders", DAYS, [12, 18, 15, 24, 21, 9, 14]),
    series("Returns", DAYS, [2, 3, 2, 4, 3, 1, 2]),
    series("Refunds", DAYS, [1, 1, 2, 1, 2, 0, 1]),
  ],
};

const AREA_OPTIONS = {
  title: "Visits and signups",
  description: "Visits, signups and paid plans per day",
  xaxisType: "category",
  legendPosition: "bottom",
  fillOpacity: 0.35,
  staticDataset: [
    series("Visits", DAYS, [320, 410, 380, 520, 480, 260, 300]),
    series("Signups", DAYS, [140, 165, 152, 228, 196, 90, 120]),
    series("Paid", DAYS, [40, 65, 52, 88, 76, 30, 44]),
  ],
};

const RANGE_AREA_OPTIONS = {
  title: "Temperature range",
  description: "Daily low and high, this week and last",
  xaxisType: "category",
  fillOpacity: 0.35,
  annotations: [{ y: 15, y2: 18, label: "Comfort zone" }],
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
};

const BAR_OPTIONS = {
  title: "Sales by city",
  description: "Units sold per year",
  xaxisType: "category",
  legendPosition: "bottom",
  staticDataset: [
    series("2024", CITIES, [380, 250, 170, 120, 90]),
    series("2025", CITIES, [420, 280, 190, 150, 110]),
    series("2026", CITIES, [510, 330, 240, 170, 140]),
  ],
};

const COLUMN_OPTIONS = {
  title: "Revenue and costs",
  description: "Per quarter, in thousands",
  xaxisType: "category",
  legendPosition: "bottom",
  yRange: { min: 0, max: 60 },
  annotations: [{ y: 55, label: "Target", dashed: true }],
  staticDataset: [
    series("Revenue", QUARTERS, [30, 36, 41, 48]),
    series("Costs", QUARTERS, [22, 25, 27, 29]),
    series("Tax", QUARTERS, [4, 5, 6, 7]),
  ],
};

const SCATTER_OPTIONS: NonNullable<BlockSample["options"]> = {
  title: "Order size and delivery time",
  xaxisType: "numeric",
  pointSize: 8,
  xAxis: { tickAmount: 8 },
  staticDataset: [
    {
      name: "Parcels",
      data: [
        { x: 1, y: 2.1 },
        { x: 2, y: 3.4 },
        { x: 3, y: 3.1 },
        { x: 4, y: 4.8 },
        { x: 5, y: 5.2 },
        { x: 6, y: 5.9 },
        { x: 7, y: 6.4 },
        { x: 8, y: 7.1 },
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
        { x: 7, y: 9.4 },
        { x: 8, y: 10.2 },
        { x: 9, y: 10.9 },
      ],
    },
    {
      name: "Containers",
      data: [
        { x: 1, y: 8.8 },
        { x: 3, y: 9.6 },
        { x: 4, y: 11.1 },
        { x: 5, y: 11.8 },
        { x: 6, y: 12.9 },
        { x: 7, y: 13.4 },
        { x: 8, y: 14.6 },
        { x: 9, y: 15.2 },
      ],
    },
  ],
};

const DONUT_OPTIONS = {
  title: "Traffic sources",
  description: "Share of visits by channel",
  centralLabel: "12.4k",
  centralSubLabel: "Visits",
  arcWidth: 38,
  staticDataset: [
    { label: "Direct", value: 38 },
    { label: "Search", value: 27 },
    { label: "Referral", value: 18 },
    { label: "Social", value: 11 },
    { label: "Email", value: 6 },
  ],
};

const PIE_OPTIONS = {
  title: "Plans",
  description: "Subscribers by plan",
  staticDataset: [
    { label: "Free", value: 40 },
    { label: "Starter", value: 26 },
    { label: "Pro", value: 18 },
    { label: "Team", value: 10 },
    { label: "Enterprise", value: 6 },
  ],
};

const MIXED_OPTIONS = {
  title: "Revenue, margin and costs",
  description: "Per month, in thousands",
  xaxisType: "category",
  legendPosition: "bottom",
  seriesDefs: [
    { name: "Revenue", type: "column" },
    { name: "Margin", type: "line" },
    { name: "Costs", type: "area" },
  ],
  staticDataset: [
    series("Revenue", HALF_YEAR, [30, 36, 41, 48, 52, 58]),
    series("Margin", HALF_YEAR, [24, 27, 31, 34, 38, 41]),
    series("Costs", HALF_YEAR, [14, 16, 17, 19, 21, 22]),
  ],
};

const MIXED_RANGE_OPTIONS = {
  title: "Revenue with its confidence band",
  description: "Per month, in thousands",
  xaxisType: "category",
  legendPosition: "bottom",
  seriesDefs: [
    { name: "Band", type: "rangeArea" },
    { name: "Revenue", type: "line" },
  ],
  staticDataset: [
    series("Band", HALF_YEAR, [
      [26, 34],
      [31, 41],
      [36, 46],
      [42, 54],
      [46, 58],
      [51, 65],
    ]),
    series("Revenue", HALF_YEAR, [30, 36, 41, 48, 52, 58]),
  ],
};

const RADAR_OPTIONS = {
  title: "Team skills",
  description: "Scored out of 100",
  fillOpacity: 0.25,
  staticDataset: [
    series("Team A", SKILLS, [80, 65, 90, 70, 55, 75]),
    series("Team B", SKILLS, [60, 85, 70, 80, 75, 60]),
    series("Team C", SKILLS, [50, 55, 60, 90, 85, 80]),
  ],
};

const RADIAL_BAR_OPTIONS = {
  title: "Quota used",
  description: "Share of each plan limit",
  showTotal: true,
  hollowSize: "45%",
  staticDataset: [
    { label: "Storage", value: 72 },
    { label: "Bandwidth", value: 54 },
    { label: "Seats", value: 88 },
    { label: "API calls", value: 35 },
  ],
};

const HEATMAP_OPTIONS = {
  title: "Orders by hour",
  description: "Orders placed per weekday and time of day",
  shadeIntensity: 0.7,
  staticDataset: [
    series("Mon", HOURS, [2, 4, 12, 9, 6, 3]),
    series("Tue", HOURS, [3, 5, 14, 11, 8, 4]),
    series("Wed", HOURS, [1, 3, 10, 13, 7, 2]),
    series("Thu", HOURS, [2, 6, 15, 12, 9, 5]),
    series("Fri", HOURS, [4, 8, 18, 16, 14, 9]),
  ],
};

const CANDLESTICK_OPTIONS = {
  title: "ACME share price",
  description: "Open, high, low and close over ten sessions",
  xaxisType: "category",
  yRange: { min: 94, max: 124 },
  annotations: [{ y: 121, label: "Target", dashed: true }],
  staticDataset: [
    series("ACME", SESSIONS, [
      [100, 108, 97, 105],
      [105, 111, 103, 109],
      [109, 112, 101, 103],
      [103, 107, 99, 106],
      [106, 115, 105, 113],
      [113, 116, 108, 109],
      [109, 111, 102, 104],
      [104, 110, 103, 108],
      [108, 117, 107, 116],
      [116, 119, 110, 112],
    ]),
  ],
};

function withEmpty(sample: BlockSample): BlockSample {
  return {
    ...sample,
    variants: [...(sample.variants ?? []), emptyVariant(sample)],
  };
}

/**
 * What the mockup's Components tab draws each chart block type with.
 *
 * @internal
 */
export const CHART_SAMPLES = {
  ChartLine: withEmpty({ options: LINE_OPTIONS }),
  ChartArea: withEmpty({
    label: "Overlaid",
    options: AREA_OPTIONS,
    variants: [
      {
        id: "stacked",
        label: "Stacked",
        options: { ...AREA_OPTIONS, stacked: true },
      },
    ],
  }),
  ChartRangeArea: withEmpty({ options: RANGE_AREA_OPTIONS }),
  ChartBar: withEmpty({
    label: "Grouped",
    options: BAR_OPTIONS,
    variants: [
      {
        id: "stacked",
        label: "Stacked",
        options: { ...BAR_OPTIONS, stacked: true },
      },
    ],
  }),
  ChartColumn: withEmpty({
    label: "Grouped",
    options: COLUMN_OPTIONS,
    variants: [
      {
        id: "stacked",
        label: "Stacked",
        options: { ...COLUMN_OPTIONS, stacked: true },
      },
    ],
  }),
  ChartScatter: withEmpty({ options: SCATTER_OPTIONS }),
  ChartDonut: withEmpty({ options: DONUT_OPTIONS }),
  ChartPie: withEmpty({ options: PIE_OPTIONS }),
  ChartMixed: withEmpty({
    label: "Column, line and area",
    options: MIXED_OPTIONS,
    variants: [
      { id: "range-band", label: "Range band", options: MIXED_RANGE_OPTIONS },
    ],
  }),
  ChartRadar: withEmpty({ options: RADAR_OPTIONS }),
  ChartRadialBar: withEmpty({ options: RADIAL_BAR_OPTIONS }),
  ChartHeatmap: withEmpty({
    label: "Ranges",
    options: HEATMAP_OPTIONS,
    variants: [
      {
        id: "distributed",
        label: "Distributed",
        options: { ...HEATMAP_OPTIONS, distributed: true },
      },
    ],
  }),
  ChartCandlestick: withEmpty({ options: CANDLESTICK_OPTIONS }),
} satisfies { [type: string]: BlockSample };
