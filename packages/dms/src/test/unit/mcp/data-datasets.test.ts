import { expect } from "chai";
import {
  DATASET_NAME_PATTERN,
  createDatasetPool,
  createDatasetRegistry,
  createSessionDatasets,
  type DataRow,
  type DatasetSize,
  type DatasetSource,
  isReservedDatasetName,
} from "../../../mcp/data";

const SESSION_CAP: DatasetSize = { rows: 10, bytes: 1_000_000 };
const NO_BYTE_LIMIT = 1_000_000;
const IDLE_MS = 1000;
const SOURCE: DatasetSource = {
  page: "/sales",
  table: "content",
  query: () => new URLSearchParams(),
  fields: ["_id"],
};

function rows(count: number): DataRow[] {
  return Array.from({ length: count }, (_, i) => ({ _id: String(i) }));
}

function rowBudget(rowCount: number): DatasetSize {
  return { rows: rowCount, bytes: NO_BYTE_LIMIT };
}

function parsed(json: string | undefined): unknown[] {
  const value: unknown = JSON.parse(json ?? "null");
  if (!Array.isArray(value)) throw new Error(`not a JSON array: ${json}`);
  return value;
}

describe("[unit] data tool datasets", () => {
  it("cuts a load to the session's cap and leaves no room past it", () => {
    const datasets = createSessionDatasets(
      createDatasetPool(rowBudget(100)),
      SESSION_CAP,
    );
    expect(datasets.put("orders", rows(15), SOURCE)).to.equal(SESSION_CAP.rows);
    expect(datasets.room("customers").rows).to.equal(0);
    expect(datasets.room("orders").rows).to.equal(SESSION_CAP.rows);
  });

  it("holds each dataset as the JSON array of its rows", () => {
    const datasets = createSessionDatasets(createDatasetPool(rowBudget(100)));
    datasets.put("orders", rows(2), SOURCE);
    expect(parsed(datasets.all().get("orders"))).to.deep.equal(rows(2));
  });

  it("cuts a load of wide rows to the session's byte cap, though its row cap has room", () => {
    const wide = Array.from({ length: 10 }, (_, i) => ({
      _id: String(i),
      text: "x".repeat(100),
    }));
    const datasets = createSessionDatasets(createDatasetPool(rowBudget(100)), {
      rows: 100,
      bytes: 500,
    });
    const kept = datasets.put("notes", wide, SOURCE);
    expect(kept).to.be.within(1, 4);
    const json = datasets.all().get("notes") ?? "";
    expect(Buffer.byteLength(json)).to.be.at.most(500);
    expect(parsed(json)).to.have.length(kept);
    expect(datasets.room("other").bytes).to.be.lessThan(500 / 4);
  });

  it("keeps every session together within the process budget, however many sessions load", () => {
    const pool = createDatasetPool(rowBudget(12));
    const sessions = Array.from({ length: 5 }, () =>
      createSessionDatasets(pool, SESSION_CAP),
    );
    for (const datasets of sessions) datasets.put("orders", rows(5), SOURCE);
    expect(pool.held().rows).to.be.at.most(12);
    expect(parsed(sessions.at(-1)?.all().get("orders"))).to.have.length(5);
  });

  it("evicts the dataset used least recently when the process's bytes run out, though its rows have room", () => {
    const pool = createDatasetPool({ rows: 1000, bytes: 100 });
    const first = createSessionDatasets(pool, SESSION_CAP);
    const second = createSessionDatasets(pool, SESSION_CAP);
    first.put("orders", rows(5), SOURCE);
    second.put("orders", rows(5), SOURCE);
    expect(pool.held().bytes).to.be.at.most(100);
    expect(first.all().size).to.equal(0);
    expect(first.evicted()).to.deep.equal(["orders"]);
    expect(second.all().size).to.equal(1);
  });

  it("evicts the dataset used least recently and names it to its session", () => {
    const pool = createDatasetPool(rowBudget(10));
    const first = createSessionDatasets(pool, SESSION_CAP);
    const second = createSessionDatasets(pool, SESSION_CAP);
    first.put("orders", rows(4), SOURCE);
    second.put("orders", rows(4), SOURCE);
    first.all();
    second.put("customers", rows(4), SOURCE);
    expect([...first.all().keys()]).to.deep.equal(["orders"]);
    expect([...second.all().keys()]).to.deep.equal(["customers"]);
    expect(second.evicted()).to.deep.equal(["orders"]);
    expect(first.evicted()).to.deep.equal([]);
  });

  it("forgets an eviction once the dataset is loaded again", () => {
    const datasets = createSessionDatasets(
      createDatasetPool(rowBudget(6)),
      SESSION_CAP,
    );
    datasets.put("orders", rows(4), SOURCE);
    datasets.put("customers", rows(4), SOURCE);
    expect(datasets.evicted()).to.deep.equal(["orders"]);
    datasets.put("orders", rows(2), SOURCE);
    expect(datasets.evicted()).to.deep.equal([]);
  });

  it("keeps sessions apart by key, and forgets the one used least recently past the session limit", () => {
    const pool = createDatasetPool(rowBudget(100));
    const registry = createDatasetRegistry({ pool, sessionLimit: 2 });
    registry.of("a").put("orders", rows(3), SOURCE);
    expect(registry.of("b").all().size).to.equal(0);
    expect(parsed(registry.of("a").all().get("orders"))).to.have.length(3);
    registry.of("c").put("orders", rows(2), SOURCE);
    expect(parsed(registry.of("a").all().get("orders"))).to.have.length(3);
    registry.of("d");
    expect(pool.held().rows).to.equal(3);
    expect(parsed(registry.of("a").all().get("orders"))).to.have.length(3);
    expect(registry.of("c").all().size).to.equal(0);
  });

  it("drops the datasets of a session unused for the idle time, naming them as evicted, and keeps a session in use", () => {
    let clock = 0;
    const pool = createDatasetPool(rowBudget(100));
    const registry = createDatasetRegistry({
      pool,
      idleMs: IDLE_MS,
      now: () => clock,
    });
    registry.of("idle").put("orders", rows(3), SOURCE);
    registry.of("busy").put("orders", rows(2), SOURCE);
    clock = IDLE_MS / 2;
    registry.of("busy");
    clock = IDLE_MS + 1;
    registry.sweep();
    expect(pool.held().rows).to.equal(2);
    const idle = registry.of("idle");
    expect(idle.all().size).to.equal(0);
    expect(idle.evicted()).to.deep.equal(["orders"]);
    expect(registry.of("busy").all().size).to.equal(1);
  });
});

describe("[unit] data tool dataset sources", () => {
  it("answers where each held dataset was read from, and drops the ones named without naming them evicted", () => {
    const datasets = createSessionDatasets(createDatasetPool(rowBudget(100)));
    const ledger: DatasetSource = { ...SOURCE, page: "/ledger" };
    datasets.put("orders", rows(2), SOURCE);
    datasets.put("entries", rows(2), ledger);
    expect([...datasets.sources()]).to.deep.equal([
      ["orders", SOURCE],
      ["entries", ledger],
    ]);
    datasets.drop(["orders"]);
    expect([...datasets.all().keys()]).to.deep.equal(["entries"]);
    expect([...datasets.sources().keys()]).to.deep.equal(["entries"]);
    expect(datasets.evicted()).to.deep.equal([]);
  });
});

describe("[unit] data tool dataset names", () => {
  it("refuses every name a plain object inherits", () => {
    const inherited = Object.getOwnPropertyNames(Object.prototype).filter(
      (name) => DATASET_NAME_PATTERN.test(name),
    );
    expect(inherited).to.include.members(["constructor", "toString"]);
    for (const name of inherited) {
      expect(isReservedDatasetName(name), name).to.equal(true);
    }
  });

  it("refuses the sandbox's own names and JavaScript's words, and accepts a plain name", () => {
    for (const name of ["datasets", "globalThis", "parseInt", "return"]) {
      expect(isReservedDatasetName(name), name).to.equal(true);
    }
    expect(isReservedDatasetName("orders")).to.equal(false);
  });
});
