import type { JsonObject, MockupNode } from "./model";

interface Kpi {
  id: string;
  title: string;
  icon: string;
  value: number;
  format: "number" | "currency" | "percent";
  delta?: number;
  invert?: true;
}

export function kpiGrid(kpis: readonly Kpi[]): MockupNode {
  return {
    type: "Grid",
    options: { gap: "1rem", minColumnWidth: "220px" },
    children: [
      {
        id: "kpis",
        type: "GridRow",
        children: kpis.map((kpi): MockupNode => ({
          id: kpi.id,
          type: "KpiCard",
          options: {
            title: kpi.title,
            icon: kpi.icon,
            staticValue: kpi.value,
            valueFormat: kpi.format,
            ...(kpi.format === "currency" && { currencyCode: "EUR" }),
            ...(kpi.delta !== undefined && { staticDelta: kpi.delta }),
            ...(kpi.invert && { invert: true }),
          },
        })),
      },
    ],
  };
}

interface Column {
  name: string;
  type: "string" | "number" | "date";
  display?: JsonObject;
}

export function table(
  caption: string,
  fixture: string,
  columns: Record<string, Column>,
): MockupNode {
  return {
    type: "TableView",
    options: {
      caption,
      fetchUrl: `fixture:${fixture}`,
      rowIdKey: "_id",
      pageSize: 20,
      columns: Object.fromEntries(
        Object.entries(columns).map(([key, column], index) => [
          key,
          {
            name: column.name,
            type: column.type,
            order: index + 1,
            sortable: true,
            ...(column.display && { display: column.display }),
          },
        ]),
      ),
    },
  };
}

export const STATUS_BADGES: JsonObject = {
  kind: "badge",
  items: [
    { value: "Active", label: "Active", tone: "success" },
    { value: "Trial", label: "Trial", tone: "warning" },
    { value: "Past due", label: "Past due", tone: "error" },
    { value: "Paid", label: "Paid", tone: "success" },
    { value: "Open", label: "Open", tone: "warning" },
    { value: "Failed", label: "Failed", tone: "error" },
    { value: "Ready", label: "Ready", tone: "success" },
    { value: "Pending", label: "Pending", tone: "warning" },
  ],
};
