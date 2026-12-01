import {
  CUSTOM_LAYOUT_TYPE,
  type JsonObject,
  LAYOUT_ASIDE_DEFAULT_SIDE,
  LAYOUT_ASIDE_DEFAULT_WIDTH,
  LAYOUT_ASIDE_MAX_WIDTH,
  LAYOUT_ASIDE_MIN_WIDTH,
  LAYOUT_ASIDE_SIDES,
  LAYOUT_REGION_DEFAULT_HEIGHTS,
  MAX_LAYOUTS,
  MOCKUP_LAYOUTS,
  type MockupLayoutType,
  SLUG_PATTERN,
} from "./model";
import {
  LAYOUT_REGION_MIN_HEIGHT,
  SIDEBAR_WIDGET_MAX_HEIGHT,
  SKETCH_MAX_SOURCE,
} from "./sketch-limits";

const BOOLEAN: JsonObject = { type: "boolean" };

const FRAMED_LAYOUT_OPTIONS: JsonObject = {
  hideHeader: {
    ...BOOLEAN,
    description:
      "Leaves out the page header: its title, icon, description and buttons.",
  },
  fillHeight: {
    ...BOOLEAN,
    description:
      "The page fills the height of the frame, and its last block takes what is left.",
  },
};

/** The options each layout takes in a mockup, by its name. */
const LAYOUT_OPTIONS: Record<MockupLayoutType, JsonObject> = {
  default: {
    fullWidth: {
      ...BOOLEAN,
      default: true,
      description:
        "The blocks span the whole panel; false keeps them in a readable column.",
    },
    ...FRAMED_LAYOUT_OPTIONS,
  },
  "form-page": FRAMED_LAYOUT_OPTIONS,
  settings: FRAMED_LAYOUT_OPTIONS,
  empty: {
    hideBrand: {
      ...BOOLEAN,
      description:
        "Leaves out the app logo and the theme toggle above the page.",
    },
    hideFooter: {
      ...BOOLEAN,
      description: "Leaves out the footer under the page.",
    },
    fillHeight: {
      ...BOOLEAN,
      description:
        "The page fills the height of the window, and its last block takes what is left.",
    },
  },
};

/** The `layout` of a page. */
export const PAGE_LAYOUT: JsonObject = {
  description:
    'The layout the page is drawn and built in: "default" (DefaultLayout, the dashboard frame), "form-page" (FormPageLayout, the frame with a readable column), "settings" (SettingsLayout, the frame with the settings navigation) or "empty" (EmptyLayout, no sidebar, no top bar and no page header). A name, or { type, options } with the layout\'s options. { type: "custom", id } draws the page in the custom layout of `layouts` with that id. Absent, the page takes the dashboard frame, and a settings page the settings layout.',
  oneOf: [
    { enum: [...MOCKUP_LAYOUTS] },
    {
      type: "object",
      required: ["type", "id"],
      additionalProperties: false,
      properties: {
        type: { const: CUSTOM_LAYOUT_TYPE },
        id: {
          type: "string",
          pattern: SLUG_PATTERN.source,
          description: "The id of an entry of the spec's `layouts`.",
        },
      },
    },
    ...MOCKUP_LAYOUTS.map((type): JsonObject => ({
      type: "object",
      required: ["type"],
      additionalProperties: false,
      properties: {
        type: { const: type },
        options: {
          type: "object",
          additionalProperties: false,
          properties: LAYOUT_OPTIONS[type],
        },
      },
    })),
  ],
};

const REGION_PROPERTIES: JsonObject = {
  html: { type: "string", maxLength: SKETCH_MAX_SOURCE },
  css: { type: "string", maxLength: SKETCH_MAX_SOURCE },
};

function regionHeight(region: keyof typeof LAYOUT_REGION_DEFAULT_HEIGHTS) {
  return {
    type: "integer",
    minimum: LAYOUT_REGION_MIN_HEIGHT,
    maximum: SIDEBAR_WIDGET_MAX_HEIGHT,
    default: LAYOUT_REGION_DEFAULT_HEIGHTS[region],
    description: "The sketch's frame height, in pixels.",
  };
}

/** The `layouts` of a spec: the custom layouts its pages name. */
export const LAYOUTS_SCHEMA: JsonObject = {
  type: "array",
  maxItems: MAX_LAYOUTS,
  description:
    'Custom layouts a page names with layout: { "type": "custom", "id": <id> }, each drawn around the page from sketches: a header above it, an aside beside it and a footer under it. Each region follows the sketch rules: static HTML and CSS, drawn in a sandboxed frame. The build writes a layout as a layout of the project, never in the DMS.',
  items: {
    type: "object",
    required: ["id", "title"],
    additionalProperties: false,
    description: "Draws at least one of header, aside and footer.",
    anyOf: [
      { required: ["header"] },
      { required: ["aside"] },
      { required: ["footer"] },
    ],
    properties: {
      id: {
        type: "string",
        pattern: SLUG_PATTERN.source,
        description: "Unique among the layouts.",
      },
      title: { type: "string" },
      description: { type: "string" },
      dashboard: {
        ...BOOLEAN,
        default: true,
        description:
          "true keeps the dashboard's sidebar, top bar and page header around the page; false leaves them out, as EmptyLayout does.",
      },
      header: {
        type: "object",
        required: ["html"],
        additionalProperties: false,
        description: "Drawn above the page.",
        properties: { ...REGION_PROPERTIES, height: regionHeight("header") },
      },
      aside: {
        type: "object",
        required: ["html"],
        additionalProperties: false,
        description: "Drawn beside the page.",
        properties: {
          ...REGION_PROPERTIES,
          height: regionHeight("aside"),
          width: {
            type: "integer",
            minimum: LAYOUT_ASIDE_MIN_WIDTH,
            maximum: LAYOUT_ASIDE_MAX_WIDTH,
            default: LAYOUT_ASIDE_DEFAULT_WIDTH,
            description: "The aside's width, in pixels.",
          },
          side: {
            enum: [...LAYOUT_ASIDE_SIDES],
            default: LAYOUT_ASIDE_DEFAULT_SIDE,
            description:
              "The side of the page the aside is on: start is the left in a left-to-right language.",
          },
        },
      },
      footer: {
        type: "object",
        required: ["html"],
        additionalProperties: false,
        description: "Drawn under the page.",
        properties: { ...REGION_PROPERTIES, height: regionHeight("footer") },
      },
    },
  },
};
