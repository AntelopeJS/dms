import {
  type JsonObject,
  MOCKUP_LAYOUTS,
  type MockupLayoutType,
} from "./model";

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
    'The layout the page is drawn and built in: "default" (DefaultLayout, the dashboard frame), "form-page" (FormPageLayout, the frame with a readable column), "settings" (SettingsLayout, the frame with the settings navigation) or "empty" (EmptyLayout, no sidebar, no top bar and no page header). A name, or { type, options } with the layout\'s options. Absent, the page takes the dashboard frame.',
  oneOf: [
    { enum: [...MOCKUP_LAYOUTS] },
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
