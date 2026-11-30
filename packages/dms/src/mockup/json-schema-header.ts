import { ButtonVariant } from "@antelopejs/interface-dms/base/types/button";
import { TONES } from "@antelopejs/interface-dms/base/types/tone";
import type { JsonObject } from "./model";

const CONFIRM_IMPACT: JsonObject = {
  type: "object",
  required: ["icon", "label"],
  additionalProperties: false,
  description: "One dependent the action affects, listed above the buttons.",
  properties: {
    icon: { type: "string" },
    label: { type: "string" },
    count: { type: ["number", "string"] },
  },
};

const HEADER_ACTION_CONFIRM: JsonObject = {
  type: "object",
  required: ["title"],
  additionalProperties: false,
  description:
    "The dialog the button asks in before it goes, as a fixed ConfirmDialog writes it; confirming opens its target, cancelling stays. A dialog the server words ({ from }), its fields and its component are code.",
  properties: {
    title: { type: "string" },
    description: { type: "string" },
    params: {
      type: "object",
      additionalProperties: { type: ["string", "number"] },
      description: "Values the texts are interpolated with: {name}.",
    },
    icon: { type: "string" },
    color: { enum: [...TONES] },
    confirmLabel: { type: "string" },
    cancelLabel: { type: "string" },
    impact: { type: "array", items: CONFIRM_IMPACT },
    blocked: {
      type: "boolean",
      description: "The action cannot run: the dialog only explains why.",
    },
    confirmText: {
      type: "string",
      description: "Text the user types to confirm.",
    },
    confirmTextCaseInsensitive: { type: "boolean" },
  },
};

/** A button right of a page's title, as a spec page writes it. */
export const HEADER_ACTION: JsonObject = {
  type: "object",
  required: ["label"],
  additionalProperties: false,
  description:
    "A button right of the page title, as a PageHeaderButton of DefaultLayout({ headerActions }) writes it: its look, the page of the mockup it opens and the dialog it asks in first.",
  properties: {
    label: { type: "string" },
    icon: { type: "string", description: "An icon name, e.g. i-ph-plus." },
    color: { enum: [...TONES] },
    variant: { enum: Object.values(ButtonVariant) },
    target: {
      type: "object",
      required: ["type", "url"],
      additionalProperties: false,
      description:
        'The page of the mockup the button opens: { "type": "page", "url": "page:<id>" }.',
      properties: {
        type: { const: "page" },
        url: { type: "string", pattern: "^page:" },
      },
    },
    confirm: HEADER_ACTION_CONFIRM,
  },
};
