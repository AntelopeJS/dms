import { describe, expect, it } from "vitest";
import { Position } from "@vue-flow/core";
import {
  arcPath,
  focusOf,
  isolatedTables,
  layOutTables,
  positionOf,
  relationEdges,
  TABLE_WIDTH,
  tableHeight,
} from "../layers/dms-ui/app/entries/utils/mockupDiagram";
import type { ExplorerTable } from "../layers/dms-ui/app/entries/utils/mockupSchema";

/**
 * A table with an `id` key, a relation column per entry of `relations`
 * (column name to the table it points at) and `plain` more columns, so
 * tables of different heights can be told apart.
 */
function table(
  name: string,
  relations: Record<string, string> = {},
  plain = 1,
): ExplorerTable {
  return {
    name,
    badges: [],
    columns: [
      { name: "id", type: "string", role: "key" },
      ...Object.entries(relations).map(([column, to]) => ({
        name: column,
        type: to,
        role: "relation" as const,
        to,
      })),
      ...Array.from({ length: plain }, (_, at) => ({
        name: `field${at}`,
        type: "string",
        role: "plain" as const,
      })),
    ],
  };
}

type Positions = ReturnType<typeof layOutTables>;

function at(positions: Positions, name: string) {
  const found = positionOf(positions, name);
  if (!found) throw new Error(`${name} was not placed`);
  return found;
}

/** The rectangle `table`'s node takes at its position. */
function rectOf(positions: Positions, source: ExplorerTable) {
  const { x, y } = at(positions, source.name);
  return { x, y, right: x + TABLE_WIDTH, bottom: y + tableHeight(source) };
}

function overlapping(positions: Positions, tables: ExplorerTable[]): string[] {
  const found: string[] = [];
  tables.forEach((first, index) => {
    for (const second of tables.slice(index + 1)) {
      const a = rectOf(positions, first);
      const b = rectOf(positions, second);
      if (a.x < b.right && b.x < a.right && a.y < b.bottom && b.y < a.bottom) {
        found.push(`${first.name}/${second.name}`);
      }
    }
  });
  return found;
}

describe("the layout of the tables", () => {
  it("puts a referencing table left of the table it points at (fails when the layout orders them the other way, or stacks them in one column)", () => {
    const customers = table("customers");
    const orders = table("orders", { customerId: "customers" });

    const positions = layOutTables([customers, orders]);

    expect(at(positions, "orders").x).toBeLessThan(
      at(positions, "customers").x,
    );
    expect(
      at(positions, "customers").x - at(positions, "orders").x,
    ).toBeGreaterThan(TABLE_WIDTH);
  });

  it("makes one column per link of a chain of three, in the order they point (fails when a chain collapses to two columns, or is laid out by name instead of by reference)", () => {
    const tables = [
      table("c"),
      table("a", { next: "b" }),
      table("b", { next: "c" }),
    ];

    const positions = layOutTables(tables);

    const xs = ["a", "b", "c"].map((name) => at(positions, name).x);
    expect(new Set(xs).size).toBe(3);
    expect([...xs].sort((a, b) => a - b)).toEqual(xs);
  });

  it("sits a table in the column after its longest chain of references, not its shortest (fails when the column is the first reference found, so a table pointed at by a short and a long chain lands beside the short one)", () => {
    const tables = [
      table("a", { toB: "b", toC: "c" }),
      table("b", { toC: "c" }),
      table("c"),
    ];

    const positions = layOutTables(tables);

    expect(at(positions, "a").x).toBeLessThan(at(positions, "b").x);
    expect(at(positions, "b").x).toBeLessThan(at(positions, "c").x);
  });

  it("overlaps no two tables of a mixed schema: a chain, a fan into one table, two tables of different heights in a column, a cycle, a self-reference and tables with no relation (fails when tables of a column are stacked on one height, a group starts inside the previous one, or the grid starts on the groups)", () => {
    const tables = [
      table("users", { managerId: "users" }, 3),
      table("orders", { userId: "users", itemId: "items" }, 6),
      table("invoices", { orderId: "orders" }, 1),
      table("returns", { orderId: "orders" }, 9),
      table("items", {}, 12),
      table("ping", { pong: "pong" }, 2),
      table("pong", { ping: "ping" }, 4),
      table("audit", {}, 5),
      table("logs", {}, 1),
      table("settings", {}, 7),
      table("tags", {}, 2),
      table("zones", {}, 8),
    ];

    const positions = layOutTables(tables);

    expect(Object.keys(positions).sort()).toEqual(
      tables.map((placed) => placed.name).sort(),
    );
    expect(overlapping(positions, tables)).toEqual([]);
  });

  it("settles a cycle and a self-reference, placing every table of them (fails when the walk of a cycle never ends, or a table of one is left unplaced)", () => {
    const tables = [
      table("a", { toB: "b" }),
      table("b", { toC: "c" }),
      table("c", { toA: "a", toSelf: "c" }),
      table("tree", { parentId: "tree" }),
    ];

    const positions = layOutTables(tables);

    expect(Object.keys(positions).sort()).toEqual(["a", "b", "c", "tree"]);
    expect(overlapping(positions, tables)).toEqual([]);
    expect(at(positions, "a").x).toBeLessThan(at(positions, "b").x);
    expect(at(positions, "b").x).toBeLessThan(at(positions, "c").x);
  });

  it("places the tables with no relation after the related ones, in a grid by name (fails when they start beside or among the related tables, or follow the schema's order)", () => {
    const related = [
      table("customers"),
      table("orders", { customerId: "customers" }),
    ];
    const isolated = ["delta", "alpha", "charlie", "bravo", "echo"].map(
      (name) => table(name),
    );

    const positions = layOutTables([...isolated, ...related]);

    const relatedBottom = Math.max(
      ...related.map((placed) => rectOf(positions, placed).bottom),
    );
    for (const placed of isolated) {
      expect(at(positions, placed.name).y).toBeGreaterThan(relatedBottom);
    }
    const reading = isolated
      .map((placed) => ({ name: placed.name, ...at(positions, placed.name) }))
      .sort((a, b) => a.y - b.y || a.x - b.x)
      .map(({ name }) => name);
    expect(reading).toEqual(["alpha", "bravo", "charlie", "delta", "echo"]);
    expect(overlapping(positions, [...isolated, ...related])).toEqual([]);
  });

  it("places a table named like a member of every object, and finds it, as any other (fails when the layout looks names up on a plain object, so `constructor` reads as placed already and `__proto__` is lost)", () => {
    const tables = ["constructor", "__proto__", "toString", "plain"].map(
      (name) => table(name),
    );

    const positions = layOutTables(tables);

    for (const placed of tables) {
      expect(positionOf(positions, placed.name)).toBeDefined();
    }
    expect(overlapping(positions, tables)).toEqual([]);
    expect(positionOf(positions, "missing")).toBeUndefined();
    expect(positionOf(positions, "hasOwnProperty")).toBeUndefined();
  });

  it("places no table when there is none (fails when an empty schema throws)", () => {
    expect(layOutTables([])).toEqual({});
  });
});

describe("the edges of the relations", () => {
  const customers = table("customers");
  const orders = table("orders", { customerId: "customers" });

  it("draws one edge per relation column, from its row to the target's key row on the sides that face, labelled with the column (fails when an edge is drawn per table, links the node instead of the rows, or labels the target)", () => {
    const tables = [
      customers,
      table("invoices", { orderId: "orders", customerId: "customers" }),
      orders,
    ];
    const positions = layOutTables(tables);

    const edges = relationEdges(tables, positions);

    expect(
      edges.map(
        ({ id, source, target, sourceHandle, targetHandle, label }) => ({
          id,
          source,
          target,
          sourceHandle,
          targetHandle,
          label,
        }),
      ),
    ).toEqual([
      {
        id: "invoices.orderId",
        source: "invoices",
        target: "orders",
        sourceHandle: "orderId::right::source",
        targetHandle: "id::left::target",
        label: "orderId",
      },
      {
        id: "invoices.customerId",
        source: "invoices",
        target: "customers",
        sourceHandle: "customerId::right::source",
        targetHandle: "id::left::target",
        label: "customerId",
      },
      {
        id: "orders.customerId",
        source: "orders",
        target: "customers",
        sourceHandle: "customerId::right::source",
        targetHandle: "id::left::target",
        label: "customerId",
      },
    ]);
    expect(edges.every((edge) => edge.type === "relation")).toBe(true);
  });

  it("leaves by the left side and enters by the right one when the target sits left of the source (fails when the sides are always right to left)", () => {
    const edges = relationEdges([customers, orders], {
      orders: { x: 400, y: 0 },
      customers: { x: 0, y: 0 },
    });

    expect(edges[0]).toMatchObject({
      sourceHandle: "customerId::left::source",
      targetHandle: "id::right::target",
    });
  });

  it("loops a self-reference on the right side, from the column's row to the key's (fails when it leaves by the left or enters the node)", () => {
    const tree = table("tree", { parentId: "tree" });

    const edges = relationEdges([tree], layOutTables([tree]));

    expect(edges).toHaveLength(1);
    expect(edges[0]).toMatchObject({
      source: "tree",
      target: "tree",
      sourceHandle: "parentId::right::source",
      targetHandle: "id::right::target",
    });
  });

  it("enters the node itself when the target has no key (fails when the edge points at a handle the node does not draw)", () => {
    const keyless: ExplorerTable = {
      name: "keyless",
      badges: [],
      columns: [{ name: "label", type: "string", role: "plain" }],
    };
    const tables = [keyless, table("pointer", { keylessId: "keyless" })];

    const edges = relationEdges(tables, layOutTables(tables));

    expect(edges[0]?.targetHandle).toBe("__node__::left::target");
  });

  it("makes no edge for a relation to a table that is not drawn (fails when the edge points at a missing node)", () => {
    const tables = [
      table("orders", { customerId: "customers", other: "ghosts" }),
    ];

    expect(relationEdges(tables, layOutTables(tables))).toEqual([]);
  });
});

describe("the edges of the relations when a table is open", () => {
  const tables = [
    table("customers"),
    table("orders", { customerId: "customers" }),
    table("items", { orderId: "orders" }),
  ];
  const positions = layOutTables(tables);
  const focusById = (open?: string) =>
    Object.fromEntries(
      relationEdges(tables, positions, open).map((edge) => [
        edge.id,
        edge.data?.focus,
      ]),
    );

  it("sets no focus on any edge when nothing is open (fails when edges are faded without a selection)", () => {
    expect(focusById(undefined)).toEqual({
      "orders.customerId": undefined,
      "items.orderId": undefined,
    });
  });

  it("marks the edges into and out of the open table active and the rest faded (fails when only outgoing or only incoming edges are active, or when unrelated edges stay lit)", () => {
    expect(focusById("orders")).toEqual({
      "orders.customerId": "active",
      "items.orderId": "active",
    });
    expect(focusById("customers")).toEqual({
      "orders.customerId": "active",
      "items.orderId": "faded",
    });
  });

  it("ends each edge in the small head of every canvas link, primary on the edges of the open table and in the border colour on the others (fails when a lit edge keeps a grey head, or the head is Vue Flow's large default)", () => {
    const heads = Object.fromEntries(
      relationEdges(tables, positions, "customers").map((edge) => [
        edge.id,
        edge.markerEnd,
      ]),
    );
    expect(heads).toEqual({
      "orders.customerId": {
        type: "arrowclosed",
        width: 16,
        height: 16,
        color: "var(--ui-primary)",
      },
      "items.orderId": {
        type: "arrowclosed",
        width: 16,
        height: 16,
        color: "var(--ui-border-accented)",
      },
    });
  });

  it("sets no focus for a name that is no table (fails when a deleted open table fades every edge)", () => {
    expect(focusById("ghosts")).toEqual({
      "orders.customerId": undefined,
      "items.orderId": undefined,
    });
  });
});

describe("the focus of the tables", () => {
  const customers = table("customers");
  const orders = table("orders", { customerId: "customers" });
  const items = table("items", { orderId: "orders" });
  const tables = [customers, orders, items];

  const stateOf = (map: ReturnType<typeof focusOf>, name: string) =>
    map.get(name)?.state;
  const columnsOf = (map: ReturnType<typeof focusOf>, name: string) => {
    const focus = map.get(name);
    return focus ? [...focus.columns].sort() : [];
  };

  it("is empty when nothing is open (fails when every table is faded without a selection)", () => {
    expect(focusOf(tables, undefined).size).toBe(0);
  });

  it("is empty for a name that is no table (fails when a deleted open table fades everything)", () => {
    expect(focusOf(tables, "ghosts").size).toBe(0);
  });

  it("opens the table with its relation columns and the key columns the others point at (fails when only the relation columns or only the keys are lit)", () => {
    const focus = focusOf(tables, "orders");

    expect(stateOf(focus, "orders")).toBe("open");
    expect(columnsOf(focus, "orders")).toEqual(["customerId", "id"]);
  });

  it("links a table the open one points at, lit on its key (fails when targets fade or light every column)", () => {
    const focus = focusOf(tables, "orders");

    expect(stateOf(focus, "customers")).toBe("linked");
    expect(columnsOf(focus, "customers")).toEqual(["id"]);
  });

  it("links a table that points at the open one, lit on its relation column (fails when only the tables the open one points at are linked)", () => {
    const focus = focusOf(tables, "orders");

    expect(stateOf(focus, "items")).toBe("linked");
    expect(columnsOf(focus, "items")).toEqual(["orderId"]);
  });

  it("gives a table two hops away no entry, so no node fades (fails when the focus follows relations transitively or keeps a faded state)", () => {
    const focus = focusOf(tables, "customers");

    expect(stateOf(focus, "orders")).toBe("linked");
    expect(focus.has("items")).toBe(false);
    expect([...focus.keys()].sort()).toEqual(["customers", "orders"]);
  });

  it("lights both columns of a self-reference on the open table (fails when the key or the relation column is left plain)", () => {
    const tree = table("tree", { parentId: "tree" });
    const focus = focusOf([tree, customers], "tree");

    expect(stateOf(focus, "tree")).toBe("open");
    expect(columnsOf(focus, "tree")).toEqual(["id", "parentId"]);
    expect(focus.has("customers")).toBe(false);
  });

  it("links a keyless target with no column to light (fails when the node throws on a missing key or lights a column that is no key)", () => {
    const keyless: ExplorerTable = {
      name: "keyless",
      badges: [],
      columns: [{ name: "label", type: "string", role: "plain" }],
    };
    const pointer = table("pointer", { keylessId: "keyless" });
    const focus = focusOf([keyless, pointer], "pointer");

    expect(stateOf(focus, "keyless")).toBe("linked");
    expect(columnsOf(focus, "keyless")).toEqual([]);
    expect(columnsOf(focus, "pointer")).toEqual(["keylessId"]);
  });
});

describe("the arc of a relation's edge", () => {
  it("leaves and enters horizontally, its control points pushed out by 60 pixels for a short rise and by 35% of the rise above that, with the label at the curve's middle (fails when the curve leaves vertically, the push is a fixed one, or the label sits at an end)", () => {
    const short = arcPath({
      sourceX: 0,
      sourceY: 100,
      targetX: 400,
      targetY: 140,
      sourcePosition: Position.Right,
      targetPosition: Position.Left,
    });
    expect(short.path).toBe("M0,100 C60,100 340,140 400,140");
    expect([short.labelX, short.labelY]).toEqual([200, 120]);

    const tall = arcPath({
      sourceX: 0,
      sourceY: 0,
      targetX: 400,
      targetY: 400,
      sourcePosition: Position.Right,
      targetPosition: Position.Left,
    });
    expect(tall.path).toBe("M0,0 C140,0 260,400 400,400");
  });

  it("loops out of the right side for a self-reference, both ends on the right (fails when the loop bends back through the node)", () => {
    const loop = arcPath({
      sourceX: 232,
      sourceY: 100,
      targetX: 232,
      targetY: 52,
      sourcePosition: Position.Right,
      targetPosition: Position.Right,
    });

    expect(loop.path).toBe("M232,100 C292,100 292,52 232,52");
    expect(loop.labelX).toBe(277);
  });
});

describe("the tables an isolation leaves", () => {
  const customers = table("customers");
  const orders = table("orders", { customerId: "customers" });
  const invoices = table("invoices", { orderId: "orders" });
  const payments = table("payments", { invoiceId: "invoices" });
  const lonely = table("lonely");
  const tables = [payments, invoices, customers, orders, lonely];
  const namesOf = (shown: readonly ExplorerTable[]) =>
    shown.map((candidate) => candidate.name);

  it("keeps the table and the tables a relation links to it either way, in the tables' order, and drops a two-hop table (fails when only the outgoing or only the incoming side stays, a two-hop table stays, or the order changes)", () => {
    expect(namesOf(isolatedTables(tables, "orders"))).toEqual([
      "invoices",
      "customers",
      "orders",
    ]);
    expect(namesOf(isolatedTables(tables, "lonely"))).toEqual(["lonely"]);
  });

  it("keeps every table for no isolated table or an unknown one (fails when an unknown name empties the diagram)", () => {
    expect(isolatedTables(tables, undefined)).toEqual(tables);
    expect(isolatedTables(tables, "ghosts")).toEqual(tables);
  });

  it("lays out and draws only the isolated tables, with no edge to a hidden table (fails when a hidden table keeps a position or an edge dangles to it)", () => {
    const shown = isolatedTables(tables, "orders");
    const positions = layOutTables(shown);

    expect(Object.keys(positions).sort()).toEqual([
      "customers",
      "invoices",
      "orders",
    ]);
    expect(
      relationEdges(shown, positions, "orders").map((edge) => [
        edge.source,
        edge.target,
      ]),
    ).toEqual([
      ["invoices", "orders"],
      ["orders", "customers"],
    ]);
  });
});
