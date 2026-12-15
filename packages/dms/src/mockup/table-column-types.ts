import { ControllerMeta } from "@antelopejs/interface-api";
import { GetMetadata } from "@antelopejs/interface-core";
import { DataAPIMeta } from "@antelopejs/interface-data-api/metadata";
import {
  CreateDataType,
  type DataType,
} from "@antelopejs/interface-dms/base/data-types";
import { registeredDataTypeIds } from "@antelopejs/interface-dms/component-options/internal/data-type-registry";
import { z } from "zod";
import type { FixtureScope } from "./fixtures";
import { checkFixture, dataUrl, fixtureKeyOf } from "./fixtures";

/** Why a data type cannot be created, in the words of a Problems row. */
export interface ColumnTypeRefusal {
  ok: false;
  message: string;
  title: string;
  hint: string;
}

/** A data type created, or why it cannot be. */
export type ColumnType = { ok: true; type: DataType } | ColumnTypeRefusal;

/** The options a data type takes, as a column writes them in `typeOptions`. */
export const typeOptionsSchema = z.record(z.string(), z.unknown());

export type TypeOptions = z.infer<typeof typeOptionsSchema>;

type ReadOptions = { ok: true; options: TypeOptions } | ColumnTypeRefusal;

const RELATION_TYPES: ReadonlySet<string> = new Set([
  "relation",
  "cascader_relation",
]);

const ARRAY_TYPE = "array";

const CODE_TYPE = "code";

const DEFAULT_CODE_LANGUAGE = "text";

const SELECT_ENDPOINT = "rows";

const rowsOptionSchema = z.string();

/** An item field of an `array` column: a data type id, or its id with a label. */
const itemFieldSchema = z.union([
  z.string().transform((type) => ({ type })),
  z
    .object({
      type: z.string(),
      label: z.string().optional(),
      required: z.boolean().optional(),
      defaultValue: z.unknown().optional(),
    })
    .strict(),
]);

/** An item field of an `array` column, its data type created. */
type ArrayItem = Omit<z.infer<typeof itemFieldSchema>, "type"> & {
  type: DataType;
};

const arrayItemsSchema = z.record(z.string(), itemFieldSchema);

function refusal(
  message: string,
  title: string,
  hint: string,
): ColumnTypeRefusal {
  return { ok: false, message, title, hint };
}

/**
 * The controller a relation column picks its rows from: a stand-in whose
 * select route is the rows route of the fixture the column names, since a
 * mockup has no data controller.
 */
function relatedController(rowsUrl: string) {
  class RelatedRows {}
  Object.defineProperty(GetMetadata(RelatedRows, ControllerMeta), "location", {
    value: rowsUrl,
  });
  GetMetadata(RelatedRows, DataAPIMeta).endpoints.select = {
    endpoint: SELECT_ENDPOINT,
    callback: { method: "GET", args: [], func: () => [] },
  };
  return RelatedRows;
}

function relationOptions(
  id: string,
  written: TypeOptions,
  scope: FixtureScope,
  pointer: string,
): ReadOptions {
  const { rows, ...rest } = written;
  const key = fixtureKeyOf(rowsOptionSchema.safeParse(rows).data);
  if (key === undefined) {
    return refusal(
      `a "${id}" column picks its rows from a fixture: set typeOptions.rows to "fixture:<key>"`,
      `The "${id}" column reads no fixture`,
      'Set typeOptions.rows to "fixture:<key>"',
    );
  }
  if (!checkFixture(scope, key, `${pointer}/typeOptions/rows`)) {
    return refusal(
      `the fixture "${key}" the "${id}" column picks from is not on the page`,
      `Fixture "${key}" is missing`,
      "Add the fixture, or name another",
    );
  }
  return {
    ok: true,
    options: {
      ...rest,
      dataApiController: relatedController(dataUrl(scope, key, "fixture")),
    },
  };
}

function arrayOptions(written: TypeOptions): ReadOptions {
  const items = arrayItemsSchema.safeParse(written.of);
  if (!items.success) {
    return refusal(
      'an "array" column lists the fields of each item: set typeOptions.of to { "<field>": "<data type id>" } or { "<field>": { "type": "<id>", "label"? } }',
      'The "array" column has no item fields',
      "Set typeOptions.of",
    );
  }
  const of = new Map<string, ArrayItem>();
  for (const [field, item] of Object.entries(items.data)) {
    const created = createColumnType(item.type, undefined);
    if (!created.ok) return created;
    of.set(field, { ...item, type: created.type });
  }
  return { ok: true, options: { ...written, of: Object.fromEntries(of) } };
}

function readOptions(
  id: string,
  written: TypeOptions,
  where: ColumnTypeScope | undefined,
): ReadOptions {
  if (RELATION_TYPES.has(id)) {
    return where
      ? relationOptions(id, written, where.scope, where.pointer)
      : refusal(
          `a "${id}" type needs the fixture of a table column`,
          `The "${id}" type needs a fixture`,
          "Use a column of the table",
        );
  }
  if (id === ARRAY_TYPE) return arrayOptions(written);
  if (id === CODE_TYPE) {
    return {
      ok: true,
      options: { language: DEFAULT_CODE_LANGUAGE, ...written },
    };
  }
  return { ok: true, options: written };
}

/** Where a column stands: the page fixtures its relation reads, and its pointer in the spec. */
export interface ColumnTypeScope {
  scope: FixtureScope;
  pointer: string;
}

/**
 * The data type `id` with the options a column writes for it, or why it
 * cannot be created: an id no data type has, or the message of the type's own
 * check (a company number needs its country).
 */
export function createColumnType(
  id: string,
  written: TypeOptions | undefined,
  where?: ColumnTypeScope,
): ColumnType {
  if (!registeredDataTypeIds().includes(id)) {
    return refusal(
      `no data type is registered as "${id}"; the data types are ${registeredDataTypeIds().join(", ")}`,
      `Unknown data type "${id}"`,
      "Use a registered data type",
    );
  }
  const read = readOptions(id, written ?? {}, where);
  if (!read.ok) return read;
  try {
    return { ok: true, type: CreateDataType(id, read.options) };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return refusal(
      `the "${id}" column cannot be built: ${reason}`,
      `The "${id}" column cannot be built`,
      "Set typeOptions as the data type takes them",
    );
  }
}
