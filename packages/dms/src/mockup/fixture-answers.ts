import {
  type BlockOptionSchema,
  type BlockTypeDescriptor,
  ValidateBlockOptions,
} from "@antelopejs/interface-dms/base/block-types";
import type { ChartSeries } from "@antelopejs/interface-dms/base/chart";
import type {
  ChartCardData,
  KpiCardData,
  SeriesPoint,
} from "@antelopejs/interface-dms/base/query-response";
import { z } from "zod";
import { blockTypeOf } from "./block-catalog";
import {
  FORM_TYPES,
  type FixtureScope,
  fixtureKeyOf,
  fixtureSource,
  rowsReadOneByOne,
} from "./fixtures";
import type { Json, JsonObject, MockupNode, MockupWarning } from "./model";
import { jsonObjectSchema, jsonPointer, specValueAt } from "./model";
import { PERIOD_SELECTOR_TYPE } from "./validate";
import { userText } from "./warning-text";

/** One key of the answer a block reads from its `fetchUrl`. */
interface AnswerKey {
  key: string;
  required: boolean;
  /** The value as written, for the message: `[{ x, y }]`. */
  expects: string;
  /** What is wrong with `value`, or undefined when the block reads it. */
  problem(value: Json): string | undefined;
  /** A plausible value the block reads; the key is left out of a sample without one. */
  sample?: Json;
}

/** What a block reads from its `fetchUrl`. */
interface BlockAnswer {
  /** The answer as written, for the message: `{ value, delta? }`. */
  expects: string;
  /** What is wrong with `answer`, one line each; none when the block reads it. */
  problems(answer: Json): string[];
  /** The keys a built page shows only beside a `PeriodSelector`, which picks what they compare with. */
  periodKeys?: readonly string[];
  /** A plausible answer the block reads, with no key of {@link periodKeys}. */
  sample: Json;
}

const PREVIEW_LENGTH = 80;

/** `value` as JSON, cut to {@link PREVIEW_LENGTH} characters. */
function preview(value: Json): string {
  const text = JSON.stringify(value);
  return text.length > PREVIEW_LENGTH
    ? `${text.slice(0, PREVIEW_LENGTH)}…`
    : text;
}

function zodKey(
  key: string,
  schema: z.ZodTypeAny,
  expects: string,
  required = false,
  sample?: Json,
): AnswerKey {
  return {
    key,
    required,
    expects,
    ...(sample !== undefined && { sample }),
    problem: (value) =>
      schema.safeParse(value).success
        ? undefined
        : `${key} must be ${expects}, got ${preview(value)}`,
  };
}

/** How the registry describes an option, written as a spec writes it. */
function written(schema: BlockOptionSchema): string {
  if (schema.type === "array" && schema.items) {
    return `[${written(schema.items)}]`;
  }
  if (!schema.properties) return schema.type;
  const keys = Object.entries(schema.properties).map(([key, property]) =>
    property.optional ? `${key}?` : key,
  );
  return `{ ${keys.join(", ")} }`;
}

const MAX_OPTION_ISSUES = 3;

/**
 * The answer's `key`, read as the block's own `option` is: checked by the
 * block's registered schema, so the two cannot drift apart.
 */
function optionKey(
  descriptor: BlockTypeDescriptor,
  key: string,
  option: string,
  required = true,
): AnswerKey {
  const schema = Object.hasOwn(descriptor.config, option)
    ? descriptor.config[option]
    : undefined;
  const expects = schema ? written(schema) : "a value";
  const at = `/${option}`;
  const sample = schema && required ? sampleOf(schema, key, 0) : undefined;
  return {
    key,
    required,
    expects,
    ...(sample !== undefined && { sample }),
    problem(value) {
      const options = { [option]: value };
      const result = ValidateBlockOptions(descriptor.type, options);
      const issues = result.valid
        ? []
        : result.issues.filter(
            ({ pointer }) => pointer === at || pointer.startsWith(`${at}/`),
          );
      if (!issues.length) return undefined;
      const details = issues
        .slice(0, MAX_OPTION_ISSUES)
        .map(({ pointer, message }) => {
          const path = `${key}${pointer.slice(at.length)}`;
          return specValueAt(options, pointer) === undefined
            ? `${path} is missing`
            : `${path}: ${message}`;
        });
      return `${key} must be ${expects} (${details.join("; ")})`;
    },
  };
}

/** An object answer of `keys`; a key the block does not read is a problem too. */
function objectAnswer(keys: readonly AnswerKey[]): BlockAnswer {
  const expects = `{ ${keys.map(({ key, required }) => (required ? key : `${key}?`)).join(", ")} }`;
  const known = new Set(keys.map(({ key }) => key));
  const keyProblems = (object: JsonObject): string[] =>
    keys.flatMap((answerKey) => {
      const { key } = answerKey;
      if (Object.hasOwn(object, key))
        return answerKey.problem(object[key]) ?? [];
      return answerKey.required
        ? [`${key} is missing: it must be ${answerKey.expects}`]
        : [];
    });
  return {
    expects,
    problems(answer) {
      const object = jsonObjectSchema.safeParse(answer);
      if (!object.success) {
        return [`must be an object ${expects}, got ${preview(answer)}`];
      }
      const unread = Object.keys(object.data)
        .filter((key) => !known.has(key))
        .map((key) => `the block reads no "${key}": it reads ${expects}`);
      return [...keyProblems(object.data), ...unread];
    },
    sample: Object.fromEntries(
      keys.flatMap(({ key, sample }) =>
        sample === undefined ? [] : [[key, sample]],
      ),
    ),
  };
}

/** A form's record: any object. */
const recordAnswer: BlockAnswer = {
  expects: "a record object",
  sample: {},
  problems: (answer) =>
    jsonObjectSchema.safeParse(answer).success
      ? []
      : [`must be a record object, got ${preview(answer)}`],
};

const xSchema = z.union([z.string(), z.number()]);

const groupPointSchema = z.object({
  x: xSchema,
  y: z.number().nullable(),
}) satisfies z.ZodType<SeriesPoint>;

const seriesSchema = z.object({
  name: z.string(),
  data: z.array(
    z.union([
      z.number(),
      z.object({
        x: xSchema,
        y: z.number().nullable(),
        label: z.string().optional(),
      }),
      z.object({ x: xSchema, y: z.tuple([z.number(), z.number()]) }),
      z.object({
        x: xSchema,
        y: z.tuple([z.number(), z.number(), z.number(), z.number()]),
      }),
    ]),
  ),
}) satisfies z.ZodType<Pick<ChartSeries, "name" | "data">>;

const SERIES = "[{ name, data: [{ x, y }] }]";

const SAMPLE_DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const SAMPLE_CURVE = [42, 51, 47, 63, 58, 71, 76];
const SAMPLE_SERIES: Json = [
  {
    name: "Total",
    data: SAMPLE_DAYS.map((x, index) => ({ x, y: SAMPLE_CURVE[index] ?? 0 })),
  },
];

const seriesKey = zodKey(
  "series",
  z.union([z.array(seriesSchema), z.array(groupPointSchema)]),
  `${SERIES} or [{ x, y }]`,
  true,
  SAMPLE_SERIES,
);

const numberKey = (key: string, required = false, sample?: number) =>
  zodKey(key, z.number(), "a number", required, sample);

/** A card's change and the figure it compares with, which its period's comparison computes. */
const PERIOD_KEYS = ["delta", "previousValue"] as const;

const kpiAnswer: BlockAnswer = {
  ...objectAnswer([
    numberKey("value", true, 1284),
    numberKey("delta"),
    numberKey("previousValue"),
    zodKey(
      "sparkline",
      z.array(z.number()) satisfies z.ZodType<KpiCardData["sparkline"]>,
      "[number]",
      false,
      SAMPLE_CURVE,
    ),
    zodKey("caption", z.string(), "a string"),
  ]),
  periodKeys: PERIOD_KEYS,
};

const chartCardAnswer: BlockAnswer = {
  ...objectAnswer([
    numberKey("value", false, 1284),
    numberKey("delta"),
    numberKey("previousValue"),
    seriesKey,
    zodKey(
      "comparisonSeries",
      z.array(seriesSchema) satisfies z.ZodType<
        ChartCardData["comparisonSeries"]
      >,
      SERIES,
    ),
  ]),
  periodKeys: PERIOD_KEYS,
};

const chartAnswer = objectAnswer([seriesKey]);

/**
 * What a block reads, by the answer its `fetchUrl` option declares in the
 * registry (`responseShape`): every chart reads `series`, a KPI card `value`,
 * a chart card `card`.
 */
const ANSWERS_BY_SOURCE = new Map<string, BlockAnswer>([
  ["value", kpiAnswer],
  ["card", chartCardAnswer],
  ["series", chartAnswer],
]);

/** A list block's answer, `{ items, count? }`: each item as its `items` option takes it. */
const listAnswer = (descriptor: BlockTypeDescriptor): BlockAnswer =>
  objectAnswer([optionKey(descriptor, "items", "items"), numberKey("count")]);

const METER_KEYS = ["value", "max", "segments", "hint", "valueLabel"] as const;

/** A meter's sample: its value out of its maximum. */
const METER_SAMPLE: JsonObject = { value: 64, max: 100 };

/** What the blocks whose `fetchUrl` declares no answer read, by block type. */
const ANSWERS_BY_TYPE = new Map<
  string,
  (descriptor: BlockTypeDescriptor) => BlockAnswer
>([
  [
    "TopListCard",
    (descriptor) =>
      objectAnswer([optionKey(descriptor, "items", "staticItems")]),
  ],
  ["StatGroup", listAnswer],
  ["KeyValueList", listAnswer],
  ["NavCardGrid", listAnswer],
  ["ActivityFeed", listAnswer],
  [
    "Meter",
    (descriptor) => ({
      ...objectAnswer(
        METER_KEYS.map((key) => optionKey(descriptor, key, key, false)),
      ),
      sample: METER_SAMPLE,
    }),
  ],
  ["Form", () => recordAnswer],
  ["ResourceForm", () => recordAnswer],
]);

/**
 * What a form reads of `value`: a rows list, which is what an entity fixture
 * answers once compiled, gives its first row, or an empty record while it
 * holds none (a new form needs no row). Whether the list is an entity's is
 * the entity warnings' to say. Any other value and any other block read it as
 * it is.
 */
function recordOfEntityFixture(
  descriptor: BlockTypeDescriptor,
  value: Json,
): Json {
  if (!FORM_TYPES.has(descriptor.type) || !Array.isArray(value)) return value;
  return value.at(0) ?? {};
}

/**
 * What block `descriptor` reads from its `fetchUrl`, or undefined for a block
 * whose answer is not checked here.
 */
function answerOf(descriptor: BlockTypeDescriptor): BlockAnswer | undefined {
  const byType = ANSWERS_BY_TYPE.get(descriptor.type);
  if (byType) return byType(descriptor);
  const source = Object.hasOwn(descriptor.config, "fetchUrl")
    ? descriptor.config.fetchUrl.ui?.responseShape
    : undefined;
  return source === undefined ? undefined : ANSWERS_BY_SOURCE.get(source);
}

const SAMPLE_ITEMS = 3;
const MAX_SAMPLE_DEPTH = 4;
const DATE_KEY = /date|time|At$/;
const LABEL_KEY = /label|title|name/i;
const SAMPLE_DAY_MS = 86_400_000;
/** The day sample dates count back from, fixed so a conversion writes the same sample each time. */
const SAMPLE_EPOCH = Date.UTC(2026, 0, 31);

/** A plausible string for the property `key` of the item at `index`. */
function sampleString(key: string, index: number): string {
  if (DATE_KEY.test(key)) {
    return new Date(SAMPLE_EPOCH - index * SAMPLE_DAY_MS).toISOString();
  }
  if (key === "icon") return "i-ph-circle";
  if (key === "to" || key.endsWith("Url")) return "/";
  return LABEL_KEY.test(key) ? `Item ${index + 1}` : `Sample ${index + 1}`;
}

/**
 * A plausible value of option schema `schema`, as the property `key` of the
 * item at `index` holds it: a list of three items, an object of its required
 * properties, a union's first branch.
 */
function sampleOf(
  schema: BlockOptionSchema,
  key: string,
  index: number,
  depth = 0,
): Json {
  if (depth > MAX_SAMPLE_DEPTH) return null;
  const choice = schema.enum?.[0];
  if (choice !== undefined) return choice;
  switch (schema.type) {
    case "string":
      return sampleString(key, index);
    case "number":
      return 120 - index * 35;
    case "boolean":
      return false;
    case "array": {
      const { items } = schema;
      if (!items) return [];
      return Array.from({ length: SAMPLE_ITEMS }, (_, at) =>
        sampleOf(items, key, at, depth + 1),
      );
    }
    case "object":
      return Object.fromEntries(
        Object.entries(schema.properties ?? {}).flatMap(([name, property]) =>
          property.optional
            ? []
            : [[name, sampleOf(property, name, index, depth + 1)]],
        ),
      );
    case "union": {
      const branch = schema.oneOf?.[0];
      return branch ? sampleOf(branch, key, index, depth + 1) : null;
    }
    case "record":
      return {};
    default:
      return null;
  }
}

/**
 * A plausible answer of what block `descriptor` reads from its `fetchUrl`,
 * shaped as {@link checkFixtureAnswer} checks it, or null for a block whose
 * answer is not checked here or whose schema gives no sample it reads.
 */
export function sampleAnswer(descriptor: BlockTypeDescriptor): Json {
  const reader = answerOf(descriptor);
  if (!reader) return null;
  return reader.problems(reader.sample).length === 0 ? reader.sample : null;
}

/** The warnings of a spec's fixtures, filled as its pages compile. */
export interface FixtureAnswers {
  warnings: MockupWarning[];
  /** The pointer of each page of the spec, keyed by id. */
  pagePointers: ReadonlyMap<string, string>;
  /** The ids of the spec pages drawn on a page that holds a `PeriodSelector`. */
  periodPages: ReadonlySet<string>;
}

/** A node of a spec, or a block a running page serves. */
interface DrawnNode {
  type?: string;
  componentName?: string;
  children?: readonly DrawnNode[];
}

/** What the viewer draws as one page: the spec's page, or the pages that extend one target with the target's real `blocks`. */
interface DrawnPage {
  pages: readonly {
    id: string;
    tree: readonly DrawnNode[];
    /** Where the page is in the spec: `/pages/<index>`. */
    pointer: string;
  }[];
  blocks: readonly DrawnNode[];
}

function holdsPeriod(nodes: readonly DrawnNode[]): boolean {
  return nodes.some(
    (node) =>
      blockTypeOf(node) === PERIOD_SELECTOR_TYPE ||
      holdsPeriod(node.children ?? []),
  );
}

/** No warnings yet, for a spec the viewer draws as `drawn`. */
export function fixtureAnswers(drawn: readonly DrawnPage[]): FixtureAnswers {
  return {
    warnings: [],
    pagePointers: new Map(
      drawn.flatMap(({ pages }) =>
        pages.map(({ id, pointer }) => [id, pointer] as const),
      ),
    ),
    periodPages: new Set(
      drawn.flatMap(({ pages, blocks }) =>
        holdsPeriod(blocks) || pages.some(({ tree }) => holdsPeriod(tree))
          ? pages.map(({ id }) => id)
          : [],
      ),
    ),
  };
}

/**
 * The keys of `answer` block `reader` shows only beside a `PeriodSelector`,
 * when the page reading it has none: the built page computes no change
 * without a period to compare with, so it shows none.
 */
function periodProblems(
  reader: BlockAnswer,
  answer: Json,
  hasPeriod: boolean,
): FixtureProblem[] {
  const object = jsonObjectSchema.safeParse(answer);
  if (hasPeriod || !reader.periodKeys || !object.success) return [];
  const present = reader.periodKeys.filter((key) =>
    Object.hasOwn(object.data, key),
  );
  if (present.length === 0) return [];
  const needs = present.length === 1 ? "needs" : "need";
  const keys = present.join(" and ");
  return [
    {
      problem: `${keys} ${needs} a PeriodSelector on the page; the built page shows no change figure without one`,
      fix: `add a PeriodSelector block to the page, or remove ${keys} from the fixture`,
      ...userText(
        `${keys.charAt(0).toUpperCase()}${keys.slice(1)} ${needs} a PeriodSelector`,
        "Add a PeriodSelector",
      ),
    },
  ];
}

/** One way a block cannot read a fixture, and the change that clears it. */
interface FixtureProblem {
  problem: string;
  fix: string;
  /** The row's head and its fix line in the Problems menu. */
  title: string;
  hint: string;
}

/**
 * Warns, at the fixture, of each way block `descriptor` at `pointer` cannot
 * read the fixture `node`'s `fetchUrl` names, saying what it reads and what
 * it got, and of a change it reads on a page with no `PeriodSelector` to
 * compute it. A key no page holds is already an issue, and a page compiled
 * on its live routes reads no fixture.
 */
export function checkFixtureAnswer(
  descriptor: BlockTypeDescriptor,
  node: MockupNode,
  pointer: string,
  scope: FixtureScope & { answers: FixtureAnswers },
): void {
  const key = fixtureKeyOf(node.options?.fetchUrl);
  const reader = key === undefined ? undefined : answerOf(descriptor);
  if (key === undefined || !reader) return;
  const source = fixtureSource(scope, key);
  if (!source) return;
  const rows = rowsReadOneByOne(scope, source);
  const answer = rows
    ? rows.at(0)
    : recordOfEntityFixture(descriptor, source.value);
  if (answer === undefined) return;
  const page = scope.answers.pagePointers.get(source.pageId);
  const path =
    page === undefined
      ? `${pointer}/options/fetchUrl`
      : `${page}${jsonPointer(["fixtures", key])}`;
  const problems = [
    ...reader.problems(answer).map((problem) => ({
      problem,
      fix: `rewrite the fixture as ${reader.expects}`,
      ...userText(
        `Fixture ${key} has the wrong shape for ${descriptor.type}`,
        "Rewrite the fixture",
      ),
    })),
    ...periodProblems(
      reader,
      answer,
      scope.answers.periodPages.has(scope.pageId),
    ),
  ];
  scope.answers.warnings.push(
    ...problems.map(({ problem, fix, title, hint }) => ({
      path,
      message: `fixture "${key}" read by ${descriptor.type} at ${pointer}: ${problem}`,
      fix,
      title,
      hint,
      block: pointer,
    })),
  );
}
