import { ComponentBuilder } from "../component";
import { z } from "zod";
import {
  type BlockOptionsFor,
  type BlockSampleVariant,
  RegisterBlockType,
  ui,
} from "./block-registry";
import type { BaseComponentProps } from "./types";
import {
  blockActionsOption,
  blockCardOption,
  type BlockLinkAction,
} from "./display";
import { toneEnum } from "./internal/display";
import { TONES, type Tone } from "./types/tone";
import { CODE_BLOCK_LANGUAGES, type CodeBlockLanguage } from "./code-block";

/** Why a block is empty: see `EmptyStateVariant`. */
export const EMPTY_STATE_VARIANTS = [
  "no-data",
  "no-result",
  "no-access",
  "error",
] as const;

/** Why it is empty: sets the default icon, the well tone and the live role. */
export type EmptyStateVariant = (typeof EMPTY_STATE_VARIANTS)[number];

/** The sizes of an empty state. */
export const EMPTY_STATE_SIZES = ["sm", "md", "lg"] as const;

export type EmptyStateSize = (typeof EMPTY_STATE_SIZES)[number];

/** A snippet under the text of an empty state: the first call to make. */
export interface EmptyStateCode {
  /** The code, verbatim. */
  content: string;
  /** Highlighting language, as in `CodeBlock`. Defaults to `text`. */
  language?: CodeBlockLanguage;
  /** A button copies the code. Defaults to `true`. */
  copy?: boolean;
}

/** The options `EmptyState` takes. */
export interface EmptyStateProps extends BaseComponentProps {
  /** `$`-prefixed for an i18n key, like every text of the block. */
  title: string;
  description?: string;
  /** Defaults to `no-data`. */
  variant?: EmptyStateVariant;
  /** Overrides the variant's icon. */
  icon?: string;
  /** Overrides the variant's well tone. */
  tone?: Tone;
  /** Hatched panel behind the content. */
  hatched?: boolean;
  /** Defaults to `md`. */
  size?: EmptyStateSize;
  /** Buttons under the text; the first one is drawn as the main action. */
  actions?: BlockLinkAction[];
  /** A snippet between the text and the actions ("send your first email"). */
  code?: EmptyStateCode;
  /** Card surface around it; turn it off inside a `Card` block. */
  card?: boolean;
}

const EMPTY_STATE_COMPONENT_NAME = "dms-empty-state-block";
const EMPTY_STATE_ICON = "i-ph-tray";
const EMPTY_STATE_DEFAULTS = {
  variant: "no-data",
  size: "md",
  card: true,
} as const;

/**
 * EmptyState — an icon well, a title, a short explanation and the actions
 * that fit the case: a first-run page, a section with nothing in it yet, a
 * page the viewer cannot use.
 *
 * @example
 * ```typescript
 * EmptyState({
 *   title: "No invoices yet",
 *   description: "Invoices appear here once a customer is billed.",
 *   actions: [{ label: "Create an invoice", to: "/sales/invoices/new" }],
 * })
 * ```
 *
 * @docsApi
 */
export function EmptyState(
  options: EmptyStateProps,
): ComponentBuilder<EmptyStateProps> {
  return new ComponentBuilder<EmptyStateProps>(EMPTY_STATE_COMPONENT_NAME)
    .options({ ...EMPTY_STATE_DEFAULTS, ...options })
    .meta({
      name: options.title || "Empty state",
      icon: options.icon || EMPTY_STATE_ICON,
    });
}

const EmptyStateCodeSchema = z.object({
  content: ui(z.string(), { label: "Code", widget: "textarea" }),
  language: ui(z.enum(CODE_BLOCK_LANGUAGES).optional(), {
    label: "Language",
    widget: "select",
  }),
  copy: ui(z.boolean().optional(), { label: "Copy button", widget: "switch" }),
}) satisfies BlockOptionsFor<EmptyStateCode>;

/** The options `EmptyState` accepts. */
export const EmptyStateSchema = z.object({
  title: ui(z.string().describe("Title of the empty state."), {
    label: "Title",
    group: "content",
    initial: "Nothing here yet",
  }),
  description: ui(
    z.string().optional().describe("Short explanation under the title."),
    {
      label: "Description",
      group: "content",
      widget: "textarea",
    },
  ),
  actions: blockActionsOption("Buttons under the text; the first one leads."),
  code: ui(
    EmptyStateCodeSchema.optional().describe(
      "A snippet between the text and the actions.",
    ),
    { label: "Code snippet", group: "content" },
  ),
  variant: ui(
    z
      .enum(EMPTY_STATE_VARIANTS)
      .default(EMPTY_STATE_DEFAULTS.variant)
      .describe("Why it is empty; sets the icon and the tone."),
    {
      label: "Variant",
      group: "appearance",
      widget: "select",
      valueLabels: {
        "no-data": "No data yet",
        "no-result": "No result",
        "no-access": "No access",
        error: "Error",
      },
    },
  ),
  icon: ui(z.string().optional().describe("Overrides the variant's icon."), {
    label: "Icon",
    group: "appearance",
    widget: "icon",
  }),
  tone: ui(
    toneEnum(TONES)
      .optional()
      .describe(
        "Colour of the icon; neutral, or the error colour for the error variant, when left out.",
      ),
    {
      label: "Tone",
      group: "appearance",
      widget: "select",
    },
  ),
  size: ui(
    z
      .enum(EMPTY_STATE_SIZES)
      .default(EMPTY_STATE_DEFAULTS.size)
      .describe(
        "How much room the block takes, and how large its icon and texts are.",
      ),
    {
      label: "Size",
      group: "appearance",
      widget: "segmented",
    },
  ),
  hatched: ui(z.boolean().optional().describe("Hatched panel behind it."), {
    label: "Hatched",
    group: "appearance",
    widget: "switch",
  }),
  card: blockCardOption(EMPTY_STATE_DEFAULTS.card),
}) satisfies BlockOptionsFor<EmptyStateProps>;

const EMPTY_STATE_TABS_ON_VARIANT_ICON: BlockSampleVariant[] = [
  {
    id: "no-result",
    label: "No result",
    options: {
      variant: "no-result",
      title: "No invoices match",
      description: "Try another search or clear the filters.",
      actions: [{ label: "Clear filters", to: "#" }],
    },
  },
  {
    id: "no-access",
    label: "No access",
    options: {
      variant: "no-access",
      title: "You cannot see invoices",
      description: "Ask an admin of the workspace for the Billing role.",
      actions: [{ label: "Request access", to: "#" }],
    },
  },
  {
    id: "error",
    label: "Error",
    options: {
      variant: "error",
      title: "Invoices did not load",
      description: "The billing service did not answer in time.",
      actions: [{ label: "Try again", to: "#" }],
    },
  },
  {
    id: "small",
    label: "Small",
    options: {
      size: "sm",
      title: "No invoices yet",
      description: "Invoices appear here after your first billing cycle.",
      actions: [{ label: "Create invoice", to: "#" }],
    },
  },
  {
    id: "unframed",
    label: "Unframed",
    options: {
      card: false,
      title: "No invoices yet",
      description: "Invoices appear here after your first billing cycle.",
      actions: [{ label: "Create invoice", to: "#" }],
    },
  },
];

RegisterBlockType({
  type: "EmptyState",
  componentName: EMPTY_STATE_COMPONENT_NAME,
  schema: EmptyStateSchema,
  meta: {
    name: "Empty state",
    icon: EMPTY_STATE_ICON,
    description: "Says why there is nothing here, and what to do next.",
    group: "content",
    level: "molecule",
    madeOf: ["card", "button"],
  },
  sample: {
    options: {
      title: "No invoices yet",
      description: "Invoices appear here after your first billing cycle.",
      icon: "i-ph-receipt",
      tone: "primary",
      hatched: true,
      actions: [{ label: "Create invoice", to: "#" }],
      code: {
        content: "curl -X POST api.example.com/v1/invoices",
        language: "shell",
      },
    },
    label: "No data",
    variants: EMPTY_STATE_TABS_ON_VARIANT_ICON,
  },
});
