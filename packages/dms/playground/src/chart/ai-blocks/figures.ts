import {
  Controller,
  Get,
  Parameter,
  Post,
  type QueryValue,
} from "@antelopejs/interface-api";
import { Model } from "@antelopejs/interface-database-decorators";
import type { User } from "@antelopejs/interface-dms/auth/db";
import type { DataSourceOrigin } from "@antelopejs/interface-dms/base/data-sources";
import {
  chartCardData,
  kpiValueData,
  type SeriesPoint,
} from "@antelopejs/interface-dms/base/query-response";
import { AuthUserWithPermission } from "@antelopejs/interface-dms/guards";
import {
  Period,
  type PeriodRequest,
  type PeriodWindow,
} from "@antelopejs/interface-dms/period-request";
import { declareSource } from "../../data-source";
import { queryText } from "../../query-text";
import { type AiOrder, AiOrderModel, aiOrdersDataAPI } from "./orders";
import { FIGURES_ROUTE, PageAiBlocks } from "./page";

const PERCENT = 100;
const MONTHS_BASE = 100;

type Amount = "amount" | "margin";

function ordersIn(orders: AiOrder[], window?: PeriodWindow): AiOrder[] {
  if (window === undefined) return orders;
  return orders.filter(
    ({ placedAt }) => placedAt >= window.from && placedAt <= window.to,
  );
}

function sumOf(orders: AiOrder[], field: Amount): number {
  return orders.reduce((total, order) => total + order[field], 0);
}

function byMonth(orders: AiOrder[]): SeriesPoint[] {
  const months = new Map<number, number>();
  for (const { placedAt, amount } of orders) {
    const month =
      placedAt.getUTCFullYear() * MONTHS_BASE + placedAt.getUTCMonth() + 1;
    months.set(month, (months.get(month) ?? 0) + amount);
  }
  return [...months]
    .sort(([left], [right]) => left - right)
    .map(([x, y]) => ({ x, y }));
}

export class AiFiguresController extends Controller(FIGURES_ROUTE) {
  @AuthUserWithPermission(PageAiBlocks)
  declare user: User;

  @Model(AiOrderModel)
  declare orders: AiOrderModel;

  private async total(field: Amount, { range, compare }: PeriodRequest) {
    const orders = await this.orders.getAll();
    return kpiValueData(sumOf(ordersIn(orders, range), field), {
      previous: compare && sumOf(ordersIn(orders, compare), field),
    });
  }

  @Get("revenue")
  revenue(@Period() period: PeriodRequest) {
    return this.total("amount", period);
  }

  @Get("margin")
  margin(@Period() period: PeriodRequest) {
    return this.total("margin", period);
  }

  @Get("monthly")
  async monthly(@Period() { range, compare }: PeriodRequest) {
    const orders = await this.orders.getAll();
    return chartCardData(byMonth(ordersIn(orders, range)), {
      measure: "sum",
      label: "Revenue",
      bucket: "month",
      previous: compare && byMonth(ordersIn(orders, compare)),
    });
  }

  @Get("shares")
  async shares() {
    const orders = await this.orders.getAll();
    const total = sumOf(orders, "amount");
    const channels = [...new Set(orders.map(({ channel }) => channel))].sort();
    return {
      shares: channels.map((channel) => {
        const own = orders.filter((order) => order.channel === channel);
        const percent = (sumOf(own, "amount") * PERCENT) / total;
        return { channel, percent: Math.round(percent * 10) / 10 };
      }),
    };
  }

  @Post("posted")
  async posted() {
    return kpiValueData((await this.orders.getAll()).length);
  }

  @Get("undeclared")
  undeclared() {
    return this.posted();
  }

  @Get("channel")
  async channel(@Parameter("name", "query") name: QueryValue) {
    const orders = await this.orders.getAll();
    const own = orders.filter(({ channel }) => channel === queryText(name));
    return kpiValueData(sumOf(own, "amount"));
  }
}

const COMPUTED_FROM = new Map<string, string[]>([
  ["revenue", ["amount", "placedAt"]],
  ["margin", ["margin", "placedAt"]],
  ["shares", ["amount", "channel"]],
  ["posted", []],
  ["channel", ["amount", "channel"]],
]);

function originsOf(fields: string[]): DataSourceOrigin[] {
  return [{ resource: aiOrdersDataAPI, fields }];
}

for (const [name, fields] of COMPUTED_FROM) {
  declareSource("value", {
    id: `playground.ai-${name}`,
    title: `Orders: ${name}`,
    path: `${FIGURES_ROUTE}/${name}`,
    method: name === "posted" ? "POST" : "GET",
    computedFrom: originsOf(fields),
  });
}

declareSource("card", {
  id: "playground.ai-monthly",
  title: "Orders: revenue by month",
  path: `${FIGURES_ROUTE}/monthly`,
  period: { from: "from", to: "to" },
  computedFrom: originsOf(["amount", "placedAt"]),
});
