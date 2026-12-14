import {
  DOCK_CARD_DEFAULT_HEIGHT,
  MAX_DOCK_WIDGETS,
  MAX_TOP_BAR_ACTIONS,
  POPOVER_DEFAULT_HEIGHT,
} from "./chrome-model";
import { SKETCH_HEIGHT_DESCRIPTION } from "./json-schema-sketch";
import type { JsonObject } from "./model";
import { SLUG_PATTERN } from "./slug";
import {
  CHROME_SKETCH_MAX_HEIGHT,
  SKETCH_MAX_SOURCE,
  SKETCH_MIN_HEIGHT,
} from "./sketch-limits";

const ID: JsonObject = {
  type: "string",
  pattern: SLUG_PATTERN.source,
};

const ICON: JsonObject = {
  type: "string",
  minLength: 1,
  description: "An icon name, e.g. i-ph-tray.",
};

const HTML: JsonObject = { type: "string", maxLength: SKETCH_MAX_SOURCE };
const CSS: JsonObject = { type: "string", maxLength: SKETCH_MAX_SOURCE };

function height(fallback: number): JsonObject {
  return {
    type: "integer",
    minimum: SKETCH_MIN_HEIGHT,
    maximum: CHROME_SKETCH_MAX_HEIGHT,
    default: fallback,
    description: SKETCH_HEIGHT_DESCRIPTION,
  };
}

/** A sketch a click opens under its button, or above the dock. */
const POPOVER: JsonObject = {
  type: "object",
  required: ["html"],
  additionalProperties: false,
  description:
    "A small sketch a click opens in a popover. It follows the sketch rules: static HTML and CSS, drawn in a sandboxed frame.",
  properties: {
    html: HTML,
    css: CSS,
    height: height(POPOVER_DEFAULT_HEIGHT),
  },
};

/** The `topBar` of a spec: the actions it adds to the dashboard's top bar. */
export const TOP_BAR_SCHEMA: JsonObject = {
  type: "object",
  required: ["actions"],
  additionalProperties: false,
  description:
    "What the mockup adds to the dashboard's top bar, drawn in every page of the mockup after the header actions of the installed modules.",
  properties: {
    actions: {
      type: "array",
      maxItems: MAX_TOP_BAR_ACTIONS,
      description:
        "Buttons of the top bar, as registerHeaderAction registers them, in order. Each opens a page of the mockup (target) or a sketch under the button (popover).",
      items: {
        type: "object",
        required: ["id", "icon", "label"],
        additionalProperties: false,
        oneOf: [{ required: ["target"] }, { required: ["popover"] }],
        properties: {
          id: { ...ID, description: "Unique among the top bar's actions." },
          icon: ICON,
          label: {
            type: "string",
            minLength: 1,
            description: "The tooltip and the accessible name of the button.",
          },
          badge: {
            description:
              'A dot, or a count of at least 1, drawn on the icon: "dot" or an integer.',
            oneOf: [{ const: "dot" }, { type: "integer", minimum: 1 }],
          },
          target: {
            type: "object",
            required: ["type", "url"],
            additionalProperties: false,
            description:
              'The page of the mockup the click opens: { "type": "page", "url": "page:<id>" }. Not with `popover`.',
            properties: {
              type: { const: "page" },
              url: { type: "string", pattern: "^page:" },
            },
          },
          popover: {
            ...POPOVER,
            description:
              "The sketch the click opens under the button. Not with `target`.",
          },
        },
      },
    },
  },
};

/** The `dock` of a spec: the widgets it adds to the dashboard's dock. */
export const DOCK_SCHEMA: JsonObject = {
  type: "object",
  required: ["widgets"],
  additionalProperties: false,
  description:
    "What the mockup adds to the dashboard's dock, drawn in every page of the mockup after the app widgets of the installed modules.",
  properties: {
    widgets: {
      type: "array",
      maxItems: MAX_DOCK_WIDGETS,
      description:
        "Chips of the dock, as useAppWidgets().register registers them, in order. A chip unfolds its card (html, css, height) on hover or focus.",
      items: {
        type: "object",
        required: ["id", "icon", "label", "html"],
        additionalProperties: false,
        properties: {
          id: { ...ID, description: "Unique among the dock's widgets." },
          icon: ICON,
          label: {
            type: "string",
            minLength: 1,
            description: "The tooltip and the accessible name of the chip.",
          },
          badge: {
            const: "dot",
            description: 'A dot drawn on the chip: only "dot".',
          },
          html: { ...HTML, description: "The card the chip unfolds." },
          css: CSS,
          height: height(DOCK_CARD_DEFAULT_HEIGHT),
          popover: {
            ...POPOVER,
            description:
              "A second sketch the click on the chip opens in a popover above the dock.",
          },
        },
      },
    },
  },
};
