import type { JsonValue } from "../../json";
import type { BlockSample } from "../block-registry";

const RESOURCE_FORM_FIELDS: JsonValue = [
  {
    id: "identity",
    label: "Account",
    description: "What the account is called and who runs it",
    fields: [
      {
        id: "name",
        label: "Company name",
        type: "string",
        required: true,
        hint: "The legal name, as printed on invoices",
      },
      { id: "contactEmail", label: "Billing email", type: "email" },
      {
        id: "accountCode",
        label: "Account code",
        type: "string",
        disabled: true,
      },
    ],
  },
  {
    id: "plan",
    label: "Plan",
    fields: [
      {
        id: "plan",
        label: "Plan",
        type: "select",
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
      { id: "renewsAt", label: "Renewal date", type: "date" },
      { id: "autoRenew", label: "Renews automatically", type: "boolean" },
    ],
  },
];

const RESOURCE_FORM_RECORD: JsonValue = {
  name: "Atelier Brun",
  contactEmail: "claire@atelier-brun.example",
  accountCode: "ACC-04217",
  plan: "business",
  seats: 12,
  renewsAt: "2027-01-04",
  autoRenew: true,
};

const RESOURCE_FORM_BASE = {
  title: "Account",
  description: "The row of the accounts table, as its form shows it",
  fetchUrl: "fixture:record",
  fields: RESOURCE_FORM_FIELDS,
};

/** @internal */
export const RESOURCE_FORM_SAMPLE: BlockSample = {
  label: "View",
  options: { ...RESOURCE_FORM_BASE, mode: "view" },
  fixtures: { record: RESOURCE_FORM_RECORD },
  variants: [
    {
      id: "edit",
      label: "Edit",
      options: { ...RESOURCE_FORM_BASE, mode: "edit" },
      fixtures: { record: RESOURCE_FORM_RECORD },
    },
    {
      id: "new",
      label: "New",
      options: {
        ...RESOURCE_FORM_BASE,
        mode: "new",
        submitLabel: "Create account",
      },
      fixtures: { record: RESOURCE_FORM_RECORD },
    },
    {
      id: "loading",
      label: "Loading",
      loading: true,
      options: { ...RESOURCE_FORM_BASE, mode: "edit" },
      fixtures: { record: RESOURCE_FORM_RECORD },
    },
  ],
};
