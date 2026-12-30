import { z } from "zod";
import { pageIdSchema } from "./slug";
import {
  LAYOUT_REGION_MIN_HEIGHT,
  SIDEBAR_WIDGET_MAX_HEIGHT,
  SKETCH_MAX_SOURCE,
} from "./sketch-limits";

/**
 * The layouts a mockup page takes, each named after its factory:
 * `DefaultLayout`, `FormPageLayout`, `SettingsLayout` and `EmptyLayout`.
 */
export const MOCKUP_LAYOUTS = [
  "default",
  "form-page",
  "settings",
  "empty",
] as const;
export type MockupLayoutType = (typeof MOCKUP_LAYOUTS)[number];

const framedLayoutOptions = {
  hideHeader: z.boolean().optional().meta({
    description:
      "Leaves out the page header: its title, icon, description and buttons.",
  }),
  fillHeight: z.boolean().optional().meta({
    description:
      "The page fills the height of the frame, and its last block takes what is left.",
  }),
};

/** The serializable options of each layout: what its factory takes, less the code (`headerActions` is the page's own field, `record` is code). */
const layoutOptionSchemas = {
  default: z
    .object({
      fullWidth: z.boolean().optional().meta({
        default: true,
        description:
          "The blocks span the whole panel; false keeps them in a readable column.",
      }),
      ...framedLayoutOptions,
    })
    .strict(),
  "form-page": z.object(framedLayoutOptions).strict(),
  settings: z.object(framedLayoutOptions).strict(),
  empty: z
    .object({
      hideBrand: z.boolean().optional().meta({
        description:
          "Leaves out the app logo and the theme toggle above the page.",
      }),
      hideFooter: z.boolean().optional().meta({
        description: "Leaves out the footer under the page.",
      }),
      fillHeight: z.boolean().optional().meta({
        description:
          "The page fills the height of the window, and its last block takes what is left.",
      }),
    })
    .strict(),
} satisfies Record<MockupLayoutType, z.ZodTypeAny>;

function layoutSchemaOf<T extends MockupLayoutType>(type: T) {
  return z
    .object({
      type: z.literal(type),
      options: layoutOptionSchemas[type].optional(),
    })
    .strict();
}

/** The `type` of a page's layout that names a custom layout of the spec's `layouts`. */
export const CUSTOM_LAYOUT_TYPE = "custom";

const layoutObjectSchema = z.discriminatedUnion("type", [
  layoutSchemaOf("default"),
  layoutSchemaOf("form-page"),
  layoutSchemaOf("settings"),
  layoutSchemaOf("empty"),
  z
    .object({
      type: z.literal(CUSTOM_LAYOUT_TYPE),
      id: pageIdSchema.meta({
        description: "The id of an entry of the spec's `layouts`.",
      }),
    })
    .strict(),
]);

/**
 * A page's layout: its name, or its name and options, as `spec.json` holds it,
 * read as the object. A custom layout of the spec is only written as the
 * object, `{ "type": "custom", "id": <its id> }`.
 */
export const pageLayoutSchema = z
  .union(
    [
      z.enum(MOCKUP_LAYOUTS).transform((type) => ({ type })),
      layoutObjectSchema,
    ],
    {
      error: `is the name of a layout, one of ${MOCKUP_LAYOUTS.join(", ")}, or { "type": <that name>, "options": {...} }, or { "type": "${CUSTOM_LAYOUT_TYPE}", "id": <the id of one of layouts> }`,
    },
  )
  .meta({
    description:
      'The layout the page is drawn and built in: "default" (DefaultLayout, the dashboard frame), "form-page" (FormPageLayout, the frame with a readable column), "settings" (SettingsLayout, the frame with the settings navigation) or "empty" (EmptyLayout, no sidebar, no top bar and no page header). A name, or { type, options } with the layout\'s options. { type: "custom", id } draws the page in the custom layout of `layouts` with that id. Absent, the page takes the dashboard frame, and a settings page the settings layout.',
  });

/** The layout a page is drawn and built in: one of the DMS's with its options, or a custom layout of the spec by its id. */
export type MockupPageLayout = z.infer<typeof layoutObjectSchema>;

/** How many custom layouts a mockup declares at most. */
export const MAX_LAYOUTS = 10;

/** The width a custom layout's aside is drawn at when it names none, in pixels. */
export const LAYOUT_ASIDE_DEFAULT_WIDTH = 280;
export const LAYOUT_ASIDE_MIN_WIDTH = 120;
export const LAYOUT_ASIDE_MAX_WIDTH = 480;

/** The side of the page a custom layout's aside is drawn on when it names none: where a sidebar of an app's page sits. */
export const LAYOUT_ASIDE_DEFAULT_SIDE = "end";
export const LAYOUT_ASIDE_SIDES = ["start", "end"] as const;

/** The frame height of a custom layout's header, aside and footer sketch when it names none, in pixels. */
export const LAYOUT_REGION_DEFAULT_HEIGHTS = {
  header: 64,
  aside: 480,
  footer: 48,
} as const;

function layoutRegionFields(
  region: keyof typeof LAYOUT_REGION_DEFAULT_HEIGHTS,
) {
  return {
    html: z.string().max(SKETCH_MAX_SOURCE),
    css: z.string().max(SKETCH_MAX_SOURCE).optional(),
    height: z
      .number()
      .int()
      .min(LAYOUT_REGION_MIN_HEIGHT)
      .max(SIDEBAR_WIDGET_MAX_HEIGHT)
      .optional()
      .meta({
        default: LAYOUT_REGION_DEFAULT_HEIGHTS[region],
        description: "The sketch's frame height, in pixels.",
      }),
  };
}

/** A sketch a custom layout draws around the page: a sketch's `html`, `css` and `height`. */
const layoutRegionSchema = (region: "header" | "footer", description: string) =>
  z.object(layoutRegionFields(region)).strict().meta({ description });

const layoutAsideSchema = z
  .object({
    ...layoutRegionFields("aside"),
    width: z
      .number()
      .int()
      .min(LAYOUT_ASIDE_MIN_WIDTH)
      .max(LAYOUT_ASIDE_MAX_WIDTH)
      .optional()
      .meta({
        default: LAYOUT_ASIDE_DEFAULT_WIDTH,
        description: "The aside's width, in pixels.",
      }),
    side: z.enum(LAYOUT_ASIDE_SIDES).optional().meta({
      default: LAYOUT_ASIDE_DEFAULT_SIDE,
      description:
        "The side of the page the aside is on: start is the left in a left-to-right language.",
    }),
  })
  .strict()
  .meta({ description: "Drawn beside the page." });

/**
 * A layout the spec declares for its pages, drawn from sketches: the
 * `header` above the page, the `aside` beside it and the `footer` under it.
 * The dashboard's sidebar, top bar and page header stay around it unless
 * `dashboard` is false.
 */
export const customLayoutSchema = z
  .object({
    id: pageIdSchema.meta({ description: "Unique among the layouts." }),
    title: z.string(),
    description: z.string().optional(),
    dashboard: z.boolean().optional().meta({
      default: true,
      description:
        "true keeps the dashboard's sidebar, top bar and page header around the page; false leaves them out, as EmptyLayout does.",
    }),
    header: layoutRegionSchema("header", "Drawn above the page.").optional(),
    aside: layoutAsideSchema.optional(),
    footer: layoutRegionSchema("footer", "Drawn under the page.").optional(),
  })
  .strict()
  .meta({
    description: "Draws at least one of header, aside and footer.",
    anyOf: [
      { required: ["header"] },
      { required: ["aside"] },
      { required: ["footer"] },
    ],
  });

export type MockupCustomLayout = z.infer<typeof customLayoutSchema>;

/** The `layouts` of a spec: the custom layouts its pages name. */
export const customLayoutsSchema = z
  .array(customLayoutSchema)
  .max(MAX_LAYOUTS)
  .meta({
    description:
      'Custom layouts a page names with layout: { "type": "custom", "id": <id> }, each drawn around the page from sketches: a header above it, an aside beside it and a footer under it. Each region follows the sketch rules: static HTML and CSS, drawn in a sandboxed frame. The build writes a layout as a layout of the project, never in the DMS.',
  });
