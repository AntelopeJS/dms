import { MarkerType, Position, type Edge } from "@vue-flow/core";
import type { ExplorerColumn, ExplorerTable } from "./mockupSchema";

function compareNames(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

/** The width of a table's node, in pixels. */
export const TABLE_WIDTH = 232;

const HEADER_HEIGHT = 36;
const ROW_HEIGHT = 24;
const BODY_PADDING = 8;

/** The clear space between two columns of tables, where the relations' arcs and labels pass. */
const COLUMN_GAP = 140;
/** The clear space between two tables stacked in a column. */
const STACK_GAP = 32;
/** The clear space between two groups of related tables. */
const GROUP_GAP = 64;
/** The clear space between the tables with no relation, in their grid. */
const GRID_GAP = 48;
const GRID_MAX_COLUMNS = 4;

/** The name VueFlow draws a table's node under. */
export const TABLE_NODE_TYPE = "table";

/** The name VueFlow draws a relation's edge under. */
export const RELATION_EDGE_TYPE = "relation";

/** The row of a node's handles that stands for the table as a whole, for a table with no key to point at. */
export const NODE_HANDLE = "__node__";

export type HandleSide = "left" | "right";
export type HandleKind = "source" | "target";

/** The id of the handle of `row` (a column's name, or {@link NODE_HANDLE}) on `side`, as the node declares it. */
export function handleId(
  row: string,
  side: HandleSide,
  kind: HandleKind,
): string {
  return `${row}::${side}::${kind}`;
}

/** The height a table's node takes: its header, its rows and the padding around them. */
export function tableHeight(table: ExplorerTable): number {
  return HEADER_HEIGHT + table.columns.length * ROW_HEIGHT + BODY_PADDING;
}

export interface TablePosition {
  x: number;
  y: number;
}

/** Where each table's node sits, by table name. */
export type TablePositions = Record<string, TablePosition>;

/** Where `name`'s node sits in `positions`, or undefined for a table that was not placed, whatever name it has. */
export function positionOf(
  positions: Readonly<TablePositions>,
  name: string,
): TablePosition | undefined {
  return Object.hasOwn(positions, name) ? positions[name] : undefined;
}

/** A relation column of a table, with the table it points at. */
interface Relation {
  source: ExplorerTable;
  column: ExplorerColumn;
  target: ExplorerTable;
}

/** The relation columns whose target is a table of `tables`, in the tables' order and each table's. */
function relationsOf(tables: readonly ExplorerTable[]): Relation[] {
  const byName = new Map(tables.map((table) => [table.name, table]));
  return tables.flatMap((source) =>
    source.columns.flatMap((column) => {
      const target =
        column.to === undefined ? undefined : byName.get(column.to);
      return target === undefined ? [] : [{ source, column, target }];
    }),
  );
}

/** The tables each table points at, by name, a self-reference included. */
function targetsOf(relations: readonly Relation[]): Map<string, string[]> {
  const targets = new Map<string, string[]>();
  for (const { source, target } of relations) {
    targets.set(source.name, [
      ...(targets.get(source.name) ?? []),
      target.name,
    ]);
  }
  return targets;
}

/** The groups of tables linked by relations, each sorted by name, in the order of their first name; a table with no relation belongs to none. */
function groupsOf(relations: readonly Relation[]): string[][] {
  const linked = new Map<string, Set<string>>();
  for (const { source, target } of relations) {
    for (const [from, to] of [
      [source.name, target.name],
      [target.name, source.name],
    ]) {
      linked.set(from, (linked.get(from) ?? new Set()).add(to));
    }
  }
  const seen = new Set<string>();
  const groups: string[][] = [];
  for (const start of [...linked.keys()].sort(compareNames)) {
    if (seen.has(start)) continue;
    const group: string[] = [];
    const pending = [start];
    seen.add(start);
    for (const name of pending) {
      group.push(name);
      for (const next of linked.get(name) ?? []) {
        if (seen.has(next)) continue;
        seen.add(next);
        pending.push(next);
      }
    }
    groups.push(group.sort(compareNames));
  }
  return groups;
}

/**
 * The column each table of a group sits in: the length of the longest chain
 * of references leading into it, so a table sits right of every table that
 * points at it. A reference back to a table still being walked closes a
 * cycle and is left out, as is a self-reference, so every group settles.
 */
function columnsOf(
  group: readonly string[],
  targets: ReadonlyMap<string, readonly string[]>,
): Map<string, number> {
  const state = new Map<string, "walking" | "done">();
  const acyclic = new Map<string, string[]>();
  const finished: string[] = [];
  const walk = (name: string): void => {
    state.set(name, "walking");
    for (const target of targets.get(name) ?? []) {
      if (target === name || state.get(target) === "walking") continue;
      acyclic.set(name, [...(acyclic.get(name) ?? []), target]);
      if (state.get(target) === undefined) walk(target);
    }
    state.set(name, "done");
    finished.push(name);
  };
  for (const name of group) {
    if (state.get(name) === undefined) walk(name);
  }
  const columns = new Map(group.map((name) => [name, 0]));
  for (const name of finished.reverse()) {
    const own = columns.get(name) ?? 0;
    for (const target of acyclic.get(name) ?? []) {
      columns.set(target, Math.max(columns.get(target) ?? 0, own + 1));
    }
  }
  return columns;
}

function stackHeight(tables: readonly ExplorerTable[]): number {
  return (
    tables.reduce((sum, table) => sum + tableHeight(table), 0) +
    STACK_GAP * Math.max(0, tables.length - 1)
  );
}

/** Places one group from `top`: its columns side by side, each stacked and centred on the tallest, and returns where the group ends. */
function placeGroup(
  group: readonly string[],
  tables: ReadonlyMap<string, ExplorerTable>,
  targets: ReadonlyMap<string, readonly string[]>,
  top: number,
  positions: Map<string, TablePosition>,
): number {
  const columns = columnsOf(group, targets);
  const stacks: ExplorerTable[][] = [];
  for (const name of group) {
    const table = tables.get(name);
    if (table === undefined) continue;
    const at = columns.get(name) ?? 0;
    stacks[at] = [...(stacks[at] ?? []), table];
  }
  const tallest = Math.max(...stacks.map((stack) => stackHeight(stack)));
  stacks.forEach((stack, at) => {
    let y = top + Math.round((tallest - stackHeight(stack)) / 2);
    for (const table of stack) {
      positions.set(table.name, { x: at * (TABLE_WIDTH + COLUMN_GAP), y });
      y += tableHeight(table) + STACK_GAP;
    }
  });
  return top + tallest;
}

/** Places the tables with no relation in a grid from `top`, in the order given. */
function placeGrid(
  tables: readonly ExplorerTable[],
  top: number,
  positions: Map<string, TablePosition>,
): void {
  const perRow = Math.min(
    GRID_MAX_COLUMNS,
    Math.ceil(Math.sqrt(tables.length)),
  );
  let y = top;
  for (let start = 0; start < tables.length; start += perRow) {
    const row = tables.slice(start, start + perRow);
    row.forEach((table, at) => {
      positions.set(table.name, { x: at * (TABLE_WIDTH + GRID_GAP), y });
    });
    y += Math.max(...row.map(tableHeight)) + GRID_GAP;
  }
}

/**
 * Where each table's node sits, by table name. The tables a relation links
 * form a group, laid out in columns with a referencing table left of the one
 * it points at; the groups are stacked one under the next, by name, and the
 * tables with no relation make a grid under them, by name. No two nodes
 * overlap.
 */
export function layOutTables(tables: readonly ExplorerTable[]): TablePositions {
  const relations = relationsOf(tables);
  const targets = targetsOf(relations);
  const byName = new Map(tables.map((table) => [table.name, table]));
  const positions = new Map<string, TablePosition>();
  let top = 0;
  const groups = groupsOf(relations);
  for (const group of groups) {
    top = placeGroup(group, byName, targets, top, positions) + GROUP_GAP;
  }
  const isolated = tables
    .filter((table) => !positions.has(table.name))
    .sort((a, b) => compareNames(a.name, b.name));
  placeGrid(isolated, top, positions);
  return Object.fromEntries(positions);
}

/** The sides a relation's two ends leave and enter their nodes by. */
interface RelationSides {
  leaving: HandleSide;
  entering: HandleSide;
}

/** The sides the two ends of a relation leave and enter by: facing each other, or both on the right for tables in one column, a self-reference among them. */
function sidesOf(
  source: TablePosition | undefined,
  target: TablePosition | undefined,
): RelationSides {
  const shift = (target?.x ?? 0) - (source?.x ?? 0);
  if (shift > 0) return { leaving: "right", entering: "left" };
  if (shift < 0) return { leaving: "left", entering: "right" };
  return { leaving: "right", entering: "right" };
}

/** The column of `table` that relations point at, if it has one. */
function keyOf(table: ExplorerTable): ExplorerColumn | undefined {
  return table.columns.find((candidate) => candidate.role === "key");
}

/** How a table stands to the open one: the open table, a table a relation links to it, or one apart from it; the lit ones name the columns that carry such a relation. */
export type TableFocus =
  | { state: "open" | "linked"; columns: ReadonlySet<string> }
  | { state: "faded" };

/**
 * The focus of each table, by name, when `open` names a table of `tables`:
 * the open table, the tables a relation links to it (either way) with the
 * columns that carry the relation, and the others faded. Empty when nothing
 * is open or `open` names no table.
 */
export function focusOf(
  tables: readonly ExplorerTable[],
  open: string | undefined,
): ReadonlyMap<string, TableFocus> {
  if (!tables.some((candidate) => candidate.name === open)) return new Map();
  const lit = new Map<string, Set<string>>();
  const light = (table: ExplorerTable, column: string | undefined): void => {
    const columns = lit.get(table.name) ?? new Set<string>();
    if (column !== undefined) columns.add(column);
    lit.set(table.name, columns);
  };
  for (const { source, column, target } of relationsOf(tables)) {
    if (source.name !== open && target.name !== open) continue;
    light(source, column.name);
    light(target, keyOf(target)?.name);
  }
  return new Map(
    tables.map((candidate): [string, TableFocus] => {
      const columns = lit.get(candidate.name);
      if (candidate.name === open) {
        return [
          candidate.name,
          { state: "open", columns: columns ?? new Set() },
        ];
      }
      return [
        candidate.name,
        columns === undefined
          ? { state: "faded" }
          : { state: "linked", columns },
      ];
    }),
  );
}

/**
 * The tables an isolation on `isolated` leaves: that table and the tables a
 * relation links to it either way, in `tables`' order. Every table when
 * `isolated` is undefined or names no table.
 */
export function isolatedTables(
  tables: readonly ExplorerTable[],
  isolated: string | undefined,
): readonly ExplorerTable[] {
  const focus = focusOf(tables, isolated);
  if (focus.size === 0) return tables;
  return tables.filter(
    (candidate) => focus.get(candidate.name)?.state !== "faded",
  );
}

/** The size of a relation's head, in widths of its line: Vue Flow draws its closed arrow 5 units long in a 20-unit box, so the head is 4 widths long, near the 5 of the other canvases' links. */
const RELATION_HEAD = 16;

/** How a relation's edge stands to the open table: attached to it, or apart from it. */
export type RelationFocus = "active" | "faded";

/**
 * The edge of each relation column whose target is a table: from the
 * column's own row, on the side facing the target, to the target's key row,
 * or to the node when it has no key, labelled with the column's name, with
 * the small closed head every link of the canvases ends in: the border colour,
 * or the primary colour on an edge attached to the table `open`. With a table
 * open, each edge's `data.focus` says whether it is attached to it.
 */
export function relationEdges(
  tables: readonly ExplorerTable[],
  positions: Readonly<TablePositions>,
  open?: string,
): Edge[] {
  const focus = focusOf(tables, open);
  return relationsOf(tables).map(({ source, column, target }) => {
    const { leaving, entering } = sidesOf(
      positionOf(positions, source.name),
      positionOf(positions, target.name),
    );
    const attached = source.name === open || target.name === open;
    return {
      id: `${source.name}.${column.name}`,
      source: source.name,
      target: target.name,
      sourceHandle: handleId(column.name, leaving, "source"),
      targetHandle: handleId(
        keyOf(target)?.name ?? NODE_HANDLE,
        entering,
        "target",
      ),
      type: RELATION_EDGE_TYPE,
      label: column.name,
      markerEnd: {
        type: MarkerType.ArrowClosed,
        width: RELATION_HEAD,
        height: RELATION_HEAD,
        color: attached ? "var(--ui-primary)" : "var(--ui-border-accented)",
      },
      data: {
        focus:
          focus.size === 0
            ? undefined
            : ((attached ? "active" : "faded") satisfies RelationFocus),
      },
    };
  });
}

const ARC_MIN_OFFSET = 60;
const ARC_DY_FACTOR = 0.35;

/** The two ends of a relation's edge, and the sides of their nodes they sit on. */
export interface ArcEnds {
  sourceX: number;
  sourceY: number;
  targetX: number;
  targetY: number;
  sourcePosition: Position;
  targetPosition: Position;
}

/** A relation's edge as an SVG path, with the point its label sits at. */
export interface Arc {
  path: string;
  labelX: number;
  labelY: number;
}

/**
 * The arc of a relation's edge: a bezier curve leaving and entering its
 * nodes horizontally, each control point pushed out of its side by the
 * larger of 60 pixels and 35% of the height the edge spans, so that a
 * relation between two rows of one column, or of one table, loops outside
 * the nodes. The label sits at the curve's middle.
 */
export function arcPath(ends: ArcEnds): Arc {
  const out = ends.sourcePosition === Position.Right ? 1 : -1;
  const into = ends.targetPosition === Position.Right ? 1 : -1;
  const reach = Math.max(
    ARC_MIN_OFFSET,
    Math.abs(ends.targetY - ends.sourceY) * ARC_DY_FACTOR,
  );
  const firstX = ends.sourceX + out * reach;
  const secondX = ends.targetX + into * reach;
  return {
    path: `M${ends.sourceX},${ends.sourceY} C${firstX},${ends.sourceY} ${secondX},${ends.targetY} ${ends.targetX},${ends.targetY}`,
    labelX: (ends.sourceX + 3 * firstX + 3 * secondX + ends.targetX) / 8,
    labelY: (ends.sourceY + ends.targetY) / 2,
  };
}
