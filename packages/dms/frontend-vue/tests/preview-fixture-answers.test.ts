import { describe, expect, it } from "vitest";
import type { JsonValue } from "../layers/dms-core/app/types/json";
import type {
  LocalFetchAnswer,
  LocalFetchRequest,
} from "../layers/dms-core/app/utils/localFetchAnswers";
import { isNumber, isString } from "../layers/dms-core/app/utils/type-check";
import { isObjectValue } from "../layers/dms-ui/app/entries/utils/json";
import {
  createPreviewFixtureAnswers,
  type PreviewFixtureBatch,
} from "../layers/dms-ui/app/entries/utils/previewFixtureAnswers";

const ORDERS = [
  { _id: "o1", customer: "Acme", total: 120, status: "paid" },
  { _id: "o2", customer: "Brightline", total: 480, status: "pending" },
  { _id: "o3", customer: "Corvid", total: 75, status: "paid" },
  { _id: "o4", customer: "Delta Acme", total: 310, status: "refunded" },
  { _id: "o5", customer: "Evergreen", total: 220, status: "pending" },
];

const PEOPLE: JsonValue[] = [
  { _id: "a", name: "banana" },
  { _id: "b", name: "apple" },
  { _id: "c", name: "Cherry" },
  { _id: "d", name: "apple pie" },
  { _id: "e" },
];

const MIXED = [
  { _id: "n1", v: -1 },
  { _id: "d15", v: "1.5" },
  { _id: "s3", v: "-3" },
  { _id: "n5", v: -5 },
  { _id: "d125", v: "1.25" },
];

const FIXTURES = "/api/mockup/desk/pages/home/fixtures";
const BATCH: PreviewFixtureBatch = {
  [`${FIXTURES}/orders`]: ORDERS,
  [`${FIXTURES}/revenue`]: { value: 9 },
  [`${FIXTURES}/people`]: PEOPLE,
  [`${FIXTURES}/mixed`]: MIXED,
  [`${FIXTURES}/mixedReversed`]: [...MIXED].reverse(),
  [`${FIXTURES}/mixedRotated`]: [...MIXED.slice(2), ...MIXED.slice(0, 2)],
  "/api/mockup/desk/tenants/blue%20cargo/pages/home/fixtures/orders": [
    ORDERS[3],
  ],
};

function answerer(batch: PreviewFixtureBatch = BATCH) {
  const answers = createPreviewFixtureAnswers();
  answers.replace(batch);
  return answers;
}

/** The answer to a GET of `url`, its query read as `$authFetch` reads it. */
function get(url: string, answers = answerer()): LocalFetchAnswer | undefined {
  const { pathname, searchParams } = new URL(url, "http://frame.test");
  const request: LocalFetchRequest = { path: pathname, query: searchParams };
  return answers.answer(request);
}

function data(url: string, answers = answerer()): JsonValue | undefined {
  const answer = get(url, answers);
  return answer && "data" in answer ? answer.data : undefined;
}

/** The ids of the rows a rows route answers, and its total. */
function page(url: string) {
  const body = data(url);
  const results = isObjectValue(body) ? body.results : undefined;
  const total = isObjectValue(body) ? body.total : undefined;
  if (!Array.isArray(results) || !isNumber(total)) {
    throw new TypeError(`${url} answered no page of rows`);
  }
  return {
    ids: results.map((row) =>
      isObjectValue(row) && isString(row._id) ? row._id : "",
    ),
    total,
  };
}

describe("the fixtures a preview frame answers from", () => {
  it("answers a fixture under its route with the data it holds, as a copy a block can write into (fails when the batch's own object is handed out)", () => {
    const answers = answerer();
    const first = data(`${FIXTURES}/revenue`, answers);
    if (!isObjectValue(first)) throw new TypeError("no object answered");
    expect(first).toEqual({ value: 9 });
    first.value = 0;

    expect(get(`${FIXTURES}/revenue`, answers)).toEqual({
      data: { value: 9 },
    });
  });

  it("sorts, searches and pages the rows of an array fixture, and counts them all (fails when the page is cut before the search, or the total is the page's length)", () => {
    const rows = `${FIXTURES}/orders/rows`;

    expect(
      page(`${rows}?sortKey=total&sortDirection=desc&offset=1&limit=2`),
    ).toEqual({
      ids: ["o4", "o5"],
      total: 5,
    });
    expect(page(`${rows}?search=acme&sortKey=total`).ids).toEqual(["o1", "o4"]);
    expect(page(rows).ids).toEqual(["o1", "o2", "o3", "o4", "o5"]);
  });

  it("answers only the rows a relation names with ?ids=, matched at ?idKey= when it is sent, as a cascader reads a row's parents one level at a time (fails when ids is ignored and the first rows of the list come back)", () => {
    const rows = `${FIXTURES}/orders/rows`;

    expect(page(`${rows}?ids=o4&limit=1`)).toEqual({ ids: ["o4"], total: 1 });
    expect(page(`${rows}?ids=o5&ids=o2&limit=2`).ids).toEqual(["o2", "o5"]);
    expect(page(`${rows}?ids=Corvid&idKey=customer&limit=1`).ids).toEqual([
      "o3",
    ]);
    expect(page(`${rows}?ids=nobody&limit=1`)).toEqual({ ids: [], total: 0 });
  });

  it("filters rows by column as tabs, views and a kanban board send it, on the rows route and its list route (fails when a filter parameter is ignored)", () => {
    const rows = `${FIXTURES}/orders/rows`;

    expect(page(`${rows}?filter_status=is:paid`).ids).toEqual(["o1", "o3"]);
    const board = page(`${rows}/list?filter_status=is:paid&limit=1`);
    expect(board).toEqual({ ids: ["o1"], total: 2 });
    expect(page(`${rows}?filter_status=include:pending,refunded`).ids).toEqual([
      "o2",
      "o4",
      "o5",
    ]);
    expect(
      page(
        `${rows}?filter_total=greater_than:200&filter_status=is_not:refunded`,
      ).ids,
    ).toEqual(["o2", "o5"]);
    expect(page(`${rows}?filter_status=nonsense:paid`).total).toBe(5);
  });
});

describe("the rows a preview frame lists", () => {
  it("falls back to the default of a malformed paging parameter, as the route did (fails when a bad offset or limit throws or empties the page)", () => {
    const rows = `${FIXTURES}/orders/rows`;

    expect(page(`${rows}?offset=-3&limit=zero`).ids).toHaveLength(5);
    expect(page(`${rows}?offset=1.5&limit=0`).ids).toHaveLength(5);
    expect(page(`${rows}?sortDirection=sideways&sortKey=total`).ids[0]).toBe(
      "o3",
    );
  });

  it("sorts text as people read it and numbers and numeric text by value in one order, rows missing the value last (fails when text sorts by code unit, or numeric text sorts as text)", () => {
    expect(page(`${FIXTURES}/people/rows?sortKey=name`).ids).toEqual([
      "b",
      "d",
      "a",
      "c",
      "e",
    ]);
    expect(
      page(`${FIXTURES}/people/rows?sortKey=name&sortDirection=desc`).ids,
    ).toEqual(["c", "a", "d", "b", "e"]);
    for (const key of ["mixed", "mixedReversed", "mixedRotated"]) {
      expect(page(`${FIXTURES}/${key}/rows?sortKey=v`).ids).toEqual([
        "n5",
        "s3",
        "n1",
        "d125",
        "d15",
      ]);
    }
  });

  it("lists the archived rows or the others of a table in archive mode, a quarter of the rows archived when none says so (fails when showArchived is ignored)", () => {
    const rows = `${FIXTURES}/orders/rows`;

    expect(page(`${rows}?showArchived=true`).ids).toEqual(["o4", "o5"]);
    expect(page(`${rows}?showArchived=false`).ids).toEqual(["o1", "o2", "o3"]);
    expect(page(`${rows}?showArchived=maybe`).total).toBe(5);
  });
});

describe("the rows and records a preview frame answers", () => {
  it("answers the row ?id= names on the record route and where a details view reads it, by the id field ?key= names when one is (fails when a sub-page with a route reads no row)", () => {
    const record = `${FIXTURES}/orders/record`;

    expect(data(`${record}?id=o3`)).toEqual(ORDERS[2]);
    expect(data(`${FIXTURES}/orders/rows/get?id=o2&action=details`)).toEqual(
      ORDERS[1],
    );
    expect(data(`${record}?id=Corvid&key=customer`)).toEqual(ORDERS[2]);
  });

  it("refuses with a 404 the row no row has, an id the request leaves out, and rows over a fixture that is no list of rows (fails when a miss answers an empty row)", () => {
    const refused = (url: string) => get(url);

    expect(refused(`${FIXTURES}/orders/record?id=o9`)).toEqual({
      status: 404,
      message: "$dms.refusals.mockup.row_not_found",
    });
    expect(refused(`${FIXTURES}/orders/record`)).toMatchObject({ status: 404 });
    expect(refused(`${FIXTURES}/orders/rows/get?id=o9`)).toMatchObject({
      status: 404,
    });
    expect(refused(`${FIXTURES}/revenue/rows`)).toEqual({
      status: 404,
      message: "$dms.refusals.mockup.rows_not_found",
    });
    expect(refused(`${FIXTURES}/revenue/record?id=o1`)).toMatchObject({
      status: 404,
    });
  });

  it("answers under a tenant's routes from the tenant's own entries, an encoded tenant id included (fails when the path is decoded or the tenant segment is dropped)", () => {
    const tenant = "/api/mockup/desk/tenants/blue%20cargo/pages/home/fixtures";

    expect(page(`${tenant}/orders/rows`)).toEqual({ ids: ["o4"], total: 1 });
    expect(data(`${tenant}/orders/record?id=o4`)).toEqual(ORDERS[3]);
    expect(
      get("/api/mockup/desk/tenants/acme/pages/home/fixtures/orders"),
    ).toBeUndefined();
  });

  it("leaves what the batch does not hold to the network: another page's fixture, a fixture it lacks, an unrelated route (fails when a miss answers an empty list)", () => {
    expect(get("/api/mockup/desk/pages/other/fixtures/orders")).toBeUndefined();
    expect(get(`${FIXTURES}/nothing`)).toBeUndefined();
    expect(get(`${FIXTURES}/nothing/rows`)).toBeUndefined();
    expect(get("/api/orders")).toBeUndefined();
    expect(get(`${FIXTURES}/orders/rows/extra`)).toBeUndefined();
  });

  it("answers the first row of a rows fixture, or an empty record while it holds none (fails when the whole list or a 404 is answered)", () => {
    const answers = answerer({
      [`${FIXTURES}/orders`]: [{ _id: "r1" }, { _id: "r2" }],
      [`${FIXTURES}/empty`]: [],
    });

    expect(get(`${FIXTURES}/orders/first`, answers)).toEqual({
      data: { _id: "r1" },
    });
    expect(get(`${FIXTURES}/empty/first`, answers)).toEqual({ data: {} });
  });

  it("reads a fixture named like a suffix as the fixture, not as the rows of another (fails when /rows is always cut off the path)", () => {
    const answers = answerer({ [`${FIXTURES}/rows`]: [{ _id: "r1" }] });

    expect(get(`${FIXTURES}/rows`, answers)).toEqual({ data: [{ _id: "r1" }] });
    expect(get(`${FIXTURES}/rows/rows`, answers)).toEqual({
      data: { results: [{ _id: "r1" }], total: 1 },
    });
  });
});

describe("the footer figures a preview frame answers", () => {
  it("sums a field and counts the rows over every row the query lists, not the page shown (fails when the summary route is left to the network, or counts one page)", () => {
    const url = `${FIXTURES}/orders/rows/summary?ids=sum:total&ids=count&limit=2`;

    expect(data(url)).toEqual({ "sum:total": 1205, count: 5 });
  });

  it("follows the filters, tabs and search of the table (fails when the figures ignore the list query)", () => {
    const url = `${FIXTURES}/orders/rows/summary?ids=sum:total&ids=count&filter_status=is:paid`;

    expect(data(url)).toEqual({ "sum:total": 195, count: 2 });
  });

  it("answers no figure for an id it does not read", () => {
    expect(data(`${FIXTURES}/orders/rows/summary?ids=avg:total`)).toEqual({});
  });
});

describe("replacing the fixtures a preview frame answers from", () => {
  it("reports no change for the same data posted again as a new object, and a change for an entry that was altered, added or dropped (fails when entries compare by reference, or an added key goes unseen)", () => {
    const answers = createPreviewFixtureAnswers();
    const clone = () => structuredClone(BATCH);

    expect(answers.replace(BATCH)).toBe(true);
    expect(answers.replace(clone())).toBe(false);

    const altered = clone();
    altered[`${FIXTURES}/revenue`] = { value: 10 };
    expect(answers.replace(altered)).toBe(true);
    expect(answers.replace(structuredClone(altered))).toBe(false);

    expect(answers.replace({ ...altered, [`${FIXTURES}/extra`]: [] })).toBe(
      true,
    );
    expect(answers.replace(altered)).toBe(true);
  });

  it("answers from the mockup's fixture routes alone and ignores any other key of a batch, so a batch cannot answer the frame's reads of the API (fails when any path the parent puts in the batch is answered)", () => {
    const stray = {
      "/api/users/me": { _id: "me", role: "owner" },
      "/api/mockup/desk/spec": { spec: "x" },
      "/api/mockup/desk/pages/home/fixtures": { orders: [] },
      "/api/mockup/desk/pages/home/fixtures/": [],
      "/api/mockup/desk/pages/home/fixtures/a/b": [],
      "/api/mockup/fixtures/orders": [],
      "/other/api/mockup/desk/pages/home/fixtures/orders": [],
      "https://evil.test/api/mockup/desk/pages/home/fixtures/orders": [],
    };
    const answers = createPreviewFixtureAnswers();

    expect(answers.replace(stray)).toBe(false);
    for (const path of Object.keys(stray)) {
      expect(get(path, answers)).toBeUndefined();
    }
    expect(
      answers.replace({ ...stray, [`${FIXTURES}/revenue`]: { value: 1 } }),
    ).toBe(true);
    expect(get(`${FIXTURES}/revenue`, answers)).toEqual({ data: { value: 1 } });
    expect(get("/api/users/me", answers)).toBeUndefined();
  });

  it("answers from the batch it was last given, and from none of an entry it dropped (fails when the old entries stay)", () => {
    const answers = answerer();
    answers.replace({ [`${FIXTURES}/revenue`]: { value: 1 } });

    expect(get(`${FIXTURES}/revenue`, answers)).toEqual({ data: { value: 1 } });
    expect(get(`${FIXTURES}/orders`, answers)).toBeUndefined();
  });
});

describe("the fixtures a preview frame withholds", () => {
  it("holds a read under a withheld fixture pending, whatever its suffix, and answers the others as before (fails when a withheld fixture is answered, or its read falls through to the network)", () => {
    const answers = createPreviewFixtureAnswers();
    const withheld = `${FIXTURES}/slow`;
    answers.replace(BATCH, { [withheld]: [{ _id: "s1" }] });

    expect(get(withheld, answers)).toEqual({ isPending: true });
    expect(get(`${withheld}/rows`, answers)).toEqual({ isPending: true });
    expect(get(`${FIXTURES}/revenue`, answers)).toEqual({ data: { value: 9 } });
    expect(get(`${FIXTURES}/elsewhere`, answers)).toBeUndefined();
  });

  it("ignores a withheld key that is no fixture route, and answers a fixture again once it is no longer withheld (fails when any key holds a read, or a released fixture stays pending)", () => {
    const answers = createPreviewFixtureAnswers();
    answers.replace(BATCH, { "/api/other/slow": [], [`${FIXTURES}/slow`]: [] });
    expect(get("/api/other/slow", answers)).toBeUndefined();
    expect(get(`${FIXTURES}/slow`, answers)).toEqual({ isPending: true });

    answers.replace({ ...BATCH, [`${FIXTURES}/slow`]: [{ _id: "s1" }] });

    expect(get(`${FIXTURES}/slow`, answers)).toEqual({
      data: [{ _id: "s1" }],
    });
  });
});
