import type { ConnectionAccess } from "@antelopejs/interface-dms/connection-access";
import { z } from "zod";
import { entityFixtureSchema, holdsEntity } from "./entities";
import { generatedFixtureSchema, holdsGenerate } from "./generate";
import {
  isJsonObject,
  type Json,
  type JsonObject,
  jsonObjectSchema,
  jsonPointer,
  jsonSchema,
  pointerSegments,
} from "./json";
import { moduleIssues } from "./modules";
import { specFixturesSchema } from "./tenancy";
import {
  chromeIssues,
  dockSchema,
  duplicateIds,
  topBarSchema,
} from "./chrome-model";
import { flowIssues, flowsSchema } from "./flow-model";
import { relativeRouteSchema } from "./route-patterns";
import {
  categoriesSchema,
  fixtureKeySchema,
  KEY_PATTERN,
  pageBaseSchema,
  sidebarSchema,
  spacesSchema,
} from "./page-model";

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
export * from "./chrome-state";
export * from "./flow-model";
export * from "./page-model";
import { customLayoutsSchema } from "./layout-model";
import { layoutIssues } from "./layouts";
import { checkCustomPages, checkParents, type Issue } from "./page-rules";
import { pageIdSchema, SLUG_PATTERN } from "./slug";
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

/** Decodes a node of a page tree as a spec writes it. */
export const mockupNodeSchema: z.ZodType<MockupNode> = z
  .object({
    type: z.string().optional(),
    componentName: z.string().optional(),
    options: jsonObjectSchema.optional(),
    children: z.array(z.lazy(() => mockupNodeSchema)).optional(),
    id: z.string().optional(),
    slot: z.string().optional(),
    colSpan: z.number().optional(),
  })
  .strict();

/** The fixture values that hold a key of their own: how to tell one, and the schema it must then match. */
const FIXTURE_FORMS: readonly {
  holds: (value: Json) => boolean;
  schema: z.ZodType;
}[] = [
  { holds: holdsGenerate, schema: generatedFixtureSchema },
  { holds: holdsEntity, schema: entityFixtureSchema },
];

/** Decodes one page of a spec as written. */
export const specPageSchema = pageBaseSchema
  .extend({
    fixtures: z.record(fixtureKeySchema, jsonSchema).optional(),
    custom: z.boolean().optional(),
    html: jsonSchema.optional(),
    css: jsonSchema.optional(),
    height: jsonSchema.optional(),
    states: jsonSchema.optional(),
    tree: z.array(mockupNodeSchema).default([]),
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
export type MockupSpecPage = z.infer<typeof specPageSchema>;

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
export const mockupSourceSchema = z.enum(MOCKUP_SOURCES).meta({
  description:
    "Who wrote this mockup: chat (the dashboard chat), claude-code or codex. Set it when you create the spec.",
});

/** Decodes what the build step wrote of a mockup: when, and the pages it made. */
export const mockupBuiltSchema = z
  .object({
    at: z.string().datetime({ offset: true }).meta({
      description:
        "When the build finished, an ISO 8601 date and time, e.g. 2026-11-13T10:00:00Z.",
    }),
    pages: z
      .array(
        z
          .object({
            path: relativeRouteSchema.meta({
              description:
                'A path of the dashboard, such as "/orders": it starts with one "/", never "//" or "/\\", and holds no whitespace or control character.',
            }),
            title: z.string().optional().meta({
              description:
                "The link's text. The path is shown when it is absent.",
            }),
          })
          .strict(),
      )
      .min(1),
  })
  .strict()
  .meta({
    description:
      "Written when the mockup is built into real pages. Leave it out while the mockup is a draft: the Mockups page lists a mockup with it as Built and links each page. Also set each built page's livePage to the page it was built into, with the version the builder answered after the build: the Mockups page marks the mockup Out of sync once that page's version moves on.",
  });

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
export const specDataSchema = z
  .object({
    connection: z.string().min(1).meta({
      description:
        "The external connection the app reads, by its id in config.externalConnections of the dms-database module, e.g. crm.",
    }),
    access: connectionAccessSchema.default("read").meta({
      description:
        'What the project lets the DMS do on the connection, as config.externalConnections.<id>.access of dms-database: "read" (the default) or "read-write".',
    }),
  })
  .strict()
  .meta({
    description:
      'Where the mockup\'s data comes from. With access "read", every option that writes rows is an issue naming the connection: rowActions add, edit, duplicate, delete, archive and restore, archiveMode and kanban.draggable on a TableView, and a ResourceForm in a mode other than "view". Only details is allowed on a table.',
  });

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
export const designSystemRefSchema = z.string().regex(SLUG_PATTERN).meta({
  description:
    "The design system the mockup draws with: default for the design/ folder, or the name of a folder of design-systems/. Left out, the mockup draws with the platform's design system.",
});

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
    spaces: spacesSchema.optional(),
    categories: categoriesSchema.optional(),
    sidebar: sidebarSchema.optional(),
    topBar: topBarSchema.optional(),
    dock: dockSchema.optional(),
    layouts: customLayoutsSchema.optional(),
    modules: z.array(z.union([z.string(), customModuleSchema])).optional(),
    pages: z.array(specPageSchema),
    flows: flowsSchema.optional(),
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
    duplicateIds(spec.spaces ?? [], ["spaces"], "space", issue);
    flowIssues(spec.flows ?? [], issue);
    duplicateIds(
      spec.categories ?? [],
      ["categories"],
      "category",
      issue,
      "categories",
    );
    duplicateIds(
      spec.sidebar?.widgets ?? [],
      ["sidebar", "widgets"],
      "sidebar widget",
      issue,
    );
    chromeIssues(spec, issue);
    for (const { path, message, title, hint } of [
      ...moduleIssues(spec.modules ?? [], spec.pages),
      ...layoutIssues(spec.layouts ?? [], spec.pages),
    ]) {
      issue(path, message, { title, hint });
    }
    const categories = new Set(spec.categories?.map(({ id }) => id));
    const known = categories.size
      ? `the categories are ${[...categories].join(", ")}`
      : "the spec has no categories";
    const spaces = new Set(spec.spaces?.map(({ id }) => id));
    const knownSpaces = spaces.size
      ? `the spaces are ${[...spaces].join(", ")}`
      : "the spec has no spaces";
    duplicateIds(spec.pages, ["pages"], "page", issue);
    spec.pages.forEach((page, index) => {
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
      if (page.space !== undefined && !spaces.has(page.space)) {
        issue(
          ["pages", index, "space"],
          `no space has the id "${page.space}": ${knownSpaces}`,
          userText(
            `No space has the id "${page.space}"`,
            "Name a space of the spec",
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
