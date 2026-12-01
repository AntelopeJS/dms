import { isString } from "../../../../dms-core/app/utils/type-check";
import {
  isJsonObject,
  type JsonObject,
  type JsonWritable,
  type JsonWritableObject,
} from "./json";
import type { MockupEntityField, MockupEntityState } from "./mockupEntities";
import { isOptionalString, isRecord } from "./recordGuards";

/** The badge the diagram draws in the header of a tenant-scoped entity's table. */
export const TENANT_SCOPED_BADGE = "Tenant-scoped";

/** The role a column plays in the diagram: the key of its table, a relation to another table, or neither. */
export type ExplorerColumnRole = "key" | "relation" | "plain";

export interface ExplorerColumn {
  name: string;
  /** The type label drawn at the column's right. */
  type: string;
  role: ExplorerColumnRole;
  /** The table a relation column points at, by name. */
  to?: string;
}

/** A table of the data model, as the explorer draws and browses it. */
export interface ExplorerTable {
  name: string;
  columns: ExplorerColumn[];
  badges: string[];
}

/** The views of the explorer. */
export type ExplorerView = "diagram" | "data";

const KEY_COLUMN = "id";

const COLUMN_ROLES: readonly unknown[] = ["key", "relation", "plain"];

/** The icon of a column that plays a role. */
const ROLE_ICONS: Record<Exclude<ExplorerColumnRole, "plain">, string> = {
  key: "i-ph-key",
  relation: "i-ph-arrow-right",
};

/** The icon of a plain column, by its type label. */
const TYPE_ICONS: ReadonlyMap<string, string> = new Map([
  ["string", "i-ph-text-aa"],
  ["number", "i-ph-hash"],
  ["price", "i-ph-hash"],
  ["boolean", "i-ph-toggle-left"],
  ["date", "i-ph-calendar"],
  ["email", "i-ph-at"],
  ["url", "i-ph-link"],
]);

const ENUM_ICON = "i-ph-list-bullets";
const UNKNOWN_ICON = "i-ph-dot-outline";

/** The icon a column draws: its role's when it has one, else its type's, an enum's quoted values being told by their quote. */
export function columnIcon(column: ExplorerColumn): string {
  if (column.role !== "plain") return ROLE_ICONS[column.role];
  if (column.type.startsWith('"')) return ENUM_ICON;
  return TYPE_ICONS.get(column.type) ?? UNKNOWN_ICON;
}

/** The label a field's type is drawn as: a `ref` holds the key's string, an enum lists its quoted values. */
function typeLabel(field: MockupEntityField): string {
  if (field.type === "ref") return "string";
  if (field.type !== "enum") return field.type;
  const values = field.values ?? [];
  return values.length === 0
    ? "enum"
    : values.map((value) => JSON.stringify(value)).join(" | ");
}

function columnOf(
  field: MockupEntityField,
  known: ReadonlySet<string>,
): ExplorerColumn {
  if (field.name === KEY_COLUMN) {
    return { name: field.name, type: typeLabel(field), role: "key" };
  }
  if (field.type === "ref" && field.to !== undefined && known.has(field.to)) {
    return {
      name: field.name,
      type: field.to,
      role: "relation",
      to: field.to,
    };
  }
  return { name: field.name, type: typeLabel(field), role: "plain" };
}

/**
 * The spec's entities as tables: one per entity in the spec's order, its
 * `id` the key, a `ref` to another entity of the spec a relation to it, and
 * a tenant-scoped entity badged. A `ref` to an entity the spec does not have
 * is a plain column of the key's string type.
 */
export function entitiesTables(
  entities: readonly MockupEntityState[],
): ExplorerTable[] {
  const known = new Set(entities.map((entity) => entity.name));
  return entities.map((entity) => ({
    name: entity.name,
    columns: entity.fields.map((field) => columnOf(field, known)),
    badges: entity.tenantScoped ? [TENANT_SCOPED_BADGE] : [],
  }));
}

/** The rows the entities hold, keyed by entity name. */
export function entitiesRows(
  entities: readonly MockupEntityState[],
): Record<string, JsonObject[]> {
  return Object.fromEntries(
    entities.map((entity) => [entity.name, entity.rows]),
  );
}

/** The entities as `spec.json` writes them once serialized: keyed by name, each field keyed by its name, with `tenantScoped`, `to` and `values` only where they are set. */
export function entitiesSpec(
  entities: readonly MockupEntityState[],
): JsonWritableObject {
  return Object.fromEntries(
    entities.map((entity) => [
      entity.name,
      {
        tenantScoped: entity.tenantScoped,
        fields: Object.fromEntries(
          entity.fields.map((field) => [
            field.name,
            { type: field.type, to: field.to, values: field.values },
          ]),
        ),
      },
    ]),
  );
}

function isExplorerColumn(value: unknown): value is ExplorerColumn {
  return (
    isRecord(value) &&
    isString(value.name) &&
    isString(value.type) &&
    COLUMN_ROLES.includes(value.role) &&
    isOptionalString(value.to)
  );
}

function isExplorerTable(value: unknown): value is ExplorerTable {
  return (
    isRecord(value) &&
    isString(value.name) &&
    Array.isArray(value.columns) &&
    value.columns.every(isExplorerColumn) &&
    Array.isArray(value.badges) &&
    value.badges.every(isString)
  );
}

/** The tables of a connected database's answer, `{ tables }`, or undefined when it is not that: each table, column and badge is read. */
export function parseExplorerTables(
  value: JsonWritable | undefined,
): ExplorerTable[] | undefined {
  if (!isJsonObject(value) || !Array.isArray(value.tables)) return undefined;
  const tables: ExplorerTable[] = [];
  for (const candidate of value.tables) {
    if (!isExplorerTable(candidate)) return undefined;
    tables.push(candidate);
  }
  return tables;
}
