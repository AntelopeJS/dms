import {
  HTTPResult,
  IsHTTPResult,
  type RequestContext,
} from "@antelopejs/interface-api";
import { assert as throwHttpAssert } from "@antelopejs/interface-api-util";
import { GetMetadata } from "@antelopejs/interface-core";
import type { DataControllerCallback } from "@antelopejs/interface-data-api";
import { Validation } from "@antelopejs/interface-data-api/components";
import { DataAPIMeta } from "@antelopejs/interface-data-api/metadata";
import { z } from "zod";
import type { FieldCondition } from "../../../component-options/form-field";
import {
  fieldTestsOf,
  meetsFieldCondition,
} from "../../internal/field-condition";
import { fetchRowForGuard } from "../data-functions";
import type { ColumnOptions } from "../meta";
import { getTableViewMetaFor, storedRowIdKey } from "./meta";

type WriteMode = "new" | "edit";

/** The receiver of a route that writes a table view's rows. */
type ConditionedController = Parameters<typeof fetchRowForGuard>[0] & {
  constructor: ConstructorParameters<typeof DataAPIMeta>[0];
};

/** A row as the guard read answers it: its fields by name. */
type GuardRow = NonNullable<Awaited<ReturnType<typeof fetchRowForGuard>>>;

/** What a `new` or `edit` route receives second: the row an edit names, and whether mandatory fields are already checked. */
interface ColumnWriteParameters {
  id?: string;
  noMandatory?: string;
}

/** The value `row` holds under `key`; a key it does not hold itself reads as absent, whatever `Object.prototype` answers. */
const ownValue = (row: Readonly<GuardRow>, key: string): GuardRow[string] =>
  Object.hasOwn(row, key) ? row[key] : undefined;

/** The columns whose form field `row` hides or disables. */
function inactiveColumns(
  columns: Readonly<Record<string, ColumnOptions>>,
  row: Readonly<GuardRow>,
) {
  const entries = Object.entries(columns);
  return {
    hidden: entries
      .filter(
        ([, c]) => c.visibleWhen && !meetsFieldCondition(c.visibleWhen, row),
      )
      .map(([key]) => key),
    disabled: entries
      .filter(
        ([, c]) => c.disabledWhen && meetsFieldCondition(c.disabledWhen, row),
      )
      .map(([key]) => key),
  };
}

const isEmptyValue = (
  value: GuardRow[string],
): value is null | undefined | "" | [] =>
  value === undefined ||
  value === null ||
  value === "" ||
  (Array.isArray(value) && value.length === 0);

const hasColumnConditions = (
  columns: Readonly<Record<string, ColumnOptions>>,
): boolean =>
  Object.values(columns).some((c) => c.visibleWhen || c.disabledWhen);

/**
 * What an edit reads the columns' conditions on. The stored row holds its
 * columns under their stored names, and no computed or joined value nor any a
 * getter answers: a condition that names one is `undecided` and left to the
 * form, which reads the row the `get` route answers.
 */
function conditionsOnStoredRow(
  dataMeta: DataAPIMeta,
  columns: Readonly<Record<string, ColumnOptions>>,
  stored: GuardRow,
) {
  const { fields } = dataMeta;
  const isDecided = (condition: FieldCondition | undefined) =>
    !condition ||
    fieldTestsOf(condition).every(({ test }) => {
      const field = Object.hasOwn(fields, test.field)
        ? fields[test.field]
        : undefined;
      return !(field?.computed || field?.joined || field?.desc?.get);
    });
  const current = { ...stored };
  const decided: Record<string, ColumnOptions> = {};
  const undecided: string[] = [];
  for (const [key, column] of Object.entries(columns)) {
    const name = fields[key]?.dbName;
    if (name && name !== key) current[key] = ownValue(stored, name);
    const { visibleWhen, disabledWhen } = column;
    decided[key] = {
      ...column,
      visibleWhen: isDecided(visibleWhen) ? visibleWhen : undefined,
      disabledWhen: isDecided(disabledWhen) ? disabledWhen : undefined,
    };
    if (!isDecided(visibleWhen)) undecided.push(key);
  }
  return { columns: decided, current, undecided };
}

/** A body with the columns' conditions applied, and the columns they silenced. */
interface ConditionedBody {
  written: Validation.RequestBody;
  row: GuardRow;
  hidden: string[];
  disabled: string[];
  /** The columns with a `visibleWhen` the route cannot read. */
  undecided?: string[];
}

/**
 * `body` once the columns' conditions are read on the row as it will be stored
 * (`current` under `body` for an edit): the hidden and disabled fields leave
 * it, and a hidden field clears the value `current` stores for it.
 */
function applyColumnConditions(
  columns: Readonly<Record<string, ColumnOptions>>,
  body: Validation.RequestBody,
  current: GuardRow | undefined,
): ConditionedBody {
  const row: GuardRow = current ? { ...current, ...body } : body;
  const { hidden, disabled } = inactiveColumns(columns, row);
  const written = { ...body };
  for (const key of [...hidden, ...disabled]) delete written[key];
  for (const key of hidden) {
    if (current && !isEmptyValue(ownValue(current, key))) written[key] = null;
  }
  return { written, row, hidden, disabled };
}

/**
 * Refuses with 400 the mandatory fields a conditioned body leaves out: a field
 * with `visibleWhen` is mandatory only while it shows, and a disabled field not
 * at all.
 */
function assertConditionedMandatory(
  dataMeta: DataAPIMeta,
  columns: Readonly<Record<string, ColumnOptions>>,
  { written, row, hidden, disabled, undecided = [] }: ConditionedBody,
  mode: WriteMode,
): void {
  const conditional = Object.keys(columns).filter(
    (key) => columns[key].visibleWhen,
  );
  const exempt = new Set([...conditional, ...disabled]);
  const checked = new DataAPIMeta(dataMeta.target);
  Object.assign(
    checked.fields,
    Object.fromEntries(
      Object.entries(dataMeta.fields).filter(([key]) => !exempt.has(key)),
    ),
  );
  Validation.MandatoryFields(checked, written, mode);
  const missing = conditional.filter(
    (key) =>
      dataMeta.fields[key]?.mandatory?.has(mode) &&
      !hidden.includes(key) &&
      !disabled.includes(key) &&
      !undecided.includes(key) &&
      isEmptyValue(ownValue(row, key)),
  );
  if (missing.length > 0) {
    throw new HTTPResult(400, {
      code: Validation.MISSING_MANDATORY_FIELDS,
      fields: missing,
    } satisfies Validation.FieldsErrorBody);
  }
}

/**
 * Applies the columns' conditions to the body of a `new` or `edit` before
 * `baseRoute` writes it, read on the row as it will be stored (an edit's
 * stored row under its body). The fields hidden or disabled leave the body,
 * and an edit clears the value a hidden field stored: a business turned
 * household keeps no VAT number. A disabled field keeps the one it holds.
 * `@Mandatory` binds a field with `visibleWhen` while it shows: there, an
 * edit must leave it filled, not only not clear it.
 *
 * @internal
 */
export const withColumnConditions = <
  O,
  R,
  P extends ColumnWriteParameters,
  Rest extends unknown[],
>(
  baseRoute: DataControllerCallback<
    O,
    R,
    [RequestContext, P, Validation.WrittenBody, ...Rest]
  >,
  mode: WriteMode,
): DataControllerCallback<
  O,
  R,
  [RequestContext, P, Validation.WrittenBody, ...Rest]
> => ({
  func: async function (
    this: Parameters<typeof fetchRowForGuard>[0] & {
      constructor: ConstructorParameters<typeof DataAPIMeta>[0];
    },
    ctx: RequestContext,
    params: P,
    rawBody: Validation.WrittenBody,
    ...rest: Rest
  ) {
    const { columns } = getTableViewMetaFor(this);
    if (!hasColumnConditions(columns)) {
      return baseRoute.func.call(this, ctx, params, rawBody, ...rest);
    }

    const body = Validation.ParseBody(rawBody);
    const dataMeta = GetMetadata(this.constructor, DataAPIMeta);
    let conditioned: ConditionedBody;
    if (mode === "edit") {
      const stored = await fetchRowForGuard(
        this,
        String(params.id),
        storedRowIdKey(this),
      );
      throwHttpAssert(stored, 404, "$dms.refusals.table.row_not_found");
      const read = conditionsOnStoredRow(dataMeta, columns, stored);
      conditioned = {
        ...applyColumnConditions(read.columns, body, read.current),
        undecided: read.undecided,
      };
    } else {
      conditioned = applyColumnConditions(columns, body, undefined);
    }
    const { written } = conditioned;
    if (params.noMandatory) {
      return baseRoute.func.call(this, ctx, params, written, ...rest);
    }
    assertConditionedMandatory(dataMeta, columns, conditioned, mode);
    return baseRoute.func.call(
      this,
      ctx,
      { ...params, noMandatory: "true" },
      written,
      ...rest,
    );
  },
  args: baseRoute.args,
  method: baseRoute.method,
});

/** The fields a row would be refused for, by what refuses them. */
export interface RowFieldRefusals {
  missing: string[];
  invalid: string[];
}

const FieldsRefusal = z.object({ fields: z.array(z.string()) });

/** The fields a refusal body names, when it is the data API's {@link Validation.FieldsErrorBody}. */
function fieldsNamedBy(body: string): string[] | undefined {
  try {
    const refusal = FieldsRefusal.safeParse(JSON.parse(body));
    return refusal.success ? refusal.data.fields : undefined;
  } catch {
    return undefined;
  }
}

/** The fields a 400 of the data API names, or none when `check` passes. */
async function refusedFields(check: () => Promise<void>): Promise<string[]> {
  try {
    await check();
    return [];
  } catch (error) {
    const named =
      IsHTTPResult(error) && error.getStatus() === 400
        ? fieldsNamedBy(error.getBody())
        : undefined;
    if (named) return named;
    throw error;
  }
}

/**
 * The fields of `rawBody` that the `new` route would refuse before it writes
 * the row: its mandatory fields left out (the columns' conditions applied) and
 * the values its field validators refuse. Nothing is written and no guard runs.
 *
 * @internal
 */
export async function refusedFieldsOfNewRow(
  controller: ConditionedController,
  rawBody: Validation.WrittenBody,
): Promise<RowFieldRefusals> {
  const { columns } = getTableViewMetaFor(controller);
  const dataMeta = GetMetadata(controller.constructor, DataAPIMeta);
  const body = Validation.ParseBody(rawBody);
  const conditioned = hasColumnConditions(columns)
    ? applyColumnConditions(columns, body, undefined)
    : undefined;
  const written = conditioned?.written ?? body;
  const missing = await refusedFields(async () => {
    if (conditioned) {
      assertConditionedMandatory(dataMeta, columns, conditioned, "new");
    } else {
      Validation.MandatoryFields(dataMeta, written, "new");
    }
  });
  const invalid = await refusedFields(async () => {
    await Validation.ValidateTypes(dataMeta, written);
  });
  return { missing, invalid };
}
