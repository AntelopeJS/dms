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
  hideHeader: z.boolean().optional(),
  fillHeight: z.boolean().optional(),
};

/** The serializable options of each layout: what its factory takes, less the code (`headerActions` is the page's own field, `record` is code). */
const layoutOptionSchemas = {
  default: z
    .object({ fullWidth: z.boolean().optional(), ...framedLayoutOptions })
    .strict(),
  "form-page": z.object(framedLayoutOptions).strict(),
  settings: z.object(framedLayoutOptions).strict(),
  empty: z
    .object({
      hideBrand: z.boolean().optional(),
      hideFooter: z.boolean().optional(),
      fillHeight: z.boolean().optional(),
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
  z.object({ type: z.literal(CUSTOM_LAYOUT_TYPE), id: pageIdSchema }).strict(),
]);

/**
 * A page's layout: its name, or its name and options, as `spec.json` holds it,
 * read as the object. A custom layout of the spec is only written as the
 * object, `{ "type": "custom", "id": <its id> }`.
 */
export const pageLayoutSchema = z.union(
  [z.enum(MOCKUP_LAYOUTS).transform((type) => ({ type })), layoutObjectSchema],
  {
    error: `is the name of a layout, one of ${MOCKUP_LAYOUTS.join(", ")}, or { "type": <that name>, "options": {...} }, or { "type": "${CUSTOM_LAYOUT_TYPE}", "id": <the id of one of layouts> }`,
  },
);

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

const layoutHeightSchema = z
  .number()
  .int()
  .min(LAYOUT_REGION_MIN_HEIGHT)
  .max(SIDEBAR_WIDGET_MAX_HEIGHT)
  .optional();

const layoutRegionFields = {
  html: z.string().max(SKETCH_MAX_SOURCE),
  css: z.string().max(SKETCH_MAX_SOURCE).optional(),
  height: layoutHeightSchema,
};

/** A sketch a custom layout draws around the page: a sketch's `html`, `css` and `height`. */
const layoutRegionSchema = z.object(layoutRegionFields).strict();

export type MockupLayoutRegion = z.infer<typeof layoutRegionSchema>;

const layoutAsideSchema = z
  .object({
    ...layoutRegionFields,
    width: z
      .number()
      .int()
      .min(LAYOUT_ASIDE_MIN_WIDTH)
      .max(LAYOUT_ASIDE_MAX_WIDTH)
      .optional(),
    side: z.enum(LAYOUT_ASIDE_SIDES).optional(),
  })
  .strict();

export type MockupLayoutAside = z.infer<typeof layoutAsideSchema>;

/**
 * A layout the spec declares for its pages, drawn from sketches: the
 * `header` above the page, the `aside` beside it and the `footer` under it.
 * The dashboard's sidebar, top bar and page header stay around it unless
 * `dashboard` is false.
 */
export const customLayoutSchema = z
  .object({
    id: pageIdSchema,
    title: z.string(),
    description: z.string().optional(),
    dashboard: z.boolean().optional(),
    header: layoutRegionSchema.optional(),
    aside: layoutAsideSchema.optional(),
    footer: layoutRegionSchema.optional(),
  })
  .strict();

export type MockupCustomLayout = z.infer<typeof customLayoutSchema>;
