const PLAN_BADGE = {
  kind: "badge",
  items: [
    { value: "starter", label: "Starter", tone: "neutral" },
    { value: "team", label: "Team", tone: "info" },
    { value: "business", label: "Business", tone: "primary" },
    { value: "enterprise", label: "Enterprise", tone: "success" },
  ],
};

const REGION_BADGE = {
  kind: "badge",
  items: [
    { value: "EMEA", label: "EMEA", tone: "primary" },
    { value: "Americas", label: "Americas", tone: "info" },
    { value: "APAC", label: "APAC", tone: "warning" },
  ],
};

const STATUS_ITEMS = [
  { value: "active", label: "Active" },
  { value: "trial", label: "Trial" },
  { value: "past_due", label: "Past due" },
  { value: "churned", label: "Churned" },
];

const STATUS_PILL = {
  type: "status_pill",
  options: {
    tones: {
      active: "success",
      trial: "info",
      past_due: "warning",
      churned: "error",
    },
    subField: "statusNote",
    liveValues: ["trial"],
  },
};

/** @internal */
export const FEATURE_COLUMNS = {
  name: {
    name: "Account",
    size: 140,
    type: "string",
    order: 1,
    sortable: true,
    display: {
      type: "identity",
      options: {
        icon: "i-ph-buildings",
        subtitleField: "contactEmail",
        badges: [
          { field: "status", equals: "trial", label: "Trial", tone: "info" },
        ],
      },
    },
  },
  plan: {
    name: "Plan",
    size: 125,
    type: "string",
    order: 2,
    sortable: true,
    filterable: true,
    display: PLAN_BADGE,
  },
  status: {
    name: "Status",
    size: 125,
    type: "select",
    order: 3,
    sortable: true,
    filterable: true,
    typeOptions: { items: STATUS_ITEMS },
    display: STATUS_PILL,
  },
  mrr: {
    name: "MRR",
    size: 100,
    type: "number",
    order: 4,
    sortable: true,
    display: { kind: "price", currency: "EUR", unit: "major" },
  },
  seats: {
    name: "Seats",
    size: 150,
    type: "number",
    order: 5,
    sortable: true,
    display: {
      type: "progress",
      options: { doneField: "seatsUsed", totalField: "seats" },
    },
  },
  renewsAt: {
    name: "Renews",
    type: "date",
    order: 6,
    size: 125,
    sortable: true,
  },
  active: {
    name: "Live",
    size: 110,
    type: "boolean",
    order: 7,
    display: {
      type: "indicator",
      options: {
        onLabel: "Live",
        offLabel: "Paused",
        onIcon: "i-ph-check-circle",
        offIcon: "i-ph-pause-circle",
      },
    },
  },
  tags: {
    name: "Tags",
    type: "tags",
    order: 8,
    size: 130,
    display: { type: "pills" },
  },
  region: {
    name: "Region",
    type: "string",
    order: 9,
    isVisible: false,
    filterable: true,
    display: REGION_BADGE,
  },
  contactName: { name: "Contact", type: "string", order: 10, isVisible: false },
  contactRole: { name: "Role", type: "string", order: 11, isVisible: false },
  note: { name: "Note", type: "string", order: 12, isVisible: false },
};

/** @internal */
export const TYPE_COLUMNS = {
  name: { name: "string", type: "string", order: 1, sortable: true },
  seats: { name: "number", type: "number", order: 2 },
  mrr: {
    name: "price",
    type: "number",
    order: 3,
    display: { kind: "price", currency: "EUR", unit: "major" },
  },
  usageRate: { name: "percentage", type: "percentage", order: 4 },
  supportTime: {
    name: "string_time",
    type: "string_time",
    order: 5,
  },
  active: { name: "boolean", type: "boolean", order: 6 },
  plan: {
    name: "select",
    type: "string",
    order: 7,
    display: PLAN_BADGE,
  },
  renewsAt: { name: "date", type: "date", order: 8 },
  contactEmail: { name: "email", type: "email", order: 9 },
  website: { name: "url", type: "url", order: 10 },
  phone: { name: "phone", type: "phone", order: 11 },
  iban: { name: "iban", type: "iban", order: 12 },
  bic: { name: "bic", type: "bic", order: 13 },
  vatNumber: { name: "vat_number", type: "vat_number", order: 14 },
  companyNumber: {
    name: "company_number",
    size: 190,
    type: "company_number",
    order: 15,
    typeOptions: { country: "BE" },
  },
  passcode: { name: "password", type: "password", order: 16 },
  brandColor: { name: "color", type: "color", order: 17 },
  summary: { name: "rich_text", type: "rich_text", order: 18 },
  contract: { name: "file", type: "file", order: 19 },
  logo: { name: "image", type: "image", order: 20 },
  owner: {
    name: "relation",
    type: "relation",
    order: 21,
    typeOptions: {
      rows: "fixture:people",
      keyMapping: { label: "name", value: "id" },
    },
  },
  category: {
    name: "cascader_relation",
    size: 270,
    type: "cascader_relation",
    order: 22,
    typeOptions: {
      rows: "fixture:categories",
      keyMapping: { label: "name", value: "id", parent: "parent" },
    },
  },
  address: { name: "address", type: "address", order: 23 },
  online: { name: "status", type: "status", order: 24 },
  lineItems: {
    name: "array",
    type: "array",
    order: 25,
    typeOptions: {
      of: { sku: "string", quantity: { type: "number", label: "Qty" } },
    },
  },
  headers: { name: "key_value", type: "key_value", order: 26 },
  apiKey: { name: "secret", type: "secret", order: 27 },
  config: {
    name: "code",
    type: "code",
    order: 28,
    typeOptions: { language: "json" },
  },
  tags: { name: "tags", type: "tags", order: 29 },
  contactName: {
    name: "two_line display",
    size: 190,
    type: "string",
    order: 30,
    display: { type: "two_line", options: { subField: "contactRole" } },
  },
  lastSeenAt: {
    name: "relative_date display",
    size: 190,
    type: "date",
    order: 31,
    display: {
      type: "relative_date",
      options: {
        style: "relative",
        nowWithinMs: 3_600_000,
        nowLabel: "Just now",
      },
    },
  },
  usage30d: {
    name: "sparkline display",
    size: 190,
    type: "string",
    order: 32,
    display: {
      type: "sparkline",
      options: { field: "usage30d", tone: "success" },
    },
  },
  responseMs: {
    name: "duration display",
    size: 190,
    type: "number",
    order: 33,
    display: { type: "duration", options: { unit: "ms" } },
  },
  storageBytes: {
    name: "bytes display",
    size: 190,
    type: "number",
    order: 34,
    display: { type: "bytes" },
  },
  note: {
    name: "string display",
    size: 190,
    type: "string",
    order: 35,
    display: { type: "string" },
  },
  accountCode: {
    name: "mono display",
    type: "string",
    order: 36,
    display: { type: "mono", options: { copy: true } },
  },
};
