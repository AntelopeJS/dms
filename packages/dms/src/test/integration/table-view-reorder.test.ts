import { GetModel } from "@antelopejs/interface-database-decorators";
import type { AxiosInstance } from "axios";
import { expect } from "chai";
import {
  FROZEN_STATUS,
  HAND_ORDERED_LOCATION,
  HandOrderedTaskModel,
  HIDDEN_STATUS,
} from "../attachment-host/hand-ordered";
import { authorizedClient, registerUser } from "../helpers/auth";
import { resetDatabase } from "../helpers/db";

const HTTP_OK = 200;
const HTTP_FORBIDDEN = 403;
const HTTP_NOT_FOUND = 404;
const PAGE = 3;
/** The position a browser sends with a move, the one after its neighbour's. */
const SENT = { position: 6 };

interface StoredTask {
  _id: string;
  project: string;
  status: string;
  position?: number;
}

const tasks = () => GetModel(HandOrderedTaskModel);

/** Stores one task per position, `a` first, in the project `p`. */
async function store(
  positions: (number | undefined)[],
  changes = new Map<string, Partial<StoredTask>>(),
): Promise<void> {
  const rows = positions.map((position, index): StoredTask => {
    const _id = String.fromCharCode("a".charCodeAt(0) + index);
    const task = { _id, project: "p", status: "open", ...changes.get(_id) };
    return position === undefined ? task : { ...task, position };
  });
  await tasks().table.insert(rows).run();
}

async function storedPositions(): Promise<Record<string, number | undefined>> {
  const rows = await tasks().table.run();
  return Object.fromEntries(rows.map((row) => [row._id, row.position]));
}

describe("[integration] the rows of a table ordered by hand", () => {
  let client: AxiosInstance;

  before(async () => {
    await resetDatabase();
    const owner = await registerUser({ owner: true });
    client = authorizedClient(owner.accessToken);
  });

  beforeEach(async () => {
    await tasks().table.delete().run();
  });

  const move = (id: string, place: { _after?: string; _before?: string }) =>
    client.put(`${HAND_ORDERED_LOCATION}/edit`, SENT, {
      params: { id, sortKey: "position", filter_project: "is:p", ...place },
      validateStatus: () => true,
    });

  async function pageOf(offset: number, limit = PAGE): Promise<string> {
    const { data } = await client.get<{ results: StoredTask[] }>(
      `${HAND_ORDERED_LOCATION}/list`,
      {
        params: {
          sortKey: "position",
          filter_project: "is:p",
          offset,
          limit,
        },
      },
    );
    return data.results.map(({ _id }) => _id).join("");
  }

  async function expectMoved(
    id: string,
    place: { _after?: string; _before?: string },
  ) {
    const response = await move(id, place);
    expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_OK);
  }

  for (const [state, position] of [
    ["the same position", 5],
    ["no position", undefined],
  ] as const) {
    const stored = Array.from({ length: 7 }, () => position);

    it(`keeps a row dropped last on page 1 there when every row holds ${state} (fails when the row takes a step past its neighbour)`, async () => {
      await store(stored);
      await expectMoved("a", { _after: "c" });
      expect(await pageOf(0)).to.equal("bca");
      expect(await pageOf(PAGE, 10)).to.equal("defg");
    });

    it(`keeps a row dropped first on page 2 there when every row holds ${state} (fails when the row takes a step before its neighbour)`, async () => {
      await store(stored);
      await expectMoved("f", { _before: "d" });
      expect(await pageOf(PAGE)).to.equal("fde");
      expect(await pageOf(0)).to.equal("abc");
    });
  }

  it("writes the moved row alone between two different positions, and only the side with the fewest equal rows otherwise", async () => {
    await store([1, 5, 5, 5, 5, 9]);
    await expectMoved("f", { _after: "a" });
    expect(await storedPositions()).to.deep.equal({
      a: 1,
      b: 5,
      c: 5,
      d: 5,
      e: 5,
      f: 3,
    });
    await expectMoved("f", { _after: "d" });
    expect(await storedPositions()).to.deep.equal({
      a: 1,
      b: 5,
      c: 5,
      d: 5,
      e: 7,
      f: 6,
    });
  });

  it("writes no row the list leaves out: another project's, or one its route filters out", async () => {
    await store(
      [5, 5, 5, 5, 5],
      new Map([
        ["d", { project: "other" }],
        ["e", { status: HIDDEN_STATUS }],
      ]),
    );
    await expectMoved("a", { _after: "b" });
    const { a, c, ...untouched } = await storedPositions();
    expect(untouched).to.deep.equal({ b: 5, d: 5, e: 5 });
    expect([a, c]).to.deep.equal([6, 7]);
    expect((await move("a", { _after: "d" })).status).to.equal(HTTP_NOT_FOUND);
    expect((await move("e", { _after: "b" })).status).to.equal(HTTP_NOT_FOUND);
  });

  it("keeps the order when a row it must write refuses the edit (fails when the moved row is written first)", async () => {
    await store(
      [5, 5, 5, 5, 5, 5],
      new Map([["e", { status: FROZEN_STATUS }]]),
    );
    const refused = await move("a", { _after: "d" });
    expect(refused.status).to.equal(HTTP_FORBIDDEN);
    expect(await pageOf(0, 10)).to.equal("abcdef");
  });

  it("applies two moves sent at once one after the other", async () => {
    await store([5, 5, 5, 5, 5, 5, 5, 5]);
    await Promise.all([
      expectMoved("a", { _after: "d" }),
      expectMoved("h", { _after: "b" }),
      expectMoved("g", { _after: "e" }),
    ]);
    expect(await pageOf(0, 10)).to.equal("bhcdaegf");
  });
});
