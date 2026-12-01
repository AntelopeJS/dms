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
  const to = targets.get(column.name);
  const role = keyColumns.has(column.name)
    ? "key"
    : to === undefined
      ? "plain"
      : "relation";
  return to === undefined
    ? { name: column.name, type: column.native, role }
    : { name: column.name, type: column.native, role, to };
}

/**
 * The tables of `descriptions` as the explorer draws them, sorted by name. A
 * column in the relation's key is `key`; else the one column of a foreign key
 * is `relation`. The one column of a foreign key names its target whatever its
 * role, so a join table keyed by its foreign keys keeps its arrows. A column
 * of a composite foreign key names none: one arrow cannot leave from several
 * columns.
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
