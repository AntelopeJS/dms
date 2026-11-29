import type {
  JsonObject,
  MockupCategory,
  MockupNode,
  MockupSpecPage,
} from "./model";

/** What a catalog module brings to a mockup that lists it. */
export interface ModuleManifest {
  title: string;
  /** The module's sub-sections, in menu order. */
  categories: MockupCategory[];
  /** Spec pages, fixtures included, as a spec writes them. `category` names one of `categories`; none lists the page at the module's root. */
  pages: MockupSpecPage[];
}

interface Kpi {
  id: string;
  title: string;
  icon: string;
  value: number;
  format: "number" | "currency" | "percent";
  delta?: number;
  invert?: true;
}

function kpiGrid(kpis: readonly Kpi[]): MockupNode {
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

function table(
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

const STATUS_BADGES: JsonObject = {
  kind: "badge",
  items: [
    { value: "Active", label: "Active", tone: "success" },
    { value: "Trial", label: "Trial", tone: "warning" },
    { value: "Past due", label: "Past due", tone: "error" },
    { value: "Paid", label: "Paid", tone: "success" },
    { value: "Open", label: "Open", tone: "warning" },
    { value: "Failed", label: "Failed", tone: "error" },
  ],
};

const SAAS_OVERVIEW: MockupSpecPage = {
  id: "saas-overview",
  title: "Overview",
  icon: "i-ph-gauge",
  fixtures: {
    subscriptions: [
      {
        _id: "sub-1",
        customer: "Acme Logistics",
        plan: "Pro",
        startedOn: "2026-03-04T09:00:00.000Z",
        status: "Active",
      },
      {
        _id: "sub-2",
        customer: "Northwind Foods",
        plan: "Starter",
        startedOn: "2026-03-11T14:30:00.000Z",
        status: "Trial",
      },
      {
        _id: "sub-3",
        customer: "Globex Energy",
        plan: "Enterprise",
        startedOn: "2026-03-19T08:15:00.000Z",
        status: "Active",
      },
      {
        _id: "sub-4",
        customer: "Initech",
        plan: "Starter",
        startedOn: "2026-03-26T16:45:00.000Z",
        status: "Past due",
      },
    ],
  },
  tree: [
    kpiGrid([
      {
        id: "mrr",
        title: "MRR",
        icon: "i-ph-currency-eur",
        value: 3180,
        format: "currency",
        delta: 6.2,
      },
      {
        id: "subscriptions",
        title: "Subscriptions",
        icon: "i-ph-repeat",
        value: 42,
        format: "number",
        delta: 3.1,
      },
      {
        id: "customers",
        title: "Customers",
        icon: "i-ph-users",
        value: 38,
        format: "number",
        delta: 2.4,
      },
      {
        id: "churn",
        title: "Churn",
        icon: "i-ph-arrow-u-down-left",
        value: 1.9,
        format: "percent",
        delta: -0.4,
        invert: true,
      },
    ]),
    table("Latest subscriptions", "subscriptions", {
      customer: { name: "Customer", type: "string" },
      plan: { name: "Plan", type: "string" },
      startedOn: { name: "Started", type: "date" },
      status: { name: "Status", type: "string", display: STATUS_BADGES },
    }),
  ],
};

const SAAS_CUSTOMERS: MockupSpecPage = {
  id: "saas-customers",
  title: "Customers",
  icon: "i-ph-users",
  fixtures: {
    customers: [
      {
        _id: "cus-1",
        company: "Acme Logistics",
        plan: "Pro",
        seats: 8,
        mrr: 99,
        status: "Active",
      },
      {
        _id: "cus-2",
        company: "Northwind Foods",
        plan: "Starter",
        seats: 3,
        mrr: 29,
        status: "Trial",
      },
      {
        _id: "cus-3",
        company: "Globex Energy",
        plan: "Enterprise",
        seats: 64,
        mrr: 333,
        status: "Active",
      },
      {
        _id: "cus-4",
        company: "Initech",
        plan: "Starter",
        seats: 2,
        mrr: 29,
        status: "Past due",
      },
      {
        _id: "cus-5",
        company: "Hooli",
        plan: "Pro",
        seats: 10,
        mrr: 99,
        status: "Active",
      },
    ],
  },
  tree: [
    table("Customers", "customers", {
      company: { name: "Company", type: "string" },
      plan: { name: "Plan", type: "string" },
      seats: { name: "Seats", type: "number" },
      mrr: {
        name: "MRR",
        type: "number",
        display: { kind: "price", currency: "EUR" },
      },
      status: { name: "Status", type: "string", display: STATUS_BADGES },
    }),
  ],
};

const SAAS_PLANS: MockupSpecPage = {
  id: "saas-plans",
  title: "Plans",
  icon: "i-ph-stack",
  category: "saas-catalog",
  fixtures: {
    plans: [
      {
        _id: "plan-starter",
        plan: "Starter",
        price: "€29 / mo",
        seats: "3",
        subscribers: 24,
        status: "Active",
      },
      {
        _id: "plan-pro",
        plan: "Pro",
        price: "€99 / mo",
        seats: "10",
        subscribers: 15,
        status: "Active",
      },
      {
        _id: "plan-enterprise",
        plan: "Enterprise",
        price: "On quote",
        seats: "Unlimited",
        subscribers: 3,
        status: "Active",
      },
    ],
  },
  tree: [
    kpiGrid([
      {
        id: "active-plans",
        title: "Active plans",
        icon: "i-ph-stack",
        value: 3,
        format: "number",
      },
      {
        id: "subscriptions",
        title: "Subscriptions",
        icon: "i-ph-repeat",
        value: 42,
        format: "number",
        delta: 3.1,
      },
      {
        id: "mrr",
        title: "MRR",
        icon: "i-ph-currency-eur",
        value: 3180,
        format: "currency",
        delta: 6.2,
      },
    ]),
    table("Plans", "plans", {
      plan: { name: "Plan", type: "string" },
      price: { name: "Price", type: "string" },
      seats: { name: "Seats", type: "string" },
      subscribers: { name: "Subscribers", type: "number" },
      status: { name: "Status", type: "string", display: STATUS_BADGES },
    }),
  ],
};

const SAAS_BILLING: MockupSpecPage = {
  id: "saas-billing",
  title: "Billing",
  icon: "i-ph-receipt",
  category: "saas-catalog",
  fixtures: {
    invoices: [
      {
        _id: "inv-1042",
        number: "INV-1042",
        customer: "Acme Logistics",
        amount: 99,
        issuedOn: "2026-03-01T00:00:00.000Z",
        status: "Paid",
      },
      {
        _id: "inv-1043",
        number: "INV-1043",
        customer: "Globex Energy",
        amount: 333,
        issuedOn: "2026-03-01T00:00:00.000Z",
        status: "Paid",
      },
      {
        _id: "inv-1044",
        number: "INV-1044",
        customer: "Initech",
        amount: 29,
        issuedOn: "2026-03-01T00:00:00.000Z",
        status: "Failed",
      },
      {
        _id: "inv-1045",
        number: "INV-1045",
        customer: "Hooli",
        amount: 99,
        issuedOn: "2026-04-01T00:00:00.000Z",
        status: "Open",
      },
    ],
  },
  tree: [
    table("Invoices", "invoices", {
      number: { name: "Invoice", type: "string" },
      customer: { name: "Customer", type: "string" },
      amount: {
        name: "Amount",
        type: "number",
        display: { kind: "price", currency: "EUR" },
      },
      issuedOn: { name: "Issued", type: "date" },
      status: { name: "Status", type: "string", display: STATUS_BADGES },
    }),
  ],
};

const SAAS_CONFIGURATION: MockupSpecPage = {
  id: "saas-configuration",
  title: "Configuration",
  icon: "i-ph-gear",
  category: "saas-settings",
  tree: [
    {
      type: "Section",
      options: {
        title: "Billing settings",
        description: "How subscriptions are charged",
      },
      children: [
        {
          id: "facts",
          type: "KeyValueList",
          options: {
            columns: 2,
            items: [
              { label: "Currency", value: "EUR" },
              { label: "Billing cycle", value: "Monthly" },
              { label: "Free trial", value: "14 days" },
              { label: "Payment provider", value: "Stripe" },
              { label: "Dunning retries", value: "3" },
              {
                label: "Tax",
                value: "Included",
                type: "status",
                tone: "success",
              },
            ],
          },
        },
      ],
    },
  ],
};

const DATABASE_DIAGRAM: MockupSpecPage = {
  id: "database-diagram",
  title: "Diagram",
  icon: "i-ph-graph",
  tree: [
    {
      type: "sketch",
      options: {
        caption:
          "Schema diagram: the database module's SchemaDiagramBoard draws it from the connected database",
        height: 360,
        html: '<div class="board"><div class="entity"><b>customers</b><span>_id</span><span>company</span><span>plan</span></div><div class="link"></div><div class="entity"><b>orders</b><span>_id</span><span>customer_id</span><span>total</span><span>status</span></div><div class="link"></div><div class="entity"><b>invoices</b><span>_id</span><span>order_id</span><span>amount</span></div></div>',
        css: ".board{display:flex;align-items:center;gap:0;padding:32px;justify-content:center}.entity{display:flex;flex-direction:column;gap:6px;min-width:150px;padding:12px;border:1px solid var(--sketch-border);border-radius:var(--sketch-radius);background:var(--sketch-surface-muted);color:var(--sketch-text-muted)}.entity b{color:var(--sketch-text-strong);padding-bottom:6px;border-bottom:1px solid var(--sketch-border)}.link{width:48px;height:2px;background:var(--sketch-border)}",
      },
    },
  ],
};

const DATABASE_DATA: MockupSpecPage = {
  id: "database-data",
  title: "Data",
  icon: "i-ph-table",
  fixtures: {
    orders: [
      {
        _id: "ord-1",
        customer: "Acme Logistics",
        total: 1240,
        status: "Paid",
        placedAt: "2026-03-04T09:00:00.000Z",
      },
      {
        _id: "ord-2",
        customer: "Northwind Foods",
        total: 480,
        status: "Open",
        placedAt: "2026-03-11T14:30:00.000Z",
      },
      {
        _id: "ord-3",
        customer: "Globex Energy",
        total: 2950,
        status: "Paid",
        placedAt: "2026-03-19T08:15:00.000Z",
      },
      {
        _id: "ord-4",
        customer: "Initech",
        total: 310,
        status: "Failed",
        placedAt: "2026-03-26T16:45:00.000Z",
      },
    ],
  },
  tree: [
    table("Orders", "orders", {
      customer: { name: "Customer", type: "string" },
      total: {
        name: "Total",
        type: "number",
        display: { kind: "price", currency: "EUR" },
      },
      status: { name: "Status", type: "string", display: STATUS_BADGES },
      placedAt: { name: "Placed", type: "date" },
    }),
  ],
};

function empty(title: string): ModuleManifest {
  return { title, categories: [], pages: [] };
}

/**
 * The pages each bundled catalog module brings to a mockup that lists it,
 * keyed by catalog id. A page id is `<module>-<page>`, so it never meets an
 * app page's id: a spec page with the same id overrides it.
 */
export const MODULE_MANIFESTS = {
  ai: empty("AI"),
  api: empty("API"),
  automation: empty("Automation"),
  database: {
    title: "Database",
    categories: [],
    pages: [DATABASE_DIAGRAM, DATABASE_DATA],
  },
  lang: empty("Languages"),
  mailing: empty("Mailing"),
  marketing: empty("Marketing"),
  media: empty("Media"),
  saas: {
    title: "SaaS",
    categories: [
      { id: "saas-catalog", title: "Catalog", icon: "i-ph-stack" },
      { id: "saas-settings", title: "Settings", icon: "i-ph-gear" },
    ],
    pages: [
      SAAS_OVERVIEW,
      SAAS_CUSTOMERS,
      SAAS_PLANS,
      SAAS_BILLING,
      SAAS_CONFIGURATION,
    ],
  },
} satisfies Readonly<Record<string, ModuleManifest>>;

/** The manifest of catalog module `id`; none for an id that is no catalog module. */
export function manifestOf(id: string): ModuleManifest | undefined {
  return Object.entries(MODULE_MANIFESTS).find(([key]) => key === id)?.[1];
}
