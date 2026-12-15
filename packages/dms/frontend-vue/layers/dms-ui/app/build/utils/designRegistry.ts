import type { JsonValue } from "../../../../dms-core/app/types/json";
import type { AtomName } from "./atomKey";

/** One variant of a public atom, as the Design system tab draws it. */
export interface RegistryVariant {
  atom: AtomName;
  variant: string;
}

export type RegistryFamilyId =
  | "buttons"
  | "badges"
  | "statuses"
  | "inputs"
  | "tabs"
  | "segmented"
  | "cards"
  | "tables"
  | "kpis";

/** The states a sample is drawn in: hover and focus by the atom's own CSS, disabled and loading by its props, invalid by its field's error, readonly by the display a read-only field shows. */
export type SampleState =
  "rest" | "hover" | "focus" | "disabled" | "loading" | "invalid" | "readonly";

/** A run of variants a card sets apart under a heading. */
export interface RegistryGroup {
  id: string;
  variants: RegistryVariant[];
}

export interface RegistryFamily {
  id: RegistryFamilyId;
  variants: RegistryVariant[];
  /** The states each variant is drawn in, side by side. */
  states: SampleState[];
  /** The variants by heading, in the order the card draws them: `variants` flattened. */
  groups?: RegistryGroup[];
  /** The `atom:variant` keys drawn once, across every state column, for a row whose sample is wider than one cell (the button sizes). */
  spanning?: string[];
}

export type InputFamilyId =
  "text" | "numbers" | "dates" | "choices" | "links" | "structures";

/**
 * One input the dashboard form draws. `component` is the name of the control
 * in `FormComponents` that `type`'s data type declares, `options` and `value`
 * what the preview hands it, an option or a text written `$key` an i18n key.
 * `states` are the ones the inspector draws after rest; a state a control has
 * no look for is left out.
 */
export interface InputRow {
  variant: string;
  /** The data type the form draws it for; none for the table's search field. */
  type?: string;
  /** The `FormComponents` name of the control; none for the table's search field. */
  component?: string;
  options?: Readonly<Record<string, JsonValue>>;
  value?: JsonValue;
  states: readonly SampleState[];
}

export interface InputFamily {
  id: InputFamilyId;
  rows: readonly InputRow[];
}

const SAMPLE = "$dms.mockup.design_system";
const CHOICES: JsonValue = ["a", "b", "c"].map((value) => ({
  label: `${SAMPLE}.sample_choice_${value}`,
  value,
}));
const CHOICES_DESCRIBED: JsonValue = ["a", "b", "c"].map((value) => ({
  label: `${SAMPLE}.sample_choice_${value}`,
  description: `${SAMPLE}.sample_choice_${value}_description`,
  value,
}));
const SEARCH_URL = "/design-system/never-fetched";

const FORM: readonly SampleState[] = [
  "hover",
  "focus",
  "disabled",
  "invalid",
  "readonly",
];
const NO_ERROR: readonly SampleState[] = [
  "hover",
  "focus",
  "disabled",
  "readonly",
];
const NO_DISPLAY: readonly SampleState[] = [
  "hover",
  "focus",
  "disabled",
  "invalid",
];
const CONTROL: readonly SampleState[] = ["hover", "focus", "disabled"];

/**
 * Every input the dashboard form draws, by family: each data type of
 * `@antelopejs/interface-dms` under the control it declares, one row per
 * display a type has (a boolean's switch, checkbox and card, a select's four).
 * The Inputs card and the inspector's states are read from it.
 */
export const INPUT_FAMILIES: readonly InputFamily[] = [
  {
    id: "text",
    rows: [
      {
        variant: "default",
        type: "string",
        component: "dms-input-text",
        value: "Atelier Brun",
        states: FORM,
      },
      { variant: "search", states: CONTROL },
      {
        variant: "textarea",
        type: "string",
        component: "dms-input-textarea",
        options: { rows: 2 },
        value: "Customer since 2021.",
        states: FORM,
      },
      {
        variant: "email",
        type: "email",
        component: "dms-input-email",
        value: "claire@atelier-brun.fr",
        states: FORM,
      },
      {
        variant: "password",
        type: "password",
        component: "dms-input-password",
        value: "demo-password",
        states: FORM,
      },
      {
        variant: "phone",
        type: "phone",
        component: "dms-input-phone",
        value: "+33612345678",
        states: NO_DISPLAY,
      },
      {
        variant: "iban",
        type: "iban",
        component: "dms-input-identifier",
        options: { identifier: "iban" },
        value: "FR7630006000011234567890189",
        states: FORM,
      },
      {
        variant: "bic",
        type: "bic",
        component: "dms-input-identifier",
        options: { identifier: "bic" },
        value: "BNPAFRPP",
        states: FORM,
      },
      {
        variant: "vat_number",
        type: "vat_number",
        component: "dms-input-identifier",
        options: { identifier: "vat_number" },
        value: "FR40303265045",
        states: FORM,
      },
      {
        variant: "company_number",
        type: "company_number",
        component: "dms-input-identifier",
        options: { identifier: "company_number", country: "BE" },
        value: "0403170701",
        states: FORM,
      },
      {
        variant: "rich_text",
        type: "rich_text",
        component: "dms-rich-text",
        states: ["hover", "focus", "invalid"],
      },
      {
        variant: "secret",
        type: "secret",
        component: "dms-input-secret",
        options: { revealable: true, copyable: true },
        value: "demo-secret-3a21",
        states: NO_ERROR,
      },
      {
        variant: "code",
        type: "code",
        component: "dms-input-code",
        options: { language: "json", minLines: 2 },
        value: '{ "tier": "gold" }',
        states: FORM,
      },
      {
        variant: "tags",
        type: "tags",
        component: "dms-input-tags",
        value: ["gold", "vip"],
        states: FORM,
      },
    ],
  },
  {
    id: "numbers",
    rows: [
      {
        variant: "number",
        type: "number",
        component: "dms-input-number",
        options: { min: 0 },
        value: 14,
        states: FORM,
      },
      {
        variant: "price",
        type: "price",
        component: "dms-input-number",
        options: { min: 0, step: 1, unit: "minor", currency: "EUR" },
        value: 124000,
        states: FORM,
      },
      {
        variant: "percentage",
        type: "percentage",
        component: "dms-input-percentage",
        options: { min: 0, max: 100, step: 0.01 },
        value: 20,
        states: FORM,
      },
    ],
  },
  {
    id: "dates",
    rows: [
      {
        variant: "date",
        type: "date",
        component: "dms-date-picker",
        value: "2026-03-14",
        states: FORM,
      },
      {
        variant: "date_range",
        type: "date",
        component: "dms-date-picker",
        options: { range: true },
        value: { start: "2026-03-02", end: "2026-03-18" },
        states: FORM,
      },
      {
        variant: "string_time",
        type: "string_time",
        component: "dms-input-time",
        value: 5400,
        states: FORM,
      },
    ],
  },
  {
    id: "choices",
    rows: [
      {
        variant: "switch",
        type: "boolean",
        component: "dms-input-switch",
        options: { label: `${SAMPLE}.sample_switch` },
        value: true,
        states: ["hover", "focus", "disabled", "readonly"],
      },
      {
        variant: "checkbox",
        type: "boolean",
        component: "dms-input-checkbox",
        options: { label: `${SAMPLE}.sample_checkbox` },
        value: true,
        states: ["hover", "focus", "disabled", "readonly"],
      },
      {
        variant: "boolean_card",
        type: "boolean",
        component: "dms-boolean-card",
        options: {
          label: `${SAMPLE}.sample_switch`,
          description: `${SAMPLE}.sample_switch_description`,
          icon: "i-ph-bell",
        },
        value: true,
        states: CONTROL,
      },
      {
        variant: "dropdown",
        type: "select",
        component: "dms-input-select",
        options: { items: CHOICES },
        value: "b",
        states: FORM,
      },
      {
        variant: "cards",
        type: "select",
        component: "dms-choice-cards",
        options: { items: CHOICES_DESCRIBED, columns: 3 },
        value: "b",
        states: FORM,
      },
      {
        variant: "segmented",
        type: "select",
        component: "dms-segmented-select",
        options: { items: CHOICES },
        value: "b",
        states: FORM,
      },
      {
        variant: "radio",
        type: "select",
        component: "dms-radio-group",
        options: { items: CHOICES_DESCRIBED },
        value: "b",
        states: FORM,
      },
      {
        variant: "color",
        type: "color",
        component: "dms-input-color",
        states: FORM,
      },
      {
        variant: "status",
        type: "status",
        component: "dms-input-checkbox",
        options: { label: `${SAMPLE}.sample_status_online` },
        value: true,
        states: ["hover", "focus", "disabled", "readonly"],
      },
    ],
  },
  {
    id: "links",
    rows: [
      {
        variant: "url",
        type: "url",
        component: "dms-input-text",
        options: { placeholder: "https://" },
        value: "https://atelier-brun.fr",
        states: FORM,
      },
      {
        variant: "relation",
        type: "relation",
        component: "dms-input-relation",
        options: {
          searchUrl: SEARCH_URL,
          initialValue: { label: "Atelier Brun", value: "atelier-brun" },
        },
        value: "atelier-brun",
        states: NO_DISPLAY,
      },
      {
        variant: "cascader_relation",
        type: "cascader_relation",
        component: "dms-input-cascader",
        options: { searchUrl: SEARCH_URL },
        states: NO_DISPLAY,
      },
    ],
  },
  {
    id: "structures",
    rows: [
      {
        variant: "file",
        type: "file",
        component: "dms-input-file",
        states: NO_DISPLAY,
      },
      {
        variant: "image",
        type: "image",
        component: "dms-input-image",
        states: NO_DISPLAY,
      },
      {
        variant: "array",
        type: "array",
        component: "dms-input-repeater",
        options: {
          columns: [
            {
              id: "label",
              label: `${SAMPLE}.sample_col_client`,
              type: "string",
              component: { componentName: "dms-input-text", options: {} },
            },
          ],
        },
        value: [{ label: "Atelier Brun" }],
        states: CONTROL,
      },
      {
        variant: "key_value",
        type: "key_value",
        component: "dms-key-value",
        options: {
          value: {
            component: { componentName: "dms-input-text", options: {} },
          },
        },
        value: { tier: "gold" },
        states: CONTROL,
      },
      {
        variant: "address",
        type: "address",
        component: "dms-input-address",
        states: NO_DISPLAY,
      },
    ],
  },
];

/** The row of each input variant, by its id. */
export const INPUT_ROWS: ReadonlyMap<string, InputRow> = new Map(
  INPUT_FAMILIES.flatMap((family) => family.rows).map((row) => [
    row.variant,
    row,
  ]),
);

const inputVariant = (row: InputRow): RegistryVariant => ({
  atom: "input",
  variant: row.variant,
});

/**
 * The atoms of the Components canvas, the closed list of D14 and the public
 * atoms the blocks render, each with the variants the DMS blocks render and
 * the ones a project commonly picks. Variant ids are the ones the preview
 * reports and the mockup counts: `<colour>-<variant>` for buttons and badges,
 * the tone for statuses, `table` for a table's tabs.
 */
export const REGISTRY_FAMILIES: readonly RegistryFamily[] = [
  {
    id: "buttons",
    variants: [
      { atom: "button", variant: "primary-default" },
      { atom: "button", variant: "primary-soft" },
      { atom: "button", variant: "neutral-outline" },
      { atom: "button", variant: "neutral-ghost" },
      { atom: "button", variant: "primary-subtle" },
      { atom: "button", variant: "neutral-link" },
      { atom: "button", variant: "primary-default-icon" },
      { atom: "button", variant: "primary-default-sizes" },
    ],
    states: ["rest", "hover", "focus", "disabled", "loading"],
    spanning: ["button:primary-default-sizes"],
  },
  {
    id: "badges",
    variants: [
      { atom: "badge", variant: "primary-default" },
      { atom: "badge", variant: "success-solid" },
      { atom: "badge", variant: "neutral-outline" },
      { atom: "badge", variant: "primary-soft" },
      { atom: "badge", variant: "neutral-subtle" },
      { atom: "badge", variant: "primary-default-icon" },
    ],
    states: ["rest"],
  },
  {
    id: "statuses",
    variants: [
      { atom: "status", variant: "success" },
      { atom: "status", variant: "warning" },
      { atom: "status", variant: "error" },
      { atom: "status", variant: "primary" },
      { atom: "status", variant: "secondary" },
      { atom: "status", variant: "neutral" },
      { atom: "status", variant: "info" },
      { atom: "status", variant: "success-live" },
      { atom: "status", variant: "warning-outline" },
      { atom: "status", variant: "neutral-text" },
    ],
    states: ["rest"],
  },
  {
    id: "inputs",
    variants: INPUT_FAMILIES.flatMap((family) => family.rows.map(inputVariant)),
    states: ["rest"],
    groups: INPUT_FAMILIES.map((family) => ({
      id: family.id,
      variants: family.rows.map(inputVariant),
    })),
  },
  {
    id: "tabs",
    variants: [{ atom: "tabs", variant: "table" }],
    states: ["rest"],
  },
  {
    id: "segmented",
    variants: [{ atom: "segmented", variant: "default" }],
    states: ["rest"],
  },
  {
    id: "cards",
    variants: [
      { atom: "card", variant: "default" },
      { atom: "card", variant: "elevated" },
    ],
    states: ["rest"],
  },
  {
    id: "tables",
    variants: [{ atom: "table", variant: "default" }],
    states: ["rest"],
  },
  {
    id: "kpis",
    variants: [{ atom: "kpi", variant: "default" }],
    states: ["rest"],
  },
];
