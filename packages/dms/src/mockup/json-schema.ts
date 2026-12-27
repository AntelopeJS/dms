import type {
  BlockOptionSchema,
  BlockTypeDescriptor,
} from "@antelopejs/interface-dms/base/block-types";
import { CONTROLLER_BLOCKS } from "./controller-blocks";
import { DATA_SCHEMA } from "./data-access";
import type { Json, JsonObject } from "./model";
import {
  ENTITIES_SCHEMA,
  entityFixtureDefinition,
  FIXTURES_SCHEMA,
  SPEC_FIXTURES_SCHEMA,
} from "./json-schema-entities";
import { PAGE_PLACEMENT_PROPERTIES } from "./json-schema-placement";
import { modulesSchema } from "./modules-schema";
import {
  jsonSchema,
  KEY_PATTERN,
  LIVE_ROUTE_PATTERN,
  MAX_RELATIVE_ROUTE,
  MOCKUP_SOURCES,
  RELATIVE_ROUTE_PATTERN,
  ROUTE_PARAM_PATTERN,
  SLUG_PATTERN,
} from "./model";
import {
  SKETCH_DEFAULT_HEIGHT,
  SKETCH_MAX_CAPTION,
  SKETCH_MAX_HEIGHT,
  SKETCH_MAX_SOURCE,
  SKETCH_MIN_HEIGHT,
  SKETCH_TYPE,
} from "./sketch";
import {
  CUSTOM_PAGE_PROPERTIES,
  CUSTOM_PAGE_RULE,
  SKETCH_COMPONENT,
  SKETCH_HEIGHT_DESCRIPTION,
  SKETCH_STATES,
  SIDEBAR_SCHEMA,
} from "./json-schema-sketch";
import { COMPOSITION_TYPE } from "./compositions";
import {
  COMPOSITION_NODE,
  COMPOSITION_OPTIONS,
} from "./json-schema-composition";
import { DOCK_SCHEMA, TOP_BAR_SCHEMA } from "./json-schema-chrome";
import { generateDefinition } from "./json-schema-generate";
import { HEADER_ACTION } from "./json-schema-header";
import { LAYOUTS_SCHEMA, PAGE_LAYOUT } from "./json-schema-layout";
import { previewOptionsOf } from "./validate";

const DRAFT = "https://json-schema.org/draft/2020-12/schema";
const NODE_REF: JsonObject = { $ref: "#/$defs/node" };

type Describe = (option: BlockOptionSchema) => JsonObject;

/** The JSON Schema type of each described option type. */
const OPTION_TYPES: Record<BlockOptionSchema["type"], Describe> = {
  string: () => ({ type: "string" }),
  number: () => ({ type: "number" }),
  boolean: () => ({ type: "boolean" }),
  unknown: () => ({}),
  object: (option) => ({
    ...objectSchema(option.properties ?? {}),
    ...keyNames(option),
  }),
  array: (option) => ({
    type: "array",
    ...(option.items && { items: describeOption(option.items) }),
    ...(option.prefixItems && {
      prefixItems: option.prefixItems.map(describeOption),
    }),
  }),
  record: (option) => ({
    type: "object",
    ...(option.values && {
      additionalProperties: describeOption(option.values),
    }),
    ...keyNames(option),
  }),
  union: (option): JsonObject =>
    option.oneOf?.length ? { anyOf: option.oneOf.map(describeOption) } : {},
};

/** The keys an option's object may hold, when it names them all. */
function keyNames({ keys }: BlockOptionSchema): JsonObject {
  return keys?.enum ? { propertyNames: { enum: keys.enum } } : {};
}

function annotations(option: BlockOptionSchema): JsonObject {
  const value: JsonObject = {};
  if (option.description) value.description = option.description;
  if (option.enum) value.enum = option.enum;
  if (option.allOf) value.allOf = option.allOf.map(describeOption);
  const fallback = jsonSchema.safeParse(option.default);
  if (option.default !== undefined && fallback.success) {
    value.default = fallback.data;
  }
  return value;
}

/** One option described by the registry, as JSON Schema. */
function describeOption(option: BlockOptionSchema): JsonObject {
  const described: JsonObject = {
    ...OPTION_TYPES[option.type](option),
    ...annotations(option),
  };
  return option.nullable ? { anyOf: [described, { type: "null" }] } : described;
}

function isRequired(option: BlockOptionSchema): boolean {
  return !option.optional && option.default === undefined;
}

/**
 * An options object. It stays open: the preview format carries keys a
 * factory's input lacks, a serialized form's `fieldIds` for one.
 */
function objectSchema(
  properties: Record<string, BlockOptionSchema>,
): JsonObject {
  const entries = Object.entries(properties);
  const required: Json[] = entries
    .filter(([, option]) => isRequired(option))
    .map(([key]) => key);
  return {
    type: "object",
    properties: Object.fromEntries(
      entries.map(([key, option]) => [key, describeOption(option)]),
    ),
    ...(required.length && { required }),
  };
}

/** Whether `options` refuses an empty object, so a node must write some. */
function needsOptions(options: JsonObject): boolean {
  return options.required !== undefined || options.oneOf !== undefined;
}

const NODE_PLACEMENT: JsonObject = {
  id: { type: "string", description: "The child's id under its parent." },
  slot: { type: "string", description: "The parent's slot it renders in." },
  colSpan: { type: "number", description: "Columns it spans in a grid." },
};

function blockNode(type: string, options: JsonObject): JsonObject {
  return {
    type: "object",
    required: ["type", ...(needsOptions(options) ? ["options"] : [])],
    additionalProperties: false,
    properties: {
      type: { const: type },
      componentName: { type: "string" },
      options,
      children: { type: "array", items: NODE_REF },
      ...NODE_PLACEMENT,
    },
  };
}

/** The options a spec writes for a block type, or undefined if none can be. */
function blockOptions(descriptor: BlockTypeDescriptor): JsonObject | undefined {
  if (descriptor.type === COMPOSITION_TYPE) return COMPOSITION_OPTIONS;
  const block = CONTROLLER_BLOCKS.get(descriptor.type);
  if (block) {
    return {
      ...objectSchema(block.options(descriptor)),
      ...(block.optionKeys && {
        propertyNames: { enum: [...block.optionKeys] },
      }),
    };
  }
  return descriptor.controllerArg
    ? undefined
    : objectSchema(previewOptionsOf(descriptor));
}

const SKETCH_NODE: JsonObject = {
  type: "object",
  required: ["type", "options"],
  additionalProperties: false,
  description: "Static HTML and CSS of a part the DMS has no block for.",
  properties: {
    type: { const: SKETCH_TYPE },
    componentName: { type: "string" },
    options: {
      type: "object",
      required: ["html"],
      additionalProperties: false,
      properties: {
        html: {
          type: "string",
          maxLength: SKETCH_MAX_SOURCE,
          description:
            'Static markup, no script or handler. An <a> links to an #anchor, or to a spec page with href="page:<id>".',
        },
        css: { type: "string", maxLength: SKETCH_MAX_SOURCE },
        height: {
          type: "integer",
          minimum: SKETCH_MIN_HEIGHT,
          maximum: SKETCH_MAX_HEIGHT,
          default: SKETCH_DEFAULT_HEIGHT,
          description: SKETCH_HEIGHT_DESCRIPTION,
        },
        caption: { type: "string", maxLength: SKETCH_MAX_CAPTION },
        states: SKETCH_STATES,
        component: SKETCH_COMPONENT,
      },
    },
    children: { type: "array", maxItems: 0 },
    ...NODE_PLACEMENT,
  },
};

const COMPONENT_NODE: JsonObject = {
  type: "object",
  required: ["componentName"],
  additionalProperties: false,
  description: "A block named by the component it emits, e.g. dms-kpi-card.",
  properties: {
    componentName: { type: "string" },
    options: { type: "object" },
    children: { type: "array", items: NODE_REF },
    ...NODE_PLACEMENT,
  },
};

function pageDefinition(): JsonObject {
  return {
    type: "object",
    required: ["id", "title"],
    additionalProperties: false,
    ...CUSTOM_PAGE_RULE,
    properties: {
      ...CUSTOM_PAGE_PROPERTIES,
      id: { type: "string", pattern: SLUG_PATTERN.source },
      title: {
        type: "string",
        description:
          "The page's display name, drawn as the title of the page header.",
      },
      category: {
        type: "string",
        description:
          'The id of the categories entry the page is listed under in the sidebar. Left out, the page is in the default "Pages" section. A page with a module sits at its module\'s root: it sets no category.',
      },
      ...PAGE_PLACEMENT_PROPERTIES,
      menu: {
        type: "boolean",
        default: true,
        description:
          "false leaves the page out of the sidebar, as a detail or form page the dashboard opens from another page: the viewer still lists it, marked hidden.",
      },
      parent: {
        type: "string",
        pattern: SLUG_PATTERN.source,
        description:
          "The id of the page this one is a sub-page of, such as a list's detail page. Its blocks read the fixtures of its parents that it does not hold itself.",
      },
      route: {
        type: "string",
        pattern: ROUTE_PARAM_PATTERN.source,
        description:
          'A route parameter, ":id": the page shows one row. An option "fixture:<key>" naming a parent\'s rows reads the row whose _id, else id, is the parameter, a "page:<id>" link from a table row passes that row\'s id, and a TableView lists only the rows of a parent\'s fixture that belong to it with routeParamFilters, { "id": { "field": "orderId" } }. Needs a parent.',
      },
      icon: {
        type: "string",
        description:
          "The page's icon (MenuOptions.icon), drawn in the badge of the page header, e.g. i-ph-shopping-cart.",
      },
      description: {
        type: "string",
        description:
          "The page's description (MenuOptions.description), drawn under the title in the page header.",
      },
      headerActions: {
        type: "array",
        items: HEADER_ACTION,
        description:
          "The buttons right of the title, in order, as DefaultLayout({ headerActions }) declares them.",
      },
      layout: PAGE_LAYOUT,
      options: {
        type: "object",
        additionalProperties: false,
        properties: {
          theme: { enum: ["light", "dark"] },
          locale: { type: "string" },
          padding: { type: "boolean", default: true },
        },
      },
      livePage: {
        type: "object",
        required: ["ref", "version"],
        additionalProperties: false,
        description:
          "The live page this page was converted from (mockup_from_page) or built into, and its version then. Build it updates that page instead of creating a new one.",
        properties: {
          ref: {
            type: "string",
            minLength: 1,
            description: "Its builder ref.",
          },
          version: {
            type: "string",
            description: "Its source file's version at the conversion.",
          },
          recordedAt: {
            type: "string",
            format: "date-time",
            description:
              "When that version was recorded, an ISO 8601 date and time: the conversion, or the last build into the page.",
          },
        },
      },
      liveRoutes: {
        type: "object",
        propertyNames: { pattern: KEY_PATTERN.source },
        additionalProperties: {
          type: "string",
          pattern: LIVE_ROUTE_PATTERN.source,
          maxLength: MAX_RELATIVE_ROUTE,
        },
        description:
          'The live route a fixture key stands for: a page converted from a live page reads it, through an option "fixture:<key>", in place of the fixture.',
      },
      fixtures: FIXTURES_SCHEMA,
      tree: {
        type: "array",
        items: NODE_REF,
        description:
          "The blocks, top to bottom. A string option \"page:<id>\", at any depth, links to the spec page of that id: a block's link, a button's or a row action's target URL, a tab's link.",
      },
    },
  };
}

function builtDefinition(): JsonObject {
  return {
    type: "object",
    required: ["at", "pages"],
    additionalProperties: false,
    description:
      "Written when the mockup is built into real pages. Leave it out while the mockup is a draft: the Mockups page lists a mockup with it as Built and links each page. Also set each built page's livePage to the page it was built into, with the version the builder answered after the build: the Mockups page marks the mockup Out of sync once that page's version moves on.",
    properties: {
      at: {
        type: "string",
        format: "date-time",
        description:
          "When the build finished, an ISO 8601 date and time, e.g. 2026-11-13T10:00:00Z.",
      },
      pages: {
        type: "array",
        minItems: 1,
        items: {
          type: "object",
          required: ["path"],
          additionalProperties: false,
          properties: {
            path: {
              type: "string",
              pattern: RELATIVE_ROUTE_PATTERN.source,
              maxLength: MAX_RELATIVE_ROUTE,
              description:
                'A path of the dashboard, such as "/orders": it starts with one "/", never "//" or "/\\", and holds no whitespace or control character.',
            },
            title: {
              type: "string",
              description:
                "The link's text. The path is shown when it is absent.",
            },
          },
        },
      },
    },
  };
}

/**
 * The JSON Schema of `spec.json`, with one node branch per block type of
 * `descriptors`, keyed on `type`, plus the sketch and `componentName` nodes,
 * and `moduleIds`, the ids of the module store's catalog, as the modules a
 * spec may list.
 */
export function buildMockupSchema(
  descriptors: readonly BlockTypeDescriptor[],
  moduleIds: readonly string[],
): JsonObject {
  const sorted = [...descriptors].sort((left, right) =>
    left.type < right.type ? -1 : 1,
  );
  const branches = sorted.flatMap((descriptor) => {
    const options = blockOptions(descriptor);
    return options ? [blockNode(descriptor.type, options)] : [];
  });
  return {
    $schema: DRAFT,
    title: "DMS mockup spec",
    type: "object",
    required: ["version", "pages"],
    additionalProperties: false,
    properties: {
      $schema: { type: "string" },
      version: { const: 1 },
      title: { type: "string" },
      source: {
        enum: [...MOCKUP_SOURCES],
        description:
          "Who wrote this mockup: chat (the dashboard chat), claude-code or codex. Set it when you create the spec.",
      },
      design: {
        type: "string",
        pattern: SLUG_PATTERN.source,
        description:
          "The design system the mockup draws with: default for the design/ folder, or the name of a folder of design-systems/. Left out, the mockup draws with the platform's design system.",
      },
      built: builtDefinition(),
      data: DATA_SCHEMA,
      entities: ENTITIES_SCHEMA,
      fixtures: SPEC_FIXTURES_SCHEMA,
      categories: {
        type: "array",
        description:
          "The sections of the sidebar, in the menu's order, as categories of the dashboard's menu (RootCategory). A page names one in its category.",
        items: {
          type: "object",
          required: ["id", "title"],
          additionalProperties: false,
          properties: {
            id: { type: "string", pattern: SLUG_PATTERN.source },
            title: { type: "string" },
            icon: {
              type: "string",
              description: "An icon name, e.g. i-ph-shopping-cart.",
            },
            placement: {
              type: "string",
              enum: ["footer"],
              description:
                'The section is pinned in the sidebar footer, above Modules, as RootCategory\'s placement: "footer". Left out, it sits in the scrolling menu.',
            },
          },
        },
      },
      sidebar: SIDEBAR_SCHEMA,
      topBar: TOP_BAR_SCHEMA,
      dock: DOCK_SCHEMA,
      layouts: LAYOUTS_SCHEMA,
      modules: modulesSchema(moduleIds),
      pages: {
        type: "array",
        description:
          "May be empty: create the mockup first and add its pages later.",
        items: { $ref: "#/$defs/page" },
      },
    },
    $defs: {
      page: pageDefinition(),
      generate: generateDefinition(),
      entityFixture: entityFixtureDefinition(),
      node: { oneOf: [...branches, SKETCH_NODE, COMPONENT_NODE] },
      composition: COMPOSITION_NODE,
    },
  };
}
