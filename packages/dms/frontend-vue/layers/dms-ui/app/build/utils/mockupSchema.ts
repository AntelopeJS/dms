import type { JsonObject, JsonWritableObject } from "./json";
import type {
  MockupEntityField,
  MockupEntityState,
  MockupFieldType,
} from "./mockupEntities";

/** The name `@antelopejs/dms-database` registers its schema explorer under. */
export const SCHEMA_EXPLORER_COMPONENT = "DmsDatabaseSchemaExplorer";

/** The package that registers {@link SCHEMA_EXPLORER_COMPONENT}. */
export const SCHEMA_EXPLORER_PACKAGE = "@antelopejs/dms-database";

/** The id of the one schema the spec's entities make up. */
export const MOCKUP_SCHEMA_ID = "mockup";

/** The modifier the `id` column of a tenant-scoped entity carries: the explorer's modifiers are per column, and its label per schema, so no other place names one table. */
export const TENANT_SCOPED_MODIFIER = "TenantScoped";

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
export type SchemaExplorerView = "diagram" | "data";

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
      modifiers: { id: [TENANT_SCOPED_MODIFIER] },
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
