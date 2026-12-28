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
  pointerSegments,
} from "./json";
import { moduleIssues } from "./modules";
import { specFixturesSchema } from "./tenancy";
import { chromeIssues, dockSchema, topBarSchema } from "./chrome-model";
import { headerActionSchema } from "./header-action";
import { liveRouteSchema, relativeRouteSchema } from "./route-patterns";

export * from "./json";
export * from "./layout-model";
export * from "./slug";
export * from "./state";
export * from "./route-patterns";
export * from "./modules";
export * from "./tenancy";
export * from "./tenant-rows";
export * from "./header-action";
export * from "./chrome-model";
import {
  customLayoutSchema,
  MAX_LAYOUTS,
  pageLayoutSchema,
} from "./layout-model";
import { layoutIssues } from "./layouts";
import { checkCustomPages, checkParents, type Issue } from "./page-rules";
import { SETTINGS_SECTIONS } from "./settings-sections";
import { pageIdSchema, SLUG_PATTERN } from "./slug";
import {
  SKETCH_MAX_CAPTION,
  SIDEBAR_WIDGET_MAX_HEIGHT,
  SKETCH_MAX_SOURCE,
  SKETCH_MIN_HEIGHT,
} from "./sketch-limits";
import { userText, zodIssueText } from "./warning-text";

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
/**
 * The names a mockup cannot take: the `/api/mockup/<segment>` routes that
 * answer before a mockup's own, and the Studio's page that creates a mockup,
 * `/studio/new`.
 */
export const RESERVED_MOCKUP_NAMES: readonly string[] = [
  "schema",
  "example",
  "new",
];

/**
 * A mockup's directory name under `mockups/`: never a path of its own, nor a
 * name a static route answers in its place.
 */
export const mockupNameSchema = z
  .string()
  .regex(SLUG_PATTERN)
  .refine((name) => !RESERVED_MOCKUP_NAMES.includes(name), {
    message: "is reserved by the Studio",
  })
  .brand("Mockup");
export type MockupName = z.infer<typeof mockupNameSchema>;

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
  /** Set by the compiler on a block of a page the project registers, never by a spec: the spec's node schema has no such key. */
  live?: MockupLiveRef;
}

/**
 * Where a real block belongs: the registered page it is served by, that
 * page's API path and the block's key in it. The viewer draws it as the page
 * does, and its calls reach that page's routes.
 */
export interface MockupLiveRef {
  /** The registered page's full id. */
  page: string;
  /** `/dms/pages/<slug>`, where the page's block routes are served. */
  api: string;
  /** The block's key in the page: a root's component key, a child's id. */
  key: string;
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
 * The live page a spec page was converted from: its builder ref, and the
 * version of its source file at the conversion.
 */
const livePageSchema = z
  .object({
    ref: z.string().min(1),
    version: z.string(),
    recordedAt: z.string().datetime({ offset: true }).optional(),
  })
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
    placement: z.literal("footer").optional(),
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

/** The longest workspace name or plan label the sidebar header draws. */
export const SIDEBAR_WORKSPACE_MAX_NAME = 80;
export const SIDEBAR_WORKSPACE_MAX_PLAN = 24;

/** The workspace the sidebar header names, drawn by the workspace switcher with no tenancy module. */
const sidebarWorkspaceSchema = z
  .object({
    name: z.string().min(1).max(SIDEBAR_WORKSPACE_MAX_NAME),
    plan: z.string().min(1).max(SIDEBAR_WORKSPACE_MAX_PLAN).optional(),
  })
  .strict();

export type MockupSidebarWorkspace = z.infer<typeof sidebarWorkspaceSchema>;

/** What a mockup adds to the sidebar beside its pages. */
const sidebarSchema = z
  .object({
    workspace: sidebarWorkspaceSchema.optional(),
    widgets: z.array(sidebarWidgetSchema).max(MAX_SIDEBAR_WIDGETS).optional(),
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
    sourceVersion: z.string().min(1).optional(),
    menu: z.boolean().optional(),
    parent: pageIdSchema.optional(),
    route: z.string().regex(ROUTE_PARAM_PATTERN).optional(),
    icon: z.string().optional(),
    description: z.string().optional(),
    headerActions: z.array(headerActionSchema).optional(),
    settings: z.union([z.literal(true), z.enum(SETTINGS_SECTIONS)]).optional(),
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
            params: zodIssueText(
              issue,
              jsonPointer(["fixtures", key, ...issue.path]),
              specValueAt(value, jsonPointer(issue.path)) === undefined,
            ),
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
  | "id"
  | "category"
  | "module"
  | "extends"
  | "settings"
  | "before"
  | "after"
  | "order"
  | "sourceVersion"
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

export { CUSTOM_PAGE_FIELDS } from "./page-rules";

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
 * whether each tenant has its own rows, and the rows it holds itself. The
 * `id` field is the key of every row; a spec that does not declare it gets a
 * string one.
 */
const entitySchema = z
  .object({
    tenantScoped: z.boolean().optional(),
    fields: z.record(entityNameSchema, entityFieldSchema),
    rows: z.array(jsonObjectSchema).optional(),
  })
  .strict();

export type MockupSpecEntity = z.infer<typeof entitySchema>;

/** The design system a mockup draws with: `default` for `design/`, else a folder name of `design-systems/`, a slug. */
const designSystemRefSchema = z.string().regex(SLUG_PATTERN);

/** `mockups/<name>/spec.json`, as written. */
export const specSchema = z
  .object({
    $schema: z.string().optional(),
    version: z.literal(1),
    title: z.string().optional(),
    source: mockupSourceSchema.optional(),
    design: designSystemRefSchema.optional(),
    built: mockupBuiltSchema.optional(),
    data: specDataSchema.optional(),
    entities: z.record(entityNameSchema, entitySchema).optional(),
    fixtures: specFixturesSchema.optional(),
    categories: z.array(categorySchema).optional(),
    sidebar: sidebarSchema.optional(),
    topBar: topBarSchema.optional(),
    dock: dockSchema.optional(),
    layouts: z.array(customLayoutSchema).max(MAX_LAYOUTS).optional(),
    modules: z.array(z.union([z.string(), customModuleSchema])).optional(),
    pages: z.array(pageSchema),
  })
  .strict()
  .superRefine((spec, context) => {
    const issue: Issue = (path, message, text) =>
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path,
        message,
        params: text,
      });
    checkParents(spec.pages, issue);
    checkCustomPages(spec.pages, issue);
    const categories = new Set<string>();
    spec.categories?.forEach((category, index) => {
      if (categories.has(category.id)) {
        issue(
          ["categories", index, "id"],
          `another category already has the id "${category.id}"`,
          userText(
            `Two categories share the id "${category.id}"`,
            "Give one of them another id",
          ),
        );
      }
      categories.add(category.id);
    });
    const widgets = new Set<string>();
    spec.sidebar?.widgets?.forEach((widget, index) => {
      if (widgets.has(widget.id)) {
        issue(
          ["sidebar", "widgets", index, "id"],
          `another sidebar widget already has the id "${widget.id}"`,
          userText(
            `Two widgets share the id "${widget.id}"`,
            "Give one of them another id",
          ),
        );
      }
      widgets.add(widget.id);
    });
    chromeIssues(spec, issue);
    for (const { path, message, title, hint } of moduleIssues(
      spec.modules ?? [],
      spec.pages,
    )) {
      issue(path, message, { title, hint });
    }
    for (const { path, message, title, hint } of layoutIssues(
      spec.layouts ?? [],
      spec.pages,
    )) {
      issue(path, message, { title, hint });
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
          userText(
            `Two pages share the id "${page.id}"`,
            "Give one of them another id",
          ),
        );
      }
      seen.add(page.id);
      if (page.category !== undefined && !categories.has(page.category)) {
        issue(
          ["pages", index, "category"],
          `no category has the id "${page.category}": ${known}`,
          userText(
            `No category has the id "${page.category}"`,
            "Name a category of the spec",
          ),
        );
      }
    });
  });

export type MockupSpec = z.infer<typeof specSchema>;

/** A problem of a spec, at a JSON pointer into `spec.json`. */
export interface MockupIssue {
  /** `""` names the whole file. */
  path: string;
  /** What is wrong, for the agent, in a sentence. */
  message: string;
  /** What is wrong, in a few words, as the Problems menu heads its row; at most 48 characters, on one line. */
  title: string;
  /** The change that clears it, in a few words, as the Problems menu shows it; at most 60 characters, on one line. */
  hint: string;
}

/** What a spec likely does not show as meant, and the change that clears it. */
export interface MockupWarning extends MockupIssue {
  /** The exact change to the spec that clears the warning, such as a JSON Patch operation. */
  fix: string;
  /** The pointer of the block the warning is about, when `path` is elsewhere, such as the fixture it reads. */
  block?: string;
}

/** Whether `value` is a JSON object: neither an array nor a scalar. */
export function isJsonObject(value: Json | undefined): value is JsonObject {
  return value instanceof Object && !Array.isArray(value);
}

/** The value at JSON pointer `pointer` of `value`, or undefined when it names none. */
export function specValueAt(value: Json, pointer: string): Json | undefined {
  return pointerSegments(pointer).reduce<Json | undefined>((at, segment) => {
    if (Array.isArray(at)) return at[Number(segment)];
    return isJsonObject(at) && Object.hasOwn(at, segment)
      ? at[segment]
      : undefined;
  }, value);
}

/** The issues of the failed zod parse of `input`, each prefixed with `base`. */
export function zodIssues(
  base: string,
  error: z.ZodError,
  input: Json,
): MockupIssue[] {
  return error.issues.map((issue) => {
    const at = jsonPointer(issue.path);
    const path = `${base}${at}`;
    return {
      path,
      message: issue.message,
      ...zodIssueText(issue, path, specValueAt(input, at) === undefined),
    };
  });
}
