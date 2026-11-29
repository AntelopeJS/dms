import { kpiGrid, STATUS_BADGES, table } from "./manifest-blocks";
import type { MockupSpecPage } from "./model";
import type { ModuleManifest } from "./module-manifests";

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

const SAAS_WORKSPACE_GENERAL: MockupSpecPage = {
  id: "saas-workspace-general",
  title: "General",
  icon: "i-ph-gear",
  tree: [
    {
      type: "Section",
      options: {
        title: "Workspace",
        description: "How your workspace is named and set up",
      },
      children: [
        {
          id: "facts",
          type: "KeyValueList",
          options: {
            columns: 2,
            items: [
              { label: "Name", value: "Acme Logistics" },
              { label: "Slug", value: "acme-logistics" },
              { label: "Owner", value: "Dana Whitfield" },
              { label: "Time zone", value: "Europe/Paris" },
              { label: "Language", value: "English" },
              { label: "Created", value: "4 March 2026" },
            ],
          },
        },
      ],
    },
  ],
};

const SAAS_WORKSPACE_MEMBERS: MockupSpecPage = {
  id: "saas-workspace-members",
  title: "Members",
  icon: "i-ph-users",
  fixtures: {
    members: [
      {
        _id: "mem-1",
        name: "Dana Whitfield",
        email: "dana@acme.example",
        role: "Owner",
        status: "Active",
      },
      {
        _id: "mem-2",
        name: "Luis Moreno",
        email: "luis@acme.example",
        role: "Admin",
        status: "Active",
      },
      {
        _id: "mem-3",
        name: "Priya Nair",
        email: "priya@acme.example",
        role: "Member",
        status: "Active",
      },
      {
        _id: "mem-4",
        name: "Tom Becker",
        email: "tom@acme.example",
        role: "Member",
        status: "Trial",
      },
    ],
  },
  tree: [
    table("Members", "members", {
      name: { name: "Name", type: "string" },
      email: { name: "Email", type: "string" },
      role: { name: "Role", type: "string" },
      status: { name: "Status", type: "string", display: STATUS_BADGES },
    }),
  ],
};

const SAAS_WORKSPACE_BILLING: MockupSpecPage = {
  id: "saas-workspace-billing",
  title: "Billing",
  icon: "i-ph-currency-eur",
  fixtures: {
    invoices: [
      {
        _id: "inv-2031",
        number: "INV-2031",
        amount: 99,
        issuedOn: "2026-03-01T00:00:00.000Z",
        status: "Paid",
      },
      {
        _id: "inv-2032",
        number: "INV-2032",
        amount: 99,
        issuedOn: "2026-04-01T00:00:00.000Z",
        status: "Paid",
      },
      {
        _id: "inv-2033",
        number: "INV-2033",
        amount: 99,
        issuedOn: "2026-05-01T00:00:00.000Z",
        status: "Open",
      },
    ],
  },
  tree: [
    kpiGrid([
      {
        id: "monthly",
        title: "Pro plan",
        icon: "i-ph-currency-eur",
        value: 99,
        format: "currency",
      },
      {
        id: "seats",
        title: "Seats used",
        icon: "i-ph-users",
        value: 8,
        format: "number",
      },
    ]),
    table("Invoices", "invoices", {
      number: { name: "Invoice", type: "string" },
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

const SAAS_WORKSPACE_EXPORT: MockupSpecPage = {
  id: "saas-workspace-export",
  title: "Data export",
  icon: "i-ph-download-simple",
  fixtures: {
    exports: [
      {
        _id: "exp-1",
        requestedOn: "2026-04-02T10:00:00.000Z",
        format: "JSON",
        size: "4.2 MB",
        status: "Ready",
      },
      {
        _id: "exp-2",
        requestedOn: "2026-05-06T15:30:00.000Z",
        format: "CSV",
        size: "1.8 MB",
        status: "Pending",
      },
    ],
  },
  tree: [
    table("Exports", "exports", {
      requestedOn: { name: "Requested", type: "date" },
      format: { name: "Format", type: "string" },
      size: { name: "Size", type: "string" },
      status: { name: "Status", type: "string", display: STATUS_BADGES },
    }),
  ],
};

/** The SaaS module's manifest: its platform side, and the Workspace side SaaS mode draws in its place. */
export const SAAS_MANIFEST: ModuleManifest = {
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
  tenant: {
    title: "Workspace",
    categories: [],
    pages: [
      SAAS_WORKSPACE_GENERAL,
      SAAS_WORKSPACE_MEMBERS,
      SAAS_WORKSPACE_BILLING,
      SAAS_WORKSPACE_EXPORT,
    ],
  },
};
