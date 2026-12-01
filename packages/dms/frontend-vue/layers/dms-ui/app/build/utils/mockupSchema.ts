import { isString } from "../../../../dms-core/app/utils/type-check";
import {
  isJsonObject,
  type JsonObject,
  type JsonWritable,
  type JsonWritableObject,
} from "./json";
import type {
  MockupEntityField,
  MockupEntityState,
  MockupFieldType,
} from "./mockupEntities";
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

/** The name `@antelopejs/dms-database` registers its schema explorer under. */
export const SCHEMA_EXPLORER_COMPONENT = "DmsDatabaseSchemaExplorer";

/** The package that registers {@link SCHEMA_EXPLORER_COMPONENT}. */
export const SCHEMA_EXPLORER_PACKAGE = "@antelopejs/dms-database";

/** The id of the one schema the spec's entities make up. */
export const MOCKUP_SCHEMA_ID = "mockup";

/** What the explorer needs of the schema's field descriptors, as `@antelopejs/dms-database` declares them. */
export type FieldDescriptor =
  | { kind: "string" }
  | { kind: "number" }
  | { kind: "boolean" }
  | { kind: "date" }
  | { kind: "literal"; value: string | number | boolean }
  | { kind: "union"; members: FieldDescriptor[] }
  | { kind: "refinement"; base: FieldDescriptor; name: string };

export interface RelationDeclaration {
  fromField: string;
  toSchema: string;
  toTable: string;
  toField: string;
  many: boolean;
}

export interface TableSummary {
  name: string;
  fields: Record<string, FieldDescriptor>;
  indexes: Record<string, { fields?: string[]; multi?: boolean }>;
  relations: RelationDeclaration[];
  modifiers?: Record<string, string[]>;
  /** Labels the diagram draws in the table's header. */
  badges?: string[];
}

export interface SchemaSummary {
  id: string;
  options: Record<string, never>;
  tables: TableSummary[];
  label?: { text: string; color?: string };
  stats: { tableCount: number; elementCount: number; instanceCount: number };
  instances: string[];
}

/** Where the explorer reads its schema: the one it is given, with its rows, or the connection it introspects. */
export type SchemaExplorerSource =
  | {
      kind: "static";
      schema: SchemaSummary;
      rows: Record<string, JsonObject[]>;
    }
  | { kind: "connection"; connection: string };

/** The views of the explorer. */
export type SchemaExplorerView = ExplorerView;

const STRING: FieldDescriptor = { kind: "string" };
const NUMBER: FieldDescriptor = { kind: "number" };

function refined(base: FieldDescriptor, name: string): FieldDescriptor {
  return { kind: "refinement", base, name };
}

/** The descriptor each field type draws as: an `email`, a `url` and a `price` are refinements of their base, an `enum` is the union of its values, a `ref` the string key it holds. */
const DESCRIBE: Record<
  MockupFieldType,
  (field: MockupEntityField) => FieldDescriptor
> = {
  string: () => STRING,
  number: () => NUMBER,
  price: () => refined(NUMBER, "price"),
  boolean: () => ({ kind: "boolean" }),
  date: () => ({ kind: "date" }),
  email: () => refined(STRING, "email"),
  url: () => refined(STRING, "url"),
  enum: (field) => ({
    kind: "union",
    members: (field.values ?? []).map((value) => ({ kind: "literal", value })),
  }),
  ref: () => STRING,
};

function relationOf(
  field: MockupEntityField,
  known: ReadonlySet<string>,
): RelationDeclaration[] {
  if (field.to === undefined || !known.has(field.to)) return [];
  return [
    {
      fromField: field.name,
      toSchema: MOCKUP_SCHEMA_ID,
      toTable: field.to,
      toField: "id",
      many: false,
    },
  ];
}

function tableOf(
  entity: MockupEntityState,
  known: ReadonlySet<string>,
): TableSummary {
  return {
    name: entity.name,
    fields: Object.fromEntries(
      entity.fields.map((field) => [field.name, DESCRIBE[field.type](field)]),
    ),
    indexes: { id: { fields: ["id"] } },
    relations: entity.fields.flatMap((field) => relationOf(field, known)),
    ...(entity.tenantScoped && {
      badges: [TENANT_SCOPED_BADGE],
    }),
  };
}

/**
 * The explorer's source for the spec's entities: one table per entity with
 * `id` indexed, a relation for each `ref` whose target is an entity, and the
 * rows the entities hold, keyed by entity name.
 */
export function entitiesSource(
  entities: readonly MockupEntityState[],
): Extract<SchemaExplorerSource, { kind: "static" }> {
  const known = new Set(entities.map((entity) => entity.name));
  return {
    kind: "static",
    schema: {
      id: MOCKUP_SCHEMA_ID,
      options: {},
      tables: entities.map((entity) => tableOf(entity, known)),
      stats: {
        tableCount: entities.length,
        elementCount: entities.reduce(
          (count, entity) => count + entity.rows.length,
          0,
        ),
        instanceCount: 0,
      },
      instances: [],
    },
    rows: Object.fromEntries(
      entities.map((entity) => [entity.name, entity.rows]),
    ),
  };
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
