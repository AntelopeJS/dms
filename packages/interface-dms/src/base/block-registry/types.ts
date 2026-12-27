import type { z } from "zod";
import type { ComponentAnatomy } from "../../component-anatomy";
import type { JsonValue } from "../../json";

/**
 * Asserts an options schema against the factory's own options type: a schema
 * whose input drifts from the interface stops compiling.
 *
 * ```typescript
 * export const GridSchema = z.object({ … }) satisfies BlockOptionsFor<GridOptions>;
 * ```
 */
export type BlockOptionsFor<Options> = z.ZodType<unknown, Options>;

/**
 * The editor control a block option is best edited with. `text` is the fallback
 * when no hint is declared and the option is a plain string.
 */
export type BlockOptionWidget =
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
  | "query"
  | "dataSource"
  | "permission"
  | "json"
  | "block";

/** Presentation hints a builder UI applies to one option. */
export interface BlockOptionUi {
  /** Human label; defaults to the option key when absent. */
  label?: string;
  /**
   * Without it, the Studio offers a select for an option with `enum` values,
   * else the control of the option's type.
   */
  widget?: BlockOptionWidget;
  /** Section the option is grouped under in the config panel. */
  group?: BlockOptionGroup;
  /** Sort order within the group; unordered options follow declaration order. */
  order?: number;
  /** Excluded from the config panel (transport-only options). */
  hidden?: boolean;
  /** Shown in the empty input; it is never saved as the value. */
  placeholder?: string;
  /**
   * Smallest value the input offers, and the value a required number starts at
   * in a new block. Only the schema refuses a smaller one.
   */
  min?: number;
  /** Largest value the input offers. Only the schema refuses a larger one. */
  max?: number;
  /** Increment of the input. Only the schema refuses a value between two steps. */
  step?: number;
  /**
   * Dotted path to the option whose value scopes this one — a `field` widget
   * scoped by the block's resource, for instance.
   */
  scope?: string;
  /** Block types accepted by a `block` widget. */
  blockTypes?: string[];
  /**
   * The options of the block a `block` widget holds that this block supplies
   * itself, which an editor leaves out: a card fetches the series its chart
   * draws and heads it, so the chart's own source and title are never read.
   */
  supplies?: string[];
  /**
   * The aspect(s) a `field` widget's value must carry on the resource. Sorting
   * on a field that is not sortable, or filtering on one that is not
   * filterable, is written and then ignored at runtime — so the option says
   * which aspects it needs and the value is checked against every one of them.
   *
   * An option may need more than one: a Kanban groups by a field it both reads
   * off the listed row and filters each column with.
   */
  fieldAspect?: FieldAspect | FieldAspect[];
  /**
   * Render an object option's own properties in its group rather than nested
   * under its label — a set of switches that reads as one list of features.
   */
  flatten?: boolean;
  /**
   * What to call each value of an enum, keyed by the value. An editor shows
   * these in place of the raw values: `Last 30 days` rather than
   * `last-30-days`.
   */
  valueLabels?: Record<string, string>;
  /**
   * The sibling option this one's value can be derived from — a field's key
   * from its label. An editor may write it itself, and keep it following that
   * option for as long as nobody has set it by hand, sparing an author a name
   * that only code reads.
   */
  derivedFrom?: string;
  /**
   * The switch this option sits behind, by its label. Options naming the same
   * one are offered together once an author turns it on, and left out — the
   * block falling back on its own behaviour — while it is off.
   */
  optIn?: string;
  /**
   * The sibling option holding the data type this value is one of — a field's
   * default takes the field's own type. An editor offers the input that type
   * calls for, and keeps the JSON box for a type it has none for.
   */
  typedBy?: string;
  /**
   * Offered in an editor's advanced view only: a setting that is an address,
   * a method or a key is written for whoever reads the code, and an editor's
   * simple view writes it for its author instead.
   */
  advanced?: boolean;
  /**
   * What an editor places a new block with, when that is not what the option
   * defaults to: a form placed by hand shows its buttons from the start.
   */
  initial?: unknown;
  /**
   * What the block does with what it fetches, for a `dataSource` option.
   *
   * A source editor offers only the calculations whose answer this block can
   * read: a card wants one number, a chart wants one point per group, a ranked
   * list wants those points as entries. Without it an editor would let someone
   * wire a series into a slot that renders a single value.
   */
  // oxlint-disable-next-line anti-slop/no-shape-in-symbol-names -- Preserve the published source compatibility property and its public type name.
  responseShape?: BlockResponseShape;
  /**
   * The option this block reads its period from, for a `dataSource` option.
   *
   * Binding a source to a period means writing two options at once — the source
   * itself, and the scope it follows — and only the block knows what its own
   * period option is called.
   */
  periodOption?: string;
}

/**
 * The shape of the answer a block reads from its data source.
 *
 * `value` is one number, `series` one point per group, `items` those points as a
 * ranked list, and `card` a number and its series together.
 */
// oxlint-disable-next-line anti-slop/no-shape-in-symbol-names -- This type name is part of the published wildcard-subpath contract.
export type BlockResponseShape = "value" | "series" | "items" | "card";

/**
 * A resource aspect a field must carry for an option naming it to work at
 * runtime: listed by the list route, full-text searchable, sortable, or
 * column-filterable.
 */
export type FieldAspect = "listable" | "searchable" | "sortable" | "filterable";

/** The sections a config panel lays its options out in, in this order. */
export type BlockOptionGroup =
  | "content"
  | "features"
  | "data"
  | "appearance"
  | "layout"
  | "behavior"
  | "advanced";

/** The primitive kinds a described option can reduce to. */
export type BlockOptionType =
  | "string"
  | "number"
  | "boolean"
  | "object"
  | "array"
  | "record"
  | "union"
  | "unknown";

/**
 * A JSON-serializable description of one option, derived from its zod schema.
 * Nested shapes are described recursively through `properties`, `items`,
 * `values` and `oneOf`.
 */
export interface BlockOptionSchema {
  /**
   * `union` has its branches in `oneOf`. `unknown` is an option its zod schema
   * does not describe.
   */
  type: BlockOptionType;
  /** Present only when `true`. */
  optional?: boolean;
  /** Present only when `true`. */
  nullable?: boolean;
  /** The text of the schema's outermost `.describe()`. */
  description?: string;
  /** A copy of the value the schema gives to `.default()`. */
  default?: unknown;
  /** The values accepted, for an enum or a union of literals. */
  enum?: Array<string | number | boolean>;
  /** Object shape, keyed by property name. */
  properties?: Record<string, BlockOptionSchema>;
  /** Array element shape. */
  items?: BlockOptionSchema;
  /** Record value shape. */
  values?: BlockOptionSchema;
  /**
   * Record key shape. A key drawn from a closed set carries it as `enum`, so
   * an editor can offer one entry per key rather than a free-form object.
   */
  keys?: BlockOptionSchema;
  /** Union branches, in declaration order. */
  oneOf?: BlockOptionSchema[];
  /** Property carrying the branch tag of a discriminated union. */
  discriminator?: string;
  /** Positional element shapes of a tuple, in order. */
  prefixItems?: BlockOptionSchema[];
  /** Shapes a value must satisfy at once, for an intersection. */
  allOf?: BlockOptionSchema[];
  /**
   * The shape is deeper than the walker describes. What is reported is accurate
   * as far as it goes; the value has more structure below it.
   */
  truncated?: boolean;
  /** The hints `ui()` attached to the option. */
  ui?: BlockOptionUi;
}

/** A named region a container block renders its children into. */
export interface BlockSlotDefinition {
  /** What a child's `slot` names. */
  id: string;
  label?: string;
  description?: string;
}

/**
 * A container whose slots are declared by its own options rather than fixed —
 * `Tab`, whose `items[].slot` names each region.
 */
export interface BlockDynamicSlots {
  /** Dotted path to the option array holding the slot descriptors. */
  optionPath: string;
  /** Property of each entry holding the slot id. */
  idKey: string;
  /** Property of each entry holding the slot label. */
  labelKey?: string;
}

/**
 * Palette metadata for a block type, and its {@link ComponentAnatomy}: every
 * built-in block type declares its `level` and `madeOf`.
 */
export interface BlockTypeMeta extends ComponentAnatomy {
  /** Shown by the Studio in place of the block's `type`. */
  name: string;
  /** The Studio's Add tab draws a square without it. */
  icon?: string;
  /** Shown in the Studio's Add tab on hover, and searched there. */
  description?: string;
  /** Palette section, e.g. `layout` | `data` | `visualization`. */
  group?: BlockTypeGroup;
}

/**
 * The palette section a block type is listed in. The Studio lists a block type
 * without one under `other`.
 */
export type BlockTypeGroup = "layout" | "content" | "data" | "visualization";

/**
 * What a block type is drawn with in the mockup's Components tab: its options
 * over the defaults, its children, and the fixtures its options name as
 * `fixture:<key>`, as in a mockup spec.
 *
 * A block with display modes that exclude each other lists one
 * {@link BlockSampleVariant} per mode in `variants`: the card draws a tab for
 * each, the sample itself first.
 */
export interface BlockSample {
  options?: { [key: string]: JsonValue };
  children?: BlockSampleChild[];
  fixtures?: { [key: string]: JsonValue };
  /** The tab label of this sample on its card, when it has `variants` (`"Table"`); `"Default"` while unset. */
  label?: string;
  /**
   * The block the sample is drawn inside, for a block that draws nothing on
   * its own, such as a `Spacer`: the block sits between `before` and `after`.
   */
  parent?: BlockSampleParent;
  /**
   * The card's other tabs, in order. Each is a whole sample: nothing merges
   * from this one, so a variant that shares options spreads a constant.
   */
  variants?: BlockSampleVariant[];
}

/** One more tab of a card: a whole {@link BlockSample}, with the id and the label its tab strip needs. */
export interface BlockSampleVariant extends Omit<
  BlockSample,
  "variants" | "label"
> {
  /** Unique on its block type, and never `"default"`, which names the {@link BlockSample} itself. Letters, digits, `_` and `-`, at most 80. */
  id: string;
  /** The tab label on the card. */
  label: string;
  /**
   * Drawn while its data loads: the preview holds back every fixture answer
   * its tree reads, so the block never leaves its loading state. Only on a
   * block that fetches.
   */
  loading?: true;
}

/** The block a {@link BlockSample} is drawn inside. */
export interface BlockSampleParent {
  /** The parent's block type, a key of the catalog (`HStack`). */
  type: string;
  /** The parent's options, as a mockup node writes them. */
  options?: { [key: string]: JsonValue };
  /** The nodes before the block, in order. */
  before?: BlockSampleChild[];
  /** The nodes after the block, in order. */
  after?: BlockSampleChild[];
}

/** One child of a {@link BlockSample}, written as a mockup node. */
export interface BlockSampleChild {
  /** The child's block type, a key of the catalog (`HStack`). */
  type: string;
  /**
   * The child's id under its parent, its position by default. It can name a
   * block option the child fills (`chart` in a `ChartCard`).
   */
  id?: string;
  /** The `id` of the parent's slot the child goes in. */
  slot?: string;
  /** The columns the child spans in a `GridRow`. */
  colSpan?: number;
  options?: { [key: string]: JsonValue };
  children?: BlockSampleChild[];
}

/**
 * One field of the rows a block's answer reads as.
 *
 * @experimental
 */
export interface BlockReadField {
  /** The property of the answer, or of each entry of its `list`. */
  field: string;
  /** What a person calls it; the field's name when absent. */
  header?: string;
  /** Its data type id (`"number"`, `"string"`). */
  type?: string;
}

/**
 * The answer of a block's own arrangement: one row, or a list of them. Only
 * the fields named reach an AI agent.
 *
 * @experimental
 */
export interface BlockReadRows {
  /** The answer's property holding the rows; the answer is the one row when absent. */
  list?: string;
  /** The columns of the rows. A field of the answer left out here is never read. */
  fields: BlockReadField[];
}

/**
 * How a block's answer reads as rows: one of the arrangements the built-in
 * blocks fetch (see {@link BlockResponseShape}), or the block's own. A `card`
 * holds the chart that draws its points as a child: for a member whose role
 * leaves that child out, only its figure is read.
 *
 * @experimental
 */
export type BlockReadAnswer =
  | "value"
  | "series"
  | "items"
  | "card"
  | BlockReadRows;

/**
 * Where a block reads its answer from: the option holding its URL, or the one
 * URL its component always fetches. An option named `x` is read with the
 * method the option `xMethod` holds, and follows the `periodScope` option, as
 * the built-in blocks' `fetchUrl` does.
 *
 * @experimental
 */
export type BlockReadSource = { option: string } | { url: string };

/**
 * What the AI data tools read of a block, as the member sees it: they fetch
 * its source as that member and hand its answer over as rows.
 *
 * @experimental
 */
export interface BlockRead {
  source: BlockReadSource;
  answer: BlockReadAnswer;
  /** What the rows are, told to the agent; the type's `meta.description` when absent. */
  description?: string;
}

/** A block type as declared next to its factory. */
export interface BlockTypeDefinition {
  /** Factory export name — the catalog key, e.g. `KpiCard`. */
  type: string;
  /** Frontend component name the factory emits, e.g. `dms-kpi-card`. */
  componentName: string;
  meta: BlockTypeMeta;
  /**
   * Options schema; absent for a factory taking none.
   *
   * `watchActions` is deliberately left out of every declaration: it carries the
   * reactivity wiring `.watch()` emits, not a value an author sets by hand, so a
   * builder has no business offering it.
   */
  schema?: z.ZodType;
  /** Whether the block accepts `.child(...)`. */
  container?: boolean;
  /** Block types accepted as children; any type when absent. */
  allowedChildren?: string[];
  /** The regions a child's `slot` can name. */
  slots?: BlockSlotDefinition[];
  /** Regions the block's own options list, on top of `slots`. */
  dynamicSlots?: BlockDynamicSlots;
  /** Schema of the metadata a child carries, e.g. `{ colSpan }`. */
  childMeta?: z.ZodType;
  /**
   * Options the factory sets itself, whatever the caller passes — a chart's
   * `type`, which is what tells `dms-chart-block` which chart to draw. A consumer
   * rendering from the descriptor alone has to merge these in.
   */
  // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- Published factory defaults contain application-owned option values; each registered block owns their schema.
  fixedOptions?: Record<string, unknown>;
  /** Whether the factory takes a leading controller class before its options. */
  controllerArg?: boolean;
  /**
   * The children an editor places in a new block of this type, as the
   * module-side helper places them in code: `pageToolbar()`'s `LiveToggle`
   * and `PeriodSelector` with their defaults. An editor reads them here
   * rather than keeping its own copy of those defaults.
   */
  initialChildren?: BlockInitialChild[];
  /**
   * What the AI data tools read of the block. Absent, a block whose source
   * option states its `responseShape` is read by it, and any other is not
   * read. Reading one still needs its route declared with `computedFrom`: see
   * `RegisterDataSource`.
   *
   * @experimental
   */
  read?: BlockRead;
  /**
   * What the mockup's Components tab draws the block with: options over its defaults,
   * its children, and the fixtures its options name as "fixture:<key>", as in a mockup spec.
   * `null` for a block type that has no card preview. Every DMS block declares a sample: `{}` draws
   * the block with its defaults, and a block that draws nothing alone, such as `Spacer`, names a `parent`.
   */
  sample?: BlockSample | null;
}

/** One child a new block starts with (see `BlockTypeDefinition.initialChildren`). */
export interface BlockInitialChild {
  /** The child id under its parent, the one roles name it by. */
  id: string;
  /** The child's block type, a key of the catalog (`LiveToggle`). */
  type: string;
  /** The child's options, JSON-serializable. */
  // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- Published seeded children can target any registered block, whose schema owns these option values.
  options: Record<string, unknown>;
}

/** A block type as reported by `ListBlockTypes`, with its schemas described. */
export interface BlockTypeDescriptor extends Omit<
  BlockTypeDefinition,
  "schema" | "childMeta"
> {
  /** The options by key. `{}` for a type that declares no object schema. */
  config: Record<string, BlockOptionSchema>;
  /** The metadata of a child by key. Absent when the type declares none. */
  childMeta?: Record<string, BlockOptionSchema>;
  /** Option values the factory applies when the caller omits them. */
  // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- Published descriptors retain arbitrary default values from each block's registered schema.
  defaults: Record<string, unknown>;
}
