import { describe, expect, it } from "vitest";
import type { JsonObject } from "../layers/dms-ui/app/entries/utils/json";
import {
  listRows,
  parseRowsQuery,
} from "../layers/dms-ui/app/entries/utils/previewRows";

const ORDERS: JsonObject[] = [
  {
    _id: "o1",
    customer: "Acme",
    total: 120,
    status: "paid",
    placedAt: "2026-01-11T09:12:00.000Z",
    tags: ["vip", "eu"],
  },
  {
    _id: "o2",
    customer: "Brightline",
    total: 480,
    status: "pending",
    placedAt: "2026-01-10T08:40:00.000Z",
    tags: ["eu"],
  },
  {
    _id: "o3",
    customer: "Corvid",
    total: 75,
    status: "paid",
    placedAt: "2026-01-09T17:05:00.000Z",
    tags: [],
  },
  {
    _id: "o4",
    customer: "Delta Acme",
    total: 310,
    status: "refunded",
    placedAt: "2026-01-08T11:30:00.000Z",
  },
  {
    _id: "o5",
    customer: "Evergreen",
    total: 220,
    status: "paid",
    placedAt: "2026-01-07T15:48:00.000Z",
    tags: ["vip"],
  },
];

const ARCHIVED_ORDERS: JsonObject[] = [
  { _id: "a1", customer: "Acme", isArchived: true },
  { _id: "a2", customer: "Brightline" },
  { _id: "a3", customer: "Corvid", isArchived: false },
];

/** The rows a table's list query asks of `rows`, each as its id and archived state. */
function listed(query: string, rows: JsonObject[] = ORDERS) {
  const page = listRows(rows, parseRowsQuery(new URLSearchParams(query)));
  return {
    ids: page.results.map((row) => row._id),
    states: page.results.map((row) => row.isArchived),
    total: page.total,
  };
}

const idsOf = (query: string) => listed(query).ids;

describe("the column filters a table sends a fixture's rows", () => {
  it("narrows the rows to a tab's filter, pages them, and counts the whole match (fails when the total is the page's length)", () => {
    expect(listed("filter_status=is:paid&limit=2")).toMatchObject({
      ids: ["o1", "o3"],
      total: 3,
    });
  });

  it("keeps the rows passing every filter repeated on one field (fails when a later filter on a field replaces an earlier one)", () => {
    expect(
      idsOf(
        "filter_total=greater_than:100&filter_total=less_than_or_equal_to:310",
      ),
    ).toEqual(["o1", "o4", "o5"]);
    expect(idsOf("filter_status=is:paid&filter_status=is_not:paid")).toEqual(
      [],
    );
  });

  it("reads a quick filter's list of values as any of them (fails when a comma separated value is compared whole)", () => {
    expect(idsOf("filter_status=is:pending,refunded")).toEqual(["o2", "o4"]);
    expect(idsOf("filter_status=is_not:paid")).toEqual(["o2", "o4"]);
  });

  it("filters text, dates, emptiness and lists (fails when a mode compares case-sensitively, a date as text, or a list cell as one value)", () => {
    expect(idsOf("filter_customer=contains:ACME")).toEqual(["o1", "o4"]);
    expect(idsOf("filter_customer=not_contains:acme")).toEqual([
      "o2",
      "o3",
      "o5",
    ]);
    expect(
      idsOf("filter_placedAt=is_between:2026-01-08,2026-01-10T23:59:59Z"),
    ).toEqual(["o2", "o3", "o4"]);
    expect(idsOf("filter_tags=is_empty:")).toEqual(["o3", "o4"]);
    expect(idsOf("filter_tags=is_not_empty")).toEqual(["o1", "o2", "o5"]);
    expect(idsOf("filter_tags=include:vip")).toEqual(["o1", "o5"]);
    expect(idsOf("filter_tags=exclude:vip")).toEqual(["o2", "o3", "o4"]);
  });

  it("combines filters with search, sort and paging, and ignores a mode it does not know or a filter with no field (fails when an unknown mode empties the table)", () => {
    expect(
      idsOf("filter_status=is:paid&search=e&sortKey=total&sortDirection=desc"),
    ).toEqual(["o5", "o1"]);
    expect(idsOf("filter_status=bogus:paid")).toHaveLength(5);
    expect(idsOf("filter_=is:paid")).toHaveLength(5);
  });
});

describe("the groups a table lists in the order its groupOrder names", () => {
  const order = (values: string) =>
    `sortKey=status&groupOrder=${encodeURIComponent(values)}`;

  it("lists the groups groupOrder names in its order, then the others, reversed on a descending sort (fails when groupOrder is ignored, or a descending sort does not reverse it)", () => {
    const names = JSON.stringify(["pending", "paid"]);

    expect(idsOf(order(names))).toEqual(["o2", "o1", "o3", "o5", "o4"]);
    expect(idsOf(`${order(names)}&sortDirection=desc&limit=2`)).toEqual([
      "o1",
      "o3",
    ]);
  });

  it("ignores a groupOrder that is no list of one to fifty scalars (fails when a malformed order empties the table or throws)", () => {
    const plain = ["o1", "o3", "o5", "o2", "o4"];
    const fifty = JSON.stringify(Array.from({ length: 51 }, (_, at) => at));

    expect(idsOf(order("nope"))).toEqual(plain);
    expect(idsOf(order("[]"))).toEqual(plain);
    expect(idsOf(order('[{"a":1}]'))).toEqual(plain);
    expect(idsOf(order(fifty))).toEqual(plain);
  });
});

describe("the date filters a table sends a fixture's rows", () => {
  const dated = (filter: string) => {
    const rows = [
      { _id: "jan10-late", placedAt: "2026-01-10T18:00:00.000Z" },
      ...ORDERS,
    ];
    return listed(`filter_placedAt=${filter}`, rows).ids;
  };

  it.each([
    ["is:2026-01-10", ["jan10-late", "o2"]],
    ["is_not:2026-01-10", ["o1", "o3", "o4", "o5"]],
    ["is_between:2026-01-09,2026-01-10", ["jan10-late", "o2", "o3"]],
    ["greater_than:2026-01-10", ["o1"]],
    ["less_than:2026-01-10", ["o3", "o4", "o5"]],
    ["greater_than:2026-01-10T10:00:00.000Z", ["jan10-late", "o1"]],
  ])(
    "reads %s over whole UTC days, as the date type does (fails when a day stands for its midnight)",
    (filter, ids) => {
      expect(dated(filter)).toEqual(ids);
    },
  );
});

describe("the tokens a view's filters hold", () => {
  const daysAgo = (days: number) =>
    new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
  const rows = [
    { _id: "in-3-days", placedAt: daysAgo(-3) },
    { _id: "6-days-ago", placedAt: daysAgo(6) },
    { _id: "8-days-ago", placedAt: daysAgo(8) },
  ];

  it.each([
    ["greater_than:{{now-7d}}", ["in-3-days", "6-days-ago"]],
    ["less_than:{{ now }}", ["6-days-ago", "8-days-ago"]],
    ["is_between:{{now-7d}},{{now}}", ["6-days-ago"]],
    ["greater_than:{{now+1d}}", ["in-3-days"]],
  ])(
    "reads %s from the current instant, as the list route does (fails when the token is compared as text, which lists nothing)",
    (filter, ids) => {
      const query = `filter_placedAt=${encodeURIComponent(filter)}`;
      expect(listed(query, rows)).toMatchObject({ ids, total: ids.length });
    },
  );
});

describe("the rows a table in archive mode lists", () => {
  it("lists one side of the archive toggle, the last quarter of a fixture with no isArchived made archived (fails when showArchived is ignored)", () => {
    expect(listed("showArchived=false")).toMatchObject({
      ids: ["o1", "o2", "o3"],
      states: [false, false, false],
    });
    expect(listed("showArchived=true")).toMatchObject({
      ids: ["o4", "o5"],
      states: [true, true],
    });
  });

  it("reads the archived state a fixture writes, a row without one not archived (fails when a row with no archived state is listed with the archived rows, or archived rows are listed with the others)", () => {
    expect(listed("showArchived=false", ARCHIVED_ORDERS)).toMatchObject({
      ids: ["a2", "a3"],
      states: [undefined, false],
    });
    expect(listed("showArchived=true", ARCHIVED_ORDERS)).toMatchObject({
      ids: ["a1"],
      states: [true],
    });
  });

  it("lists every row as written when the table sends no showArchived (fails when a table that does not ask for the archive loses the rows a fixture archived)", () => {
    expect(listed("")).toMatchObject({
      ids: ORDERS.map((row) => row._id),
      states: ORDERS.map(() => undefined),
    });
  });
});
