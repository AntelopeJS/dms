import type { JsonValue } from "../../json";
import type { BlockSample } from "../block-registry";

const COMPANY_GROUP: JsonValue = {
  id: "identity",
  label: "Identity",
  description: "How the account appears on invoices",
  fields: [
    {
      id: "name",
      label: "Company name",
      type: "string",
      required: true,
      hint: "The legal name, as printed on invoices",
    },
    {
      id: "contactEmail",
      label: "Billing email",
      type: "email",
      description: "Invoices and payment reminders are sent here",
    },
    {
      id: "notes",
      label: "Internal notes",
      type: "string",
      component: { componentName: "dms-input-textarea", options: { rows: 3 } },
    },
    {
      id: "accountCode",
      label: "Account code",
      type: "string",
      disabled: true,
    },
  ],
};

const BILLING_GROUP: JsonValue = {
  id: "plan",
  label: "Plan and amounts",
  fields: [
    {
      id: "plan",
      label: "Plan",
      type: "select",
      required: true,
      component: {
        componentName: "dms-segmented-select",
        options: {
          items: [
            { value: "starter", label: "Starter" },
            { value: "team", label: "Team" },
            { value: "business", label: "Business" },
          ],
        },
      },
    },
    { id: "seats", label: "Seats", type: "number" },
    {
      id: "mrr",
      label: "Monthly price",
      type: "price",
      hint: "Billed in euros",
    },
    { id: "discount", label: "Discount", type: "percentage" },
    {
      id: "cycle",
      label: "Billing cycle",
      type: "select",
      component: {
        componentName: "dms-radio-group",
        options: {
          items: [
            { value: "monthly", label: "Monthly" },
            { value: "annual", label: "Annual" },
          ],
        },
      },
    },
    {
      id: "channel",
      label: "Reminder channel",
      type: "select",
      component: {
        componentName: "dms-input-select",
        options: {
          items: [
            { value: "email", label: "Email" },
            { value: "sms", label: "Text message" },
            { value: "post", label: "Post" },
          ],
          placeholder: "Pick a channel",
        },
      },
    },
    { id: "autoRenew", label: "Renews automatically", type: "boolean" },
    { id: "renewsAt", label: "Renewal date", type: "date" },
    {
      id: "trialRange",
      label: "Trial period",
      type: "date",
      component: { componentName: "dms-date-picker-range", options: {} },
    },
  ],
};

const RESOURCES_GROUP: JsonValue = {
  id: "resources",
  label: "Links and files",
  fields: [
    { id: "website", label: "Website", type: "url" },
    { id: "contract", label: "Signed contract", type: "file" },
    { id: "logo", label: "Logo", type: "image" },
    {
      id: "lineItems",
      label: "Line items",
      type: "array",
      component: {
        componentName: "dms-input-repeater",
        options: {
          addLabel: "Add item",
          columns: [
            {
              id: "sku",
              label: "SKU",
              type: "string",
              component: { componentName: "dms-input-text", options: {} },
            },
            {
              id: "quantity",
              label: "Quantity",
              type: "number",
              component: { componentName: "dms-input-number", options: {} },
            },
          ],
        },
      },
    },
    {
      id: "headers",
      label: "Custom headers",
      type: "key_value",
      component: {
        componentName: "dms-key-value",
        options: {
          addLabel: "Add header",
          value: {
            type: "string",
            component: { componentName: "dms-input-text", options: {} },
          },
        },
      },
    },
  ],
};

const FORM_RECORD: JsonValue = {
  name: "Atelier Brun",
  contactEmail: "claire@atelier-brun.example",
  notes: "Asked for an annual plan before renewing.",
  accountCode: "ACC-04217",
  plan: "business",
  seats: 12,
  mrr: 124000,
  discount: 0.1,
  cycle: "annual",
  channel: "email",
  autoRenew: true,
  renewsAt: "2027-01-04",
  website: "https://atelier-brun.example",
  lineItems: [
    { sku: "SEAT-12", quantity: 12 },
    { sku: "SUPPORT-PRO", quantity: 1 },
  ],
  headers: { region: "eu-west", tier: "business" },
};

const FORM_SECTIONS: JsonValue = [
  {
    id: "company",
    label: "Company",
    icon: "i-ph-buildings",
    navGroup: "Account",
    description: "Who the account belongs to",
    fields: [COMPANY_GROUP],
  },
  {
    id: "billing",
    label: "Billing",
    icon: "i-ph-credit-card",
    navGroup: "Account",
    description: "What the account pays and when",
    fields: [BILLING_GROUP],
  },
  {
    id: "resources",
    label: "Resources",
    icon: "i-ph-paperclip",
    navGroup: "Workspace",
    description: "Documents and structured data",
    fields: [RESOURCES_GROUP],
  },
];

const FORM_BASE = {
  title: "Account settings",
  description: "Everything we hold about this account",
  fetchUrl: "fixture:record",
  submitUrl: "fixture:record",
  submitLabel: "Create account",
  saveMode: "footer",
  kind: "create",
};

/** @internal */
export const FORM_SAMPLE: BlockSample = {
  label: "Sections",
  options: { ...FORM_BASE, sections: FORM_SECTIONS, sectionNav: "side" },
  fixtures: { record: FORM_RECORD },
  variants: [
    {
      id: "flat",
      label: "Flat",
      options: {
        ...FORM_BASE,
        fields: [COMPANY_GROUP, BILLING_GROUP, RESOURCES_GROUP],
      },
      fixtures: { record: FORM_RECORD },
    },
    {
      id: "horizontal",
      label: "Horizontal",
      options: {
        ...FORM_BASE,
        fieldsOrientation: "horizontal",
        fields: [COMPANY_GROUP, BILLING_GROUP],
      },
      fixtures: { record: FORM_RECORD },
    },
    {
      id: "loading",
      label: "Loading",
      loading: true,
      options: { ...FORM_BASE, sections: FORM_SECTIONS, sectionNav: "side" },
      fixtures: { record: FORM_RECORD },
    },
  ],
};
