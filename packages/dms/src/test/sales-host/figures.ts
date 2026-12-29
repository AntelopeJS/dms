import { Controller, Get, Post } from "@antelopejs/interface-api";
import type { User } from "@antelopejs/interface-dms/auth/db";
import {
  ChartBar,
  ChartCard,
  KpiCard,
  PeriodSelector,
} from "@antelopejs/interface-dms/base";
import { RegisterBlockType } from "@antelopejs/interface-dms/base/block-registry";
import { CustomComponent } from "@antelopejs/interface-dms/base/custom";
import { RegisterDataSource } from "@antelopejs/interface-dms/base/data-sources";
import {
  chartCardData,
  kpiValueData,
  type SeriesPoint,
} from "@antelopejs/interface-dms/base/query-response";
import { HttpMethod } from "@antelopejs/interface-dms/base/types/http";
import { AuthUserWithPermission } from "@antelopejs/interface-dms/guards";
import {
  RegisterPage,
  RootPageController,
} from "@antelopejs/interface-dms/page";
import {
  Period,
  type PeriodRequest,
} from "@antelopejs/interface-dms/period-request";
import { TenantScopedModel } from "@antelopejs/interface-dms/tenant-scoped-model";
import {
  type Customer,
  CustomerModel,
  CustomersDataAPI,
  type Sale,
  SaleModel,
  SalesDataAPI,
  VaultDataAPI,
  type VaultEntry,
  VaultModel,
} from "./tables";

const ROUTE = "/api/data-tools-test/figures";
const PERIOD_SCOPE = "main";
const MS_PER_DAY = 86_400_000;
const SHARE_BLOCK = "DataToolsTestShares";

/** Adds the module's own block to the catalog, for the tests that read it alone: every other test checks the built-in one. */
export function registerShareBlock(): void {
  RegisterBlockType({
    type: SHARE_BLOCK,
    componentName: SHARE_BLOCK,
    meta: { name: "Sales shares", level: "molecule", madeOf: ["card"] },
    read: {
      source: { url: `${ROUTE}/shares` },
      answer: {
        list: "shares",
        fields: [
          { field: "name", header: "Sale", type: "string" },
          { field: "percent", header: "Share", type: "number" },
        ],
      },
      description: "Each sale's share of the revenue.",
    },
  });
}

/**
 * A page of figures: a KPI card, a chart card and a module's own block over
 * the sales, a card following a period, then the ones no agent may read.
 */
@RegisterPage()
export class FiguresPage extends RootPageController("data-tools-test-figures", {
  displayName: "Figures",
}) {
  static period = PeriodSelector({
    id: PERIOD_SCOPE,
    defaultPreset: "last-7-days",
    defaultComparison: "none",
  });

  static revenue = KpiCard({
    title: "Revenue",
    fetchUrl: `${ROUTE}/revenue`,
    valueFormat: "currency",
  });

  static bySale = ChartCard({
    title: "Revenue by sale",
    fetchUrl: `${ROUTE}/by-sale`,
    chart: ChartBar({ fetchUrl: `${ROUTE}/undeclared` }),
  });

  static shares = CustomComponent(SHARE_BLOCK);

  static days = KpiCard({
    title: "Days covered",
    fetchUrl: `${ROUTE}/days`,
    periodScope: PERIOD_SCOPE,
  });

  static zones = ChartCard({
    title: "Time zone read in",
    fetchUrl: `${ROUTE}/zones`,
    periodScope: PERIOD_SCOPE,
    chart: ChartBar({ fetchUrl: `${ROUTE}/undeclared` }),
  });

  static cost = KpiCard({ title: "Cost", fetchUrl: `${ROUTE}/cost` });
  static mails = KpiCard({ title: "Mails", fetchUrl: `${ROUTE}/mails` });
  static codes = KpiCard({ title: "Codes", fetchUrl: `${ROUTE}/codes` });
  static misnamed = KpiCard({ title: "Typo", fetchUrl: `${ROUTE}/misnamed` });
  static undeclared = KpiCard({
    title: "Undeclared",
    fetchUrl: `${ROUTE}/undeclared`,
  });
  static posted = KpiCard({
    title: "Posted",
    fetchUrl: `${ROUTE}/posted`,
    fetchUrlMethod: HttpMethod.post,
  });
  static ofPageUrl = KpiCard({
    title: "Of the page's URL",
    fetchUrl: `${ROUTE}/revenue?shop={{query.shop}}`,
  });
}

function totalOf(points: SeriesPoint[]): number {
  return points.reduce((total, { y }) => total + (y ?? 0), 0);
}

function pointsOf(sales: Sale[], field: "amount" | "costPrice"): SeriesPoint[] {
  return sales
    .map((sale) => ({ x: sale.label, y: sale[field] }))
    .sort((a, b) => a.x.localeCompare(b.x));
}

function lengthOf(texts: string[]): number {
  return texts.join("").length;
}

export class FiguresController extends Controller(ROUTE) {
  @AuthUserWithPermission(FiguresPage)
  declare user: User;

  @TenantScopedModel(SaleModel)
  declare sales: SaleModel;

  @TenantScopedModel(CustomerModel)
  declare customers: CustomerModel;

  @TenantScopedModel(VaultModel)
  declare vault: VaultModel;

  @Get("revenue")
  async revenue() {
    return kpiValueData(totalOf(pointsOf(await this.sales.getAll(), "amount")));
  }

  @Get("by-sale")
  async bySale() {
    const points = pointsOf(await this.sales.getAll(), "amount");
    return chartCardData(points, { measure: "sum", label: "Revenue" });
  }

  @Get("shares")
  async shares() {
    const points = pointsOf(await this.sales.getAll(), "amount");
    const total = totalOf(points);
    return {
      shares: points.map(({ x, y }) => ({
        name: x,
        percent: ((y ?? 0) * 100) / total,
        amount: y,
      })),
    };
  }

  @Get("days")
  days(@Period() { range, compare }: PeriodRequest) {
    const daysIn = (window?: PeriodRequest["range"]) =>
      window === undefined
        ? null
        : (window.to.getTime() - window.from.getTime()) / MS_PER_DAY;
    return kpiValueData(daysIn(range), { previous: daysIn(compare) });
  }

  @Get("zones")
  zones(@Period() { timeZone = "none" }: PeriodRequest) {
    const points = [{ x: timeZone, y: 1 }];
    return chartCardData(points, { measure: "sum", label: "Zones" });
  }

  @Get("cost")
  async cost() {
    return kpiValueData(
      totalOf(pointsOf(await this.sales.getAll(), "costPrice")),
    );
  }

  @Get("mails")
  async mails() {
    const customers: Customer[] = await this.customers.getAll();
    return kpiValueData(lengthOf(customers.map(({ email }) => email)));
  }

  @Get("codes")
  async codes() {
    const entries: VaultEntry[] = await this.vault.getAll();
    return kpiValueData(lengthOf(entries.map(({ code }) => code)));
  }

  @Get("misnamed")
  misnamed() {
    return this.revenue();
  }

  @Get("undeclared")
  undeclared() {
    return this.revenue();
  }

  @Post("posted")
  posted() {
    return this.revenue();
  }
}

const AMOUNTS = [{ resource: SalesDataAPI, fields: ["amount"] }];
const ORIGINS = {
  revenue: AMOUNTS,
  "by-sale": [{ resource: SalesDataAPI, fields: ["amount", "label"] }],
  shares: [{ resource: SalesDataAPI, fields: ["amount", "label"] }],
  days: [],
  zones: [],
  cost: [{ resource: SalesDataAPI, fields: ["costPrice"] }],
  mails: [{ resource: CustomersDataAPI, fields: ["email"] }],
  codes: [{ resource: VaultDataAPI, fields: ["code"] }],
  misnamed: [{ resource: SalesDataAPI, fields: ["amuont"] }],
  posted: AMOUNTS,
};

for (const [name, computedFrom] of Object.entries(ORIGINS)) {
  RegisterDataSource({
    id: `data-tools-test.${name}`,
    title: name,
    // oxlint-disable-next-line anti-slop/no-shape-in-symbol-names -- DataSourceDefinition.responseShape is the external RegisterDataSource contract.
    responseShape: "value",
    path: `${ROUTE}/${name}`,
    computedFrom,
  });
}
