import type { ConnectionAccess } from "@antelopejs/interface-dms/connection-access";
import { z } from "zod";
import { entityFixtureSchema, holdsEntity } from "./entities";
import { generatedFixtureSchema, holdsGenerate } from "./generate";
import {
  type Json,
  type JsonObject,
  jsonObjectSchema,
  jsonPointer,
  jsonSchema,
} from "./json";
import { moduleIssues } from "./modules";
import { specFixturesSchema } from "./tenancy";
import { headerActionSchema } from "./header-action";
import { liveRouteSchema, relativeRouteSchema } from "./route-patterns";

export * from "./json";
export * from "./state";
export * from "./route-patterns";
export * from "./modules";
export * from "./module-manifests";
export * from "./tenancy";
export * from "./tenant-rows";
export * from "./header-action";
import {
  SKETCH_MAX_CAPTION,
  SIDEBAR_WIDGET_MAX_HEIGHT,
  SKETCH_MAX_SOURCE,
  SKETCH_MIN_HEIGHT,
} from "./sketch-limits";

/** A mockup name or a page id. */
export const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/;

/**
 * `text` as a run of ASCII letters and digits joined by single dashes, cut at
 * `max` characters, no dash at either end; empty when `text` has no letter or
 * digit.
 */
export function slugOfText(text: string, max: number): string {
  return text
    .replace(/[^A-Za-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, max)
    .replace(/-+$/, "");
}

/** A fixture key or an annotation id. */
export const KEY_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
/** The names `/api/mockup/<segment>` routes take before a mockup's own. */
export const RESERVED_MOCKUP_NAMES: readonly string[] = ["schema", "example"];

/**
 * A mockup's directory name under `mockups/`: never a path of its own, nor a
 * name a static route answers in its place.
 */
export const mockupNameSchema = z
  .string()
  .regex(SLUG_PATTERN)
  .refine((name) => !RESERVED_MOCKUP_NAMES.includes(name), {
    message: "is reserved by the mockup API",
  })
  .brand("Mockup");
export type MockupName = z.infer<typeof mockupNameSchema>;

/** A page id, unique within its spec. */
export const pageIdSchema = z.string().regex(SLUG_PATTERN);

/** A key of a page's `fixtures`. */
export const fixtureKeySchema = z.string().regex(KEY_PATTERN);

/** The id of an annotation. */
export const annotationIdSchema = z.string().regex(KEY_PATTERN);

/** The mockup named `raw`, or undefined when `raw` is not a valid name. */
export function parseMockupName(raw: string): MockupName | undefined {
  const parsed = mockupNameSchema.safeParse(raw);
  return parsed.success ? parsed.data : undefined;
}

/**
 * A node of a page tree: the tree format `DmsBlockPreview` draws, plus the
 * `sketch` type and `fixture:` references the compiler resolves.
 */
export interface MockupNode {
  type?: string;
  componentName?: string;
  options?: JsonObject;
  children?: MockupNode[];
  id?: string;
  slot?: string;
  colSpan?: number;
}

const nodeSchema: z.ZodType<MockupNode> = z
  .object({
    type: z.string().optional(),
    componentName: z.string().optional(),
    options: jsonObjectSchema.optional(),
    children: z.array(z.lazy(() => nodeSchema)).optional(),
    id: z.string().optional(),
    slot: z.string().optional(),
    colSpan: z.number().optional(),
  })
  .strict();

const pageOptionsSchema = z
  .object({
    theme: z.enum(["light", "dark"]).optional(),
    locale: z.string().optional(),
    padding: z.boolean().optional(),
  })
  .strict();

/** How a page is drawn: its color mode, its language and its padding. */
export type MockupPageOptions = z.infer<typeof pageOptionsSchema>;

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

const layoutObjectSchema = z.discriminatedUnion("type", [
  layoutSchemaOf("default"),
  layoutSchemaOf("form-page"),
  layoutSchemaOf("settings"),
  layoutSchemaOf("empty"),
]);

/**
 * A page's layout: its name, or its name and options, as `spec.json` holds it,
 * read as the object.
 */
const pageLayoutSchema = z.union(
  [z.enum(MOCKUP_LAYOUTS).transform((type) => ({ type })), layoutObjectSchema],
  {
    error: `is the name of a layout, one of ${MOCKUP_LAYOUTS.join(", ")}, or { "type": <that name>, "options": {...} }`,
  },
);

/** The layout a page is drawn and built in, with its options. */
export type MockupPageLayout = z.infer<typeof layoutObjectSchema>;

/**
 * The live page a spec page was converted from: its builder ref, and the
 * version of its source file at the conversion.
 */
const livePageSchema = z
  .object({ ref: z.string().min(1), version: z.string() })
  .strict();

export type MockupLivePage = z.infer<typeof livePageSchema>;

/**
 * A section of the sidebar, as a category of the dashboard's menu groups its
 * pages under a header: its id, its title and its icon.
 */
const categorySchema = z
  .object({
    id: pageIdSchema,
    title: z.string(),
    icon: z.string().optional(),
  })
  .strict();

export type MockupCategory = z.infer<typeof categorySchema>;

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
    id: pageIdSchema,
    title: z.string().max(SKETCH_MAX_CAPTION).optional(),
    html: z.string().max(SKETCH_MAX_SOURCE),
    css: z.string().max(SKETCH_MAX_SOURCE).optional(),
    height: z
      .number()
      .int()
      .min(SKETCH_MIN_HEIGHT)
      .max(SIDEBAR_WIDGET_MAX_HEIGHT)
      .optional(),
  })
  .strict();

export type MockupSidebarWidget = z.infer<typeof sidebarWidgetSchema>;

/** What a mockup adds to the sidebar beside its pages. */
const sidebarSchema = z
  .object({
    widgets: z.array(sidebarWidgetSchema).max(MAX_SIDEBAR_WIDGETS),
  })
  .strict();

export type MockupSidebar = z.infer<typeof sidebarSchema>;

/** A route a sub-page takes: one parameter, `:` and its name. */
export const ROUTE_PARAM_PATTERN = /^:[A-Za-z_][A-Za-z0-9_]*$/;

/** The fixture values that hold a key of their own: how to tell one, and the schema it must then match. */
const FIXTURE_FORMS: readonly {
  holds: (value: Json) => boolean;
  schema: z.ZodType;
}[] = [
  { holds: holdsGenerate, schema: generatedFixtureSchema },
  { holds: holdsEntity, schema: entityFixtureSchema },
];

/** A page id of the app or of a module, `<segment>(.<segment>)*`, as `RegisterPageExtension` names its target, or an anchor path on that page. */
export const DOTTED_ID_PATTERN =
  /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}(\.[A-Za-z0-9][A-Za-z0-9_-]{0,63}){0,7}$/;

const pageSchema = z
  .object({
    id: pageIdSchema,
    title: z.string(),
    category: z.string().optional(),
    module: pageIdSchema.optional(),
    extends: z.string().regex(DOTTED_ID_PATTERN).optional(),
    before: z.string().regex(DOTTED_ID_PATTERN).optional(),
    after: z.string().regex(DOTTED_ID_PATTERN).optional(),
    order: z.number().finite().optional(),
    menu: z.boolean().optional(),
    parent: pageIdSchema.optional(),
    route: z.string().regex(ROUTE_PARAM_PATTERN).optional(),
    icon: z.string().optional(),
    description: z.string().optional(),
    headerActions: z.array(headerActionSchema).optional(),
    layout: pageLayoutSchema.optional(),
    options: pageOptionsSchema.optional(),
    livePage: livePageSchema.optional(),
    liveRoutes: z.record(fixtureKeySchema, liveRouteSchema).optional(),
    fixtures: z.record(fixtureKeySchema, jsonSchema).optional(),
    custom: z.boolean().optional(),
    html: jsonSchema.optional(),
    css: jsonSchema.optional(),
    height: jsonSchema.optional(),
    states: jsonSchema.optional(),
    tree: z.array(nodeSchema).default([]),
  })
  .strict()
  .superRefine((page, context) => {
    for (const [key, value] of Object.entries(page.fixtures ?? {})) {
      for (const { holds, schema } of FIXTURE_FORMS) {
        if (!holds(value)) continue;
        const read = schema.safeParse(value);
        if (read.success) continue;
        for (const issue of read.error.issues) {
          context.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["fixtures", key, ...issue.path],
            message: issue.message,
          });
        }
      }
    }
  });

/** One page of a spec, as written. */
export type MockupSpecPage = z.infer<typeof pageSchema>;

/** The fields of a spec page that name where it lives instead of its own place in the app's menu. */
export type MockupSpecPagePlacement = Pick<
  MockupSpecPage,
  "id" | "category" | "module" | "extends" | "before" | "after" | "order"
>;

/**
 * A module the spec defines itself: its id, its title, an optional icon and
 * an optional description. A spec page names it in its `module`.
 */
const customModuleSchema = z
  .object({
    id: pageIdSchema,
    title: z.string(),
    icon: z.string().optional(),
    description: z.string().optional(),
  })
  .strict();

export type MockupCustomModule = z.infer<typeof customModuleSchema>;

/** An entry of a spec's `modules`: a catalog id, or a custom module. */
export type MockupSpecModule = string | MockupCustomModule;

type Issue = (path: (string | number)[], message: string) => void;

/** The fields of a custom page that make it one sketch, which a page of blocks has none of. */
export const CUSTOM_PAGE_FIELDS = ["html", "css", "height", "states"] as const;

/**
 * Reports a custom page holding blocks or no `html`, and a page of blocks
 * holding a custom page's sketch fields, each at its field.
 */
function checkCustomPages(
  pages: readonly MockupSpecPage[],
  issue: Issue,
): void {
  pages.forEach((page, index) => {
    if (page.custom === true) {
      if (page.tree.length > 0) {
        issue(
          ["pages", index, "tree"],
          "a custom page is one sketch: write it in html, and leave tree out or empty",
        );
      }
      if (page.html === undefined) {
        issue(
          ["pages", index, "html"],
          "a custom page draws its html: write it",
        );
      }
      return;
    }
    for (const field of CUSTOM_PAGE_FIELDS) {
      if (page[field] !== undefined) {
        issue(
          ["pages", index, field],
          `${field} belongs to a custom page: set custom to true, or move it into a sketch block`,
        );
      }
    }
  });
}

/**
 * Reports each page whose `parent` no page has, or whose parents lead back to
 * it, at its `parent`, and each `route` of a page without a parent.
 */
function checkParents(pages: readonly MockupSpecPage[], issue: Issue): void {
  const parentOf = new Map(pages.map((page) => [page.id, page.parent]));
  pages.forEach((page, index) => {
    if (page.route !== undefined && page.parent === undefined) {
      issue(
        ["pages", index, "route"],
        "a route parameter names a row of the parent's rows: give the page a parent",
      );
    }
    if (page.parent === undefined) return;
    if (!parentOf.has(page.parent)) {
      issue(["pages", index, "parent"], `no page has the id "${page.parent}"`);
      return;
    }
    const seen = new Set<string>();
    for (let at: string | undefined = page.parent; at; at = parentOf.get(at)) {
      if (at === page.id) {
        issue(
          ["pages", index, "parent"],
          `the parents of "${page.id}" lead back to it`,
        );
        return;
      }
      if (seen.has(at)) return;
      seen.add(at);
    }
  });
}

/** Who writes a mockup: the dashboard chat, Claude Code or Codex. */
export const MOCKUP_SOURCES = ["chat", "claude-code", "codex"] as const;
export type MockupSource = (typeof MOCKUP_SOURCES)[number];

/** Decodes a {@link MockupSource}. */
export const mockupSourceSchema = z.enum(MOCKUP_SOURCES);

/** Decodes what the build step wrote of a mockup: when, and the pages it made. */
export const mockupBuiltSchema = z
  .object({
    at: z.string().datetime({ offset: true }),
    pages: z
      .array(
        z
          .object({ path: relativeRouteSchema, title: z.string().optional() })
          .strict(),
      )
      .min(1),
  })
  .strict();

/** The values `config.externalConnections.<id>.access` of dms-database takes. */
const connectionAccessSchema = z.enum([
  "read",
  "read-write",
]) satisfies z.ZodType<ConnectionAccess>;

/**
 * Where a mockup's data comes from: the external connection the app will read,
 * by its id in `config.externalConnections` of dms-database, and what the
 * project lets the DMS do on it, `"read"` unless it says `"read-write"`, as
 * dms-database reads it.
 */
const specDataSchema = z
  .object({
    connection: z.string().min(1),
    access: connectionAccessSchema.default("read"),
  })
  .strict();

export type MockupData = z.infer<typeof specDataSchema>;

/** An entity name, or the name of one of its fields. */
const entityNameSchema = z.string().regex(KEY_PATTERN);

/** The types of an entity field that take nothing beside their `type`. */
export const PLAIN_FIELD_TYPES = [
  "string",
  "number",
  "price",
  "boolean",
  "date",
  "email",
  "url",
] as const;

/** A type of an entity field. */
export type MockupFieldType =
  | (typeof PLAIN_FIELD_TYPES)[number]
  | "enum"
  | "ref";

/**
 * A field of an entity: its `type`, and what that type takes. A `ref` names
 * the entity it points to, an `enum` lists the values it takes, and no other
 * type takes anything.
 */
const entityFieldSchema = z.discriminatedUnion("type", [
  z.object({ type: z.enum(PLAIN_FIELD_TYPES) }).strict(),
  z
    .object({
      type: z.literal("enum"),
      values: z.array(z.string().min(1)).nonempty(),
    })
    .strict(),
  z.object({ type: z.literal("ref"), to: entityNameSchema }).strict(),
]);

export type MockupSpecEntityField = z.infer<typeof entityFieldSchema>;

/**
 * A table of the app's data model, as written: its fields by name, and
 * whether each tenant has its own rows. The `id` field is the key of every
 * row; a spec that does not declare it gets a string one.
 */
const entitySchema = z
  .object({
    tenantScoped: z.boolean().optional(),
    fields: z.record(entityNameSchema, entityFieldSchema),
  })
  .strict();

export type MockupSpecEntity = z.infer<typeof entitySchema>;

/** `mockups/<name>/spec.json`, as written. */
export const specSchema = z
  .object({
    $schema: z.string().optional(),
    version: z.literal(1),
    title: z.string().optional(),
    source: mockupSourceSchema.optional(),
    built: mockupBuiltSchema.optional(),
    data: specDataSchema.optional(),
    entities: z.record(entityNameSchema, entitySchema).optional(),
    fixtures: specFixturesSchema.optional(),
    categories: z.array(categorySchema).optional(),
    sidebar: sidebarSchema.optional(),
    modules: z.array(z.union([z.string(), customModuleSchema])).optional(),
    pages: z.array(pageSchema),
  })
  .strict()
  .superRefine((spec, context) => {
    const issue: Issue = (path, message) =>
      context.addIssue({ code: z.ZodIssueCode.custom, path, message });
    checkParents(spec.pages, issue);
    checkCustomPages(spec.pages, issue);
    const categories = new Set<string>();
    spec.categories?.forEach((category, index) => {
      if (categories.has(category.id)) {
        issue(
          ["categories", index, "id"],
          `another category already has the id "${category.id}"`,
        );
      }
      categories.add(category.id);
    });
    const widgets = new Set<string>();
    spec.sidebar?.widgets.forEach((widget, index) => {
      if (widgets.has(widget.id)) {
        issue(
          ["sidebar", "widgets", index, "id"],
          `another sidebar widget already has the id "${widget.id}"`,
        );
      }
      widgets.add(widget.id);
    });
    for (const { path, message } of moduleIssues(
      spec.modules ?? [],
      spec.pages,
    )) {
      issue(path, message);
    }
    const known = categories.size
      ? `the categories are ${[...categories].join(", ")}`
      : "the spec has no categories";
    const seen = new Set<string>();
    spec.pages.forEach((page, index) => {
      if (seen.has(page.id)) {
        issue(
          ["pages", index, "id"],
          `another page already has the id "${page.id}"`,
        );
      }
      seen.add(page.id);
      if (page.category !== undefined && !categories.has(page.category)) {
        issue(
          ["pages", index, "category"],
          `no category has the id "${page.category}": ${known}`,
        );
      }
    });
  });

export type MockupSpec = z.infer<typeof specSchema>;

/** A problem of a spec, at a JSON pointer into `spec.json`. */
export interface MockupIssue {
  /** `""` names the whole file. */
  path: string;
  message: string;
}

/** Whether `value` is a JSON object: neither an array nor a scalar. */
export function isJsonObject(value: Json | undefined): value is JsonObject {
  return value instanceof Object && !Array.isArray(value);
}

/** The value at JSON pointer `pointer` of `value`, or undefined when it names none. */
export function specValueAt(value: Json, pointer: string): Json | undefined {
  return pointer
    .split("/")
    .slice(1)
    .reduce<Json | undefined>((at, segment) => {
      if (Array.isArray(at)) return at[Number(segment)];
      return isJsonObject(at) && Object.hasOwn(at, segment)
        ? at[segment]
        : undefined;
    }, value);
}

/** The issues of a failed zod parse, each prefixed with `base`. */
export function zodIssues(base: string, error: z.ZodError): MockupIssue[] {
  return error.issues.map((issue) => ({
    path: `${base}${jsonPointer(issue.path)}`,
    message: issue.message,
  }));
}
