import type {
  ColumnDescription,
  RelationDescription,
} from "@antelopejs/interface-database-catalog";

/** How the explorer marks a column: part of its table's key, the one column of a foreign key, or neither. */
export type ExplorerColumnRole = "key" | "relation" | "plain";

/** One column of an {@link ExplorerTable}. */
export interface ExplorerColumn {
  name: string;
  /** The type label drawn at the column's right: the column's native type. */
  type: string;
  role: ExplorerColumnRole;
  /** The table a relation column points at, by its `name` in the same answer. */
  to?: string;
}

/** One relation of the introspected database, as the explorer draws it. */
export interface ExplorerTable {
  /** The catalog's `"schema.name"`, the form a reference names its relations by. */
  name: string;
  columns: ExplorerColumn[];
  badges: string[];
}

/** What `GET /api/mockup/:name/database` answers. */
export interface ExplorerSchemaAnswer {
  tables: ExplorerTable[];
}

/** The `"schema.name"` a relation is known by. */
function nameOf(relation: { schema: string; name: string }): string {
  return `${relation.schema}.${relation.name}`;
}

/** The relation each single-column foreign key of `description` points at, by the column it leaves from. */
function targetsOf(description: RelationDescription): Map<string, string> {
  const targets = new Map<string, string>();
  for (const reference of description.references) {
    const [column, ...others] = reference.from.columns;
    if (column !== undefined && others.length === 0) {
      targets.set(column, reference.to.relation);
    }
  }
  return targets;
}

/** `column` as the explorer draws it, given the key and the single-column foreign keys of its relation. */
function columnOf(
  column: ColumnDescription,
  keyColumns: ReadonlySet<string>,
  targets: ReadonlyMap<string, string>,
): ExplorerColumn {
  if (keyColumns.has(column.name)) {
    return { name: column.name, type: column.native, role: "key" };
  }
  const to = targets.get(column.name);
  return to === undefined
    ? { name: column.name, type: column.native, role: "plain" }
    : { name: column.name, type: column.native, role: "relation", to };
}

/**
 * The tables of `descriptions` as the explorer draws them, sorted by name. A
 * column in the relation's key is `key`; else the one column of a foreign key
 * is `relation` and names its target. A column of a composite foreign key
 * stays `plain`: one arrow cannot leave from several columns.
 */
export function catalogSchema(
  descriptions: readonly RelationDescription[],
): ExplorerTable[] {
  return descriptions
    .map((description): ExplorerTable => {
      const keyColumns = new Set(description.key?.columns);
      const targets = targetsOf(description);
      return {
        name: nameOf(description),
        columns: description.columns.map((column) =>
          columnOf(column, keyColumns, targets),
        ),
        badges: [],
      };
    })
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}
