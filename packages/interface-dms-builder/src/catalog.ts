import type { ConfigObject } from "./values";

/**
 * An import the emitter must add: `import { <name> } from "<module>"`. Either a
 * package `module` specifier (fixed, file-independent) or a `targetFile` absolute
 * path resolved to a relative specifier against the emitting file (e.g. a `$ref`
 * to a local resource class). An import carries one of the two.
 */
export interface ImportRef {
  /**
   * The symbol the code uses, such as `KpiCard`. For a dotted name, such as
   * `DefaultDataTypes.StringType`, the part before the first dot is imported.
   */
  name: string;
  /** A package specifier, written the same in every file. */
  module?: string;
  /** Absolute path of the project file that exports the symbol. */
  targetFile?: string;
}

/** A named region of a container block (e.g. a Tab's slots). */
export interface SlotDescriptor {
  /** What `AddBlockInput.slot` takes to place a child in this region. */
  id: string;
  /** The region's name for a person. */
  label?: string;
  /** What the region is for. */
  description?: string;
}

/**
 * A container whose slots come from its own options rather than being fixed —
 * `Tab`, whose `items[].slot` names each region. Read the option at `optionPath`
 * of the block's config to enumerate them.
 */
export interface DynamicSlots {
  /** The option that lists the regions, such as `items`. */
  optionPath: string;
  /** The key of each entry that holds the slot id, such as `slot`. */
  idKey: string;
  /** The key of each entry that holds its label, such as `label`. */
  labelKey?: string;
}

/** The editor control an option is best edited with. */
export type OptionWidget =
  | "text"
  | "textarea"
  | "number"
  | "range"
  | "switch"
  | "select"
  | "segmented"
  | "icon"
  | "color"
  | "url"
  | "resource"
  | "field"
  | "dataType"
  | "dataSource"
  | "permission"
  | "json"
  | "block";

/** A resource aspect a field must carry for an option naming it to work. */
export type FieldAspect = "listable" | "searchable" | "sortable" | "filterable";

/** How a builder UI should present one option. */
export interface OptionUi {
  /** The option's name for a person; an editor falls back to its key. */
  label?: string;
  widget?: OptionWidget;
  /** Section the option belongs to: `content` | `data` | `appearance` | … */
  group?: string;
  /**
   * Sort order within the group, lowest first. Options without one follow, in
   * the order they are declared.
   */
  order?: number;
  /** Not editable from a config panel — transport-only or code-only. */
  hidden?: boolean;
  placeholder?: string;
  /** The lowest value a number input or a slider offers. */
  min?: number;
  /** The highest value a number input or a slider offers. */
  max?: number;
  /** The increment of a number input or a slider. */
  step?: number;
  /** Dotted path to the option whose value scopes this one. */
  scope?: string;
  /** Block types a `block` widget accepts. */
  blockTypes?: string[];
  /**
   * The options of the block a `block` widget holds that the block holding it
   * supplies itself: a card fetches and heads the chart it wraps.
   */
  supplies?: string[];
  /**
   * The aspect, or aspects, a `field` widget's value must carry on the
   * resource. Naming a field that lacks one is written and then ignored at
   * runtime, so it is refused instead.
   */
  fieldAspect?: FieldAspect | FieldAspect[];
  /**
   * Render an object option's own properties in its group rather than nested
   * under its label — a set of switches that reads as one list of features.
   */
  flatten?: boolean;
  /**
   * What to call each value of an enum, keyed by the value: `Last 30 days`
   * rather than `last-30-days`.
   */
  valueLabels?: Record<string, string>;
  /**
   * The sibling option this one's value can be derived from — a field's key
   * from its label. The builder writes it itself in its simple mode.
   */
  derivedFrom?: string;
  /**
   * The switch this option sits behind, by its label: offered once an author
   * turns it on, left out while it is off.
   */
  optIn?: string;
  /**
   * The sibling option holding the data type this value is one of: a field's
   * default takes the input its type calls for.
   */
  typedBy?: string;
  /** Offered in the builder's advanced view only. */
  advanced?: boolean;
  /** What the builder places a new block with, when not the option's default. */
  initial?: unknown;
}

/** Branches of differing kinds; read `oneOf` rather than `type`. */
type UnionOptionType = "union";

/** The primitive kinds a described option reduces to. */
export type OptionType =
  | "string"
  | "number"
  | "boolean"
  | "object"
  | "array"
  | "record"
  | UnionOptionType
  | "unknown";

/**
 * A JSON-Schema-ish description of one option. Two DMS extensions carry over
 * from the inferred path: `x-dataType` marks a value that is a
 * `new <DataType>(...)` instance (a Form field's `type`), and `x-component`
 * marks one that holds a nested component.
 */
export interface OptionSchema {
  /** An inferred union reads `object`; `oneOf` tells it from a plain object. */
  type: OptionType;
  optional?: boolean;
  nullable?: boolean;
  description?: string;
  /** The value the block takes when the option is left out. */
  default?: unknown;
  /** The only values the option accepts. */
  enum?: Array<string | number | boolean>;
  /** Object shape, keyed by property name. */
  properties?: Record<string, OptionSchema>;
  /** Array element shape. */
  items?: OptionSchema;
  /** Record value shape. */
  values?: OptionSchema;
  /**
   * Record key shape. A key drawn from a closed set carries it as `enum`, so
   * an editor can offer one entry per key.
   */
  keys?: OptionSchema;
  /** Union branches, in declaration order. */
  oneOf?: OptionSchema[];
  /** Property carrying the branch tag of a discriminated union. */
  discriminator?: string;
  /** Positional element shapes of a tuple, in order. */
  prefixItems?: OptionSchema[];
  /** Shapes a value must satisfy at once, for an intersection. */
  allOf?: OptionSchema[];
  /**
   * The shape is deeper than the catalog describes. What is reported is
   * accurate as far as it goes; the value has more structure below it.
   */
  truncated?: boolean;
  /** Absent from an inferred schema. */
  ui?: OptionUi;
  /** The option takes a DataType instance: pass a `DataTypeValue`. */
  "x-dataType"?: boolean;
  /**
   * The option holds a block: pass a `BlockValue`. Children are not options;
   * they are added with `AddBlockInput.parent`.
   */
  "x-component"?: boolean;
  /**
   * The option is handed a table's DataAPI class — a relation's
   * `dataApiController`. Its value is a `$ref` to a resource.
   */
  "x-controller"?: boolean;
}

/**
 * A block's or DataType's options, keyed by option name. Declared schemas
 * (`configOrigin: "annotated"`) carry labels, defaults and widgets; inferred ones
 * carry only what the TypeScript signature revealed.
 */
export type ConfigSchema = Record<string, OptionSchema>;

/**
 * How a block type's emit shape was determined. `annotated`: the DMS declared
 * the block type, and its declaration replaces an inferred one of the same
 * name. `inferred`: the builder read the factory's TypeScript signature. An
 * empty or shallow inferred schema means the type could not be described
 * further, not that the factory takes no options.
 */
export type ConfigOrigin = "inferred" | "annotated";

/**
 * The palette section a block type belongs to. The four the DMS ships are
 * spelled out; a newer DMS declaring another one passes through rather than
 * being dropped, so its blocks stay listable.
 */
export type BlockGroup =
  | "layout"
  | "content"
  | "data"
  | "visualization"
  | (string & {});

/**
 * A block factory the builder can emit and configure. Keyed on `type`. An
 * `inferred` one has no label, icon, group, description, slots or defaults,
 * and always reads as a container.
 */
export interface BlockTypeDescriptor {
  /**
   * Factory export name, e.g. `KpiCard` — the catalog key, and what
   * `AddBlockInput.type` takes.
   */
  type: string;
  /** The import the builder adds to a page that uses the factory. */
  import: ImportRef;
  /** Frontend component name the factory emits, e.g. `dms-kpi-card`. */
  componentName?: string;
  /** Human label for the palette; falls back to `type`. */
  label?: string;
  /** The palette's icon for the block. */
  icon?: string;
  group?: BlockGroup;
  /**
   * Whether the block accepts `.child(...)`. `SetPageBlocks` refuses children
   * under a block that does not; `AddBlock` does not check it.
   */
  container: boolean;
  /**
   * Block types accepted as children; any type when absent. `SetPageBlocks`
   * refuses another type; `AddBlock` does not check it.
   */
  allowedChildren?: string[];
  /** The regions the block always has; absent when it has none of its own. */
  slots?: SlotDescriptor[];
  /** Set instead of `slots` when the block's own options name its regions. */
  dynamicSlots?: DynamicSlots;
  /** The options object the factory takes. */
  config: ConfigSchema;
  /** Option values the factory applies when the caller omits them. */
  defaults?: ConfigObject;
  /** Schema of the metadata a child carries, e.g. `{ colSpan }`. */
  childMeta?: ConfigSchema;
  /**
   * Options the factory sets itself whatever the caller passes — a chart's
   * `type`, which is what tells `dms-chart-block` which chart to draw. Emitting them
   * is unnecessary; a consumer rendering from the descriptor alone merges them
   * in.
   */
  fixedOptions?: ConfigObject;
  /** Where `config` comes from: the DMS's declaration or the factory's types. */
  configOrigin: ConfigOrigin;
  /** What the block shows, for a person or an agent choosing one. */
  description?: string;
  /**
   * True when the factory takes a leading controller-class argument before its
   * options object (e.g. `TableView(controller, options)`). Such blocks require
   * `AddBlockInput.controller`; `config` describes the options (second) argument.
   */
  controllerArg?: boolean;
  /**
   * The children an editor places in a new block of this type, as the DMS's
   * own helper places them in code: a `PageToolbar`'s `LiveToggle` and
   * `PeriodSelector` with the defaults of `pageToolbar()`.
   */
  initialChildren?: BlockInitialChild[];
}

/** One child a new block starts with (see `BlockTypeDescriptor.initialChildren`). */
export interface BlockInitialChild {
  /** The child id under its parent, the one roles name it by. */
  id: string;
  /** The child's block type, a key of the catalog (`LiveToggle`). */
  type: string;
  /** The child's options. */
  options: ConfigObject;
}

/** A DataType usable as a Form field's `type`, or a table column's. */
export interface DataTypeDescriptor {
  /**
   * Registered id, e.g. `string` | `number` | `select`: what
   * `DataTypeValue.$dataType` takes.
   */
  id: string;
  /** The import the builder adds for the DataType's class. */
  import: ImportRef;
  /** The options the DataType's constructor takes. */
  config: ConfigSchema;
  /** Never set: the builder reads no description from a DataType's class. */
  description?: string;
}

/** The full set of block types and DataTypes the builder can emit. */
export interface BlockCatalog {
  /** The declared block types first, then the inferred ones. */
  blocks: BlockTypeDescriptor[];
  dataTypes: DataTypeDescriptor[];
  /**
   * Names a resource field may not take: they collide with a generated
   * DataController route or a Model member, and are rejected with
   * `invalid_config`. Reported here so a caller can pick a valid name up front
   * rather than carrying its own copy of the list.
   */
  reservedFieldNames: string[];
  /**
   * ISO time at which the builder built the catalog, and its cache key. The
   * builder keeps the catalog until `RefreshSourceIndex` is called without a
   * `page`.
   */
  generatedAt: string;
}

/**
 * A route a developer declared as something a block may read.
 *
 * Listed beside the calculations the builder generates, so a source editor
 * offers both in one place. The builder never reads or rewrites the code behind
 * one: it knows only what the declaration says.
 */
export interface DataSourceDescriptor {
  id: string;
  title: string;
  description?: string;
  /** The shape it answers with, matched against what a block can read. */
  responseKind: string;
  /** The path a block fetches, as declared. */
  path: string;
  /** `GET` when absent. */
  method?: string;
  /** Parameters it takes, in the same vocabulary as a block's options. */
  params?: ConfigSchema;
  /** The query parameters it reads a period from, when it takes one. */
  period?: { from: string; to: string };
}
