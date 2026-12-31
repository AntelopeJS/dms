import { z } from "zod";
import { headerActionSchema } from "./header-action";
import { pageLayoutSchema } from "./layout-model";
import { liveRouteSchema } from "./route-patterns";
import { SETTINGS_SECTIONS } from "./settings-sections";
import {
  SIDEBAR_WIDGET_MAX_HEIGHT,
  SKETCH_HEIGHT_DESCRIPTION,
  SKETCH_MAX_CAPTION,
  SKETCH_MAX_SOURCE,
  SKETCH_MIN_HEIGHT,
} from "./sketch-limits";
import { pageIdSchema } from "./slug";

/** A fixture key or an annotation id. */
export const KEY_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

/** A key of a page's `fixtures`. */
export const fixtureKeySchema = z.string().regex(KEY_PATTERN);

/** The id of an annotation. */
export const annotationIdSchema = z.string().regex(KEY_PATTERN);

const pageOptionsSchema = z
  .object({
    theme: z.enum(["light", "dark"]).optional(),
    locale: z.string().optional(),
    padding: z.boolean().optional().meta({ default: true }),
  })
  .strict();

/** How a page is drawn: its color mode, its language and its padding. */
export type MockupPageOptions = z.infer<typeof pageOptionsSchema>;

/**
 * The live page a spec page was converted from: its builder ref, and the
 * version of its source file at the conversion.
 */
const livePageSchema = z
  .object({
    ref: z.string().min(1).meta({ description: "Its builder ref." }),
    version: z.string().meta({
      description: "Its source file's version at the conversion.",
    }),
    recordedAt: z.string().datetime({ offset: true }).optional().meta({
      description:
        "When that version was recorded, an ISO 8601 date and time: the conversion, or the last build into the page.",
    }),
  })
  .strict()
  .meta({
    description:
      "The live page this page was converted from (mockup_from_page) or built into, and its version then. Build it updates that page instead of creating a new one.",
  });

export type MockupLivePage = z.infer<typeof livePageSchema>;

/**
 * A section of the sidebar, as a category of the dashboard's menu groups its
 * pages under a header: its id, its title and its icon.
 */
const categorySchema = z
  .object({
    id: pageIdSchema,
    title: z.string(),
    icon: z.string().optional().meta({
      description: "An icon name, e.g. i-ph-shopping-cart.",
    }),
    placement: z.literal("footer").optional().meta({
      description:
        'The section is pinned in the sidebar footer, above Modules, as RootCategory\'s placement: "footer". Left out, it sits in the scrolling menu.',
    }),
  })
  .strict();

export type MockupCategory = z.infer<typeof categorySchema>;

/** The `categories` of a spec: the sidebar sections in menu order. */
export const categoriesSchema = z.array(categorySchema).meta({
  description:
    "The sections of the sidebar, in the menu's order, as categories of the dashboard's menu (RootCategory). A page names one in its category.",
});

/**
 * A space of the mockup: the pages one device or one audience uses, such as
 * the counter, the handheld or the kiosk of a shop, above the categories.
 */
const spaceSchema = z
  .object({
    id: pageIdSchema,
    title: z.string(),
  })
  .strict();

export type MockupSpace = z.infer<typeof spaceSchema>;

/** The `spaces` of a spec, in the order the Studio's Space control lists them. */
export const spacesSchema = z.array(spaceSchema).meta({
  description:
    "The spaces of the mockup, one per device or audience whose pages differ, such as a shop's counter, handheld and kiosk; never one per role. A page names one in its space, and a page that names none is in the first. Once there are two, the Studio's diagram can show one space at a time.",
});

/** How many widgets a mockup adds to the sidebar at most. */
export const MAX_SIDEBAR_WIDGETS = 10;

/** The frame height of a sidebar widget that names none: a card, not a page section. */
export const SIDEBAR_WIDGET_DEFAULT_HEIGHT = 120;

/**
 * A sketch the sidebar draws below its own widgets, in every page of the
 * mockup: a sketch's `html`, `css` and `height`, and `title` as its caption.
 */
const sidebarWidgetSchema = z
  .object({
    id: pageIdSchema.meta({
      description: "Unique among the sidebar's widgets.",
    }),
    title: z.string().max(SKETCH_MAX_CAPTION).optional().meta({
      description: "The caption over the widget.",
    }),
    html: z.string().max(SKETCH_MAX_SOURCE),
    css: z.string().max(SKETCH_MAX_SOURCE).optional(),
    height: z
      .number()
      .int()
      .min(SKETCH_MIN_HEIGHT)
      .max(SIDEBAR_WIDGET_MAX_HEIGHT)
      .optional()
      .meta({
        default: SIDEBAR_WIDGET_DEFAULT_HEIGHT,
        description: SKETCH_HEIGHT_DESCRIPTION,
      }),
  })
  .strict();

export type MockupSidebarWidget = z.infer<typeof sidebarWidgetSchema>;

/** The longest workspace name or plan label the sidebar header draws. */
export const SIDEBAR_WORKSPACE_MAX_NAME = 80;
export const SIDEBAR_WORKSPACE_MAX_PLAN = 24;

/** The workspace the sidebar header names, drawn by the workspace switcher with no tenancy module. */
const sidebarWorkspaceSchema = z
  .object({
    name: z.string().min(1).max(SIDEBAR_WORKSPACE_MAX_NAME).meta({
      description: "The workspace's name, such as `Atelier Lumen`.",
    }),
    plan: z.string().min(1).max(SIDEBAR_WORKSPACE_MAX_PLAN).optional().meta({
      description:
        "The plan label drawn over the name, such as `PRO`. Left out, the switcher draws its default caption.",
    }),
  })
  .strict()
  .meta({
    description:
      "The workspace the sidebar header names, drawn by the workspace switcher the tenancy module uses, non-interactive, with no tenancy module installed. It follows the design system, which a sketch does not. With a tenancy module, the switcher over `fixtures.tenants` replaces it.",
  });

export type MockupSidebarWorkspace = z.infer<typeof sidebarWorkspaceSchema>;

/** What a mockup adds to the sidebar beside its pages. */
export const sidebarSchema = z
  .object({
    workspace: sidebarWorkspaceSchema.optional(),
    widgets: z
      .array(sidebarWidgetSchema)
      .max(MAX_SIDEBAR_WIDGETS)
      .optional()
      .meta({
        description:
          "Sketches drawn in the sidebar's widget area, below the dashboard's own widgets, in order. Each follows the sketch rules: static HTML and CSS, drawn in a sandboxed frame.",
      }),
  })
  .strict()
  .meta({
    description:
      "What the mockup adds to the dashboard's sidebar, drawn in every page of the mockup.",
  });

export type MockupSidebar = z.infer<typeof sidebarSchema>;

/** A route a sub-page takes: one parameter, `:` and its name. */
export const ROUTE_PARAM_PATTERN = /^:[A-Za-z_][A-Za-z0-9_]*$/;

/** A page id of the app or of a module, `<segment>(.<segment>)*`, as `RegisterPageExtension` names its target, or an anchor path on that page. */
export const DOTTED_ID_PATTERN =
  /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}(\.[A-Za-z0-9][A-Za-z0-9_-]{0,63}){0,7}$/;

/** The non-sketch, non-fixture, non-tree fields of a spec page, shared between parsing and JSON Schema generation. */
export const pageBaseSchema = z.object({
  id: pageIdSchema,
  title: z.string().meta({
    description:
      "The page's display name, drawn as the title of the page header.",
  }),
  category: z.string().optional().meta({
    description:
      'The id of the categories entry the page is listed under in the sidebar. Left out, the page is in the default "Pages" section. A page with a module sits at its module\'s root: it sets no category.',
  }),
  space: z.string().optional().meta({
    description:
      "The id of the spaces entry the page belongs to. Left out, the page is in the first space. Only in a spec with spaces.",
  }),
  settings: z
    .union([z.literal(true), z.enum(SETTINGS_SECTIONS)])
    .optional()
    .meta({
      description:
        'Adds the page to the dashboard\'s Settings. true files it directly under the settings root, settingsCategory: its full id is settings.<id> and its path /settings/<id>. "account" files it in the Account section, accountSettingsCategory: settings.user.<id>, /settings/user/<id>. "workspace" files it in the Workspace section, workspaceSettingsCategory: settings.workspace.<id>, /settings/workspace/<id>. Without a layout of its own, it is drawn in the settings layout. Not with `category`, `module` or `extends`.',
    }),
  module: pageIdSchema.optional().meta({
    description:
      "The id of a module the spec's modules list, a catalog id or a custom one: the page is added to that module's owner-only root, /modules/<id>, as a page declared with `module` under RegisterModule. Not with `extends`.",
  }),
  extends: z.string().regex(DOTTED_ID_PATTERN).optional().meta({
    description:
      "The full dotted id of an existing page of the app or of an installed module, such as settings.workspace.members, saas.billing or orders.list. The page's blocks are the components a @RegisterPageExtension(<extends>) class injects into that page, and the mockup draws them among the page's real blocks, read from the project's registries. Several pages may extend one target. Not with `module`, and not a page of this spec.",
  }),
  before: z.string().regex(DOTTED_ID_PATTERN).optional().meta({
    description:
      "Needs `extends`. The anchor on the target page the blocks go before, a static field name or a dotted path such as table or content.tasks, as .before(anchor). Not with `after`.",
  }),
  after: z.string().regex(DOTTED_ID_PATTERN).optional().meta({
    description:
      "Needs `extends`. The anchor on the target page the blocks go after, as .after(anchor). Not with `before`. With neither, the blocks are appended after the target's own.",
  }),
  order: z.number().finite().optional().meta({
    description:
      "Needs `extends`. Orders extensions that land at the same spot, as .order(n): the lower goes first, a missing one is 0, and equal orders fall back to the page id, then the spec's order.",
  }),
  sourceVersion: z.string().min(1).optional().meta({
    description:
      "Needs `extends`. The version of the extended page's built source the extension was last in sync with: recorded when the extension is written, and moved by Sync from build. The viewer warns once the built page moves past it. Leave it out when you write an extension.",
  }),
  menu: z.boolean().optional().meta({
    default: true,
    description:
      "false leaves the page out of the sidebar, as a detail or form page the dashboard opens from another page: the viewer still lists it, marked hidden.",
  }),
  parent: pageIdSchema.optional().meta({
    description:
      "The id of the page this one is a sub-page of, such as a list's detail page. Its blocks read the fixtures of its parents that it does not hold itself.",
  }),
  route: z.string().regex(ROUTE_PARAM_PATTERN).optional().meta({
    description:
      'A route parameter, ":id": the page shows one row. An option "fixture:<key>" naming a parent\'s rows reads the row whose _id, else id, is the parameter, a "page:<id>" link from a table row passes that row\'s id, and a TableView lists only the rows of a parent\'s fixture that belong to it with routeParamFilters, { "id": { "field": "orderId" } }. Needs a parent.',
  }),
  icon: z.string().optional().meta({
    description:
      "The page's icon (MenuOptions.icon), drawn in the badge of the page header, e.g. i-ph-shopping-cart.",
  }),
  description: z.string().optional().meta({
    description:
      "The page's description (MenuOptions.description), drawn under the title in the page header.",
  }),
  headerActions: z.array(headerActionSchema).optional().meta({
    description:
      "The buttons right of the title, in order, as DefaultLayout({ headerActions }) declares them.",
  }),
  layout: pageLayoutSchema.optional(),
  options: pageOptionsSchema.optional(),
  livePage: livePageSchema.optional(),
  liveRoutes: z.record(fixtureKeySchema, liveRouteSchema).optional().meta({
    description:
      'The live route a fixture key stands for: a page converted from a live page reads it, through an option "fixture:<key>", in place of the fixture.',
  }),
});
