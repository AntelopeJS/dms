import type { RowActionRule } from "@antelopejs/interface-dms/base/types/row-action";
import { z } from "zod";
import { ownValue } from "../../utils/own-value";
import { dataRouteOf, type ExcludedFields } from "../data/exclusions";
import { type JsonObject, JsonObjectSchema } from "../json";
import { ActionRefusal } from "./refusal";

const PATH_SEPARATOR = ".";

const ColumnSchema = z.object({
  id: z.string(),
  accessorKey: z.string().optional().catch(undefined),
  ai: z.boolean().optional().catch(undefined),
  listable: z.boolean().optional().catch(undefined),
  encrypted: z.boolean().optional().catch(undefined),
});

const RequiredSchema = z.array(z.string());

/**
 * Whether reading or writing `path` reaches a field hidden from AI: the field
 * itself, a part of it, or an object that holds it.
 */
export function reachesHidden(
  path: string,
  hidden: ReadonlySet<string>,
): boolean {
  for (const field of hidden) {
    if (
      path === field ||
      path.startsWith(`${field}${PATH_SEPARATOR}`) ||
      field.startsWith(`${path}${PATH_SEPARATOR}`)
    ) {
      return true;
    }
  }
  return false;
}

/**
 * The fields of a table that no AI agent reads or writes: the columns its
 * code marks `ai: false`, listed or not, and the fields its workspace hides
 * on the route it reads.
 */
export function hiddenFieldsOf(
  location: string,
  columns: readonly unknown[],
  excluded: ExcludedFields,
): ReadonlySet<string> {
  const hidden = new Set(excluded.get(dataRouteOf({ location })) ?? []);
  for (const entry of columns) {
    const column = ColumnSchema.safeParse(entry).data;
    if (column?.ai === false) hidden.add(column.accessorKey ?? column.id);
  }
  return hidden;
}

function fieldsWhere(
  columns: readonly unknown[],
  matches: (column: z.infer<typeof ColumnSchema>) => boolean,
): ReadonlySet<string> {
  return new Set(
    columns.flatMap((entry) => {
      const column = ColumnSchema.safeParse(entry).data;
      return column !== undefined && matches(column)
        ? [column.accessorKey ?? column.id]
        : [];
    }),
  );
}

/** The fields of a table that its list does not answer. */
export function unlistedFieldsOf(
  columns: readonly unknown[],
): ReadonlySet<string> {
  return fieldsWhere(columns, (column) => column.listable === false);
}

/** The `@Encrypted` fields of a table. */
export function encryptedFieldsOf(
  columns: readonly unknown[],
): ReadonlySet<string> {
  return fieldsWhere(columns, (column) => column.encrypted === true);
}

/** Whether a row action rule reads a field hidden from AI, so that its verdict on a row tells something of that field. */
export function ruleReachesHidden(
  rule: RowActionRule,
  hidden: ReadonlySet<string>,
): boolean {
  if ("and" in rule)
    return rule.and.some((child) => ruleReachesHidden(child, hidden));
  if ("or" in rule)
    return rule.or.some((child) => ruleReachesHidden(child, hidden));
  if ("not" in rule) return ruleReachesHidden(rule.not, hidden);
  return "field" in rule && reachesHidden(rule.field, hidden);
}

/** A form's JSON Schema without the fields hidden from AI, neither offered nor required. */
export function withoutHiddenFields(
  schema: JsonObject,
  hidden: ReadonlySet<string>,
): JsonObject {
  if (hidden.size === 0) return schema;
  const shown: JsonObject = { ...schema };
  const properties = JsonObjectSchema.safeParse(
    ownValue(schema, "properties"),
  ).data;
  if (properties !== undefined) {
    shown.properties = Object.fromEntries(
      Object.entries(properties).filter(
        ([field]) => !reachesHidden(field, hidden),
      ),
    );
  }
  const required = RequiredSchema.safeParse(ownValue(schema, "required")).data;
  if (required !== undefined) {
    shown.required = required.filter((field) => !reachesHidden(field, hidden));
  }
  return shown;
}

/**
 * Refuses values that write a field hidden from AI: the preview would answer
 * the field's value before the change, and the agent would set a value it may
 * not read.
 */
export function refuseHiddenFields(
  fields: Iterable<string>,
  hidden: ReadonlySet<string>,
): void {
  const reached = [...fields].filter((field) => reachesHidden(field, hidden));
  if (reached.length === 0) return;
  throw new ActionRefusal(
    "redacted",
    `Hidden from AI, so no agent reads or writes it: ${reached.join(", ")}. Leave it out of the values; a member changes it in the dashboard.`,
  );
}
