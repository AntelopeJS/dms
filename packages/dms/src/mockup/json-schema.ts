import type {
  BlockOptionSchema,
  BlockTypeDescriptor,
} from "@antelopejs/interface-dms/base/block-types";
import { CONTROLLER_BLOCKS } from "./controller-blocks";
import type { Json, JsonObject } from "./model";
import {
  categoriesSchema,
  customLayoutsSchema,
  designSystemRefSchema,
  dockSchema,
  jsonObjectSchema,
  jsonSchema,
  mockupBuiltSchema,
  mockupSourceSchema,
  pageBaseSchema,
  sidebarSchema,
  specDataSchema,
  specFixturesSchema,
  topBarSchema,
} from "./model";
import {
  ENTITIES_SCHEMA,
  ENTITY_FIXTURE_DEFINITION,
  FIXTURES_SCHEMA,
} from "./json-schema-entities";
import { modulesSchema } from "./modules-schema";
import {
  SKETCH_DEFAULT_HEIGHT,
  SKETCH_MAX_CAPTION,
  SKETCH_MAX_HEIGHT,
  SKETCH_MAX_SOURCE,
  SKETCH_MIN_HEIGHT,
  SKETCH_TYPE,
} from "./sketch";
import { SKETCH_HEIGHT_DESCRIPTION } from "./sketch-limits";
import {
  CUSTOM_PAGE_PROPERTIES,
  CUSTOM_PAGE_RULE,
  SKETCH_COMPONENT,
  SKETCH_STATES,
} from "./json-schema-sketch";
import { COMPOSITION_TYPE } from "./compositions";
import {
  COMPOSITION_NODE,
  COMPOSITION_OPTIONS,
  zodJsonSchema,
} from "./json-schema-composition";
import { GENERATE_DEFINITION } from "./json-schema-generate";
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

const PAGE_BASE = zodJsonSchema(pageBaseSchema);

const PAGE_DEFINITION: JsonObject = {
  type: "object",
  required: PAGE_BASE.required ?? ["id", "title"],
  additionalProperties: false,
  ...CUSTOM_PAGE_RULE,
  properties: {
    ...CUSTOM_PAGE_PROPERTIES,
    ...jsonObjectSchema.parse(PAGE_BASE.properties),
    fixtures: FIXTURES_SCHEMA,
    tree: {
      type: "array",
      items: NODE_REF,
      description:
        "The blocks, top to bottom. A string option \"page:<id>\", at any depth, links to the spec page of that id: a block's link, a button's or a row action's target URL, a tab's link.",
    },
  },
};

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
      source: zodJsonSchema(mockupSourceSchema),
      design: zodJsonSchema(designSystemRefSchema),
      built: zodJsonSchema(mockupBuiltSchema),
      data: zodJsonSchema(specDataSchema),
      entities: ENTITIES_SCHEMA,
      fixtures: zodJsonSchema(specFixturesSchema),
      categories: zodJsonSchema(categoriesSchema),
      sidebar: zodJsonSchema(sidebarSchema),
      topBar: zodJsonSchema(topBarSchema),
      dock: zodJsonSchema(dockSchema),
      layouts: zodJsonSchema(customLayoutsSchema),
      modules: modulesSchema(moduleIds),
      pages: {
        type: "array",
        description:
          "May be empty: create the mockup first and add its pages later.",
        items: { $ref: "#/$defs/page" },
      },
    },
    $defs: {
      page: PAGE_DEFINITION,
      generate: GENERATE_DEFINITION,
      entityFixture: ENTITY_FIXTURE_DEFINITION,
      node: { oneOf: [...branches, SKETCH_NODE, COMPONENT_NODE] },
      composition: COMPOSITION_NODE,
    },
  };
}
