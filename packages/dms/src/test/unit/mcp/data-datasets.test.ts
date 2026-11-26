import { expect } from "chai";
import {
  createDatasetPool,
  createDatasetRegistry,
  createSessionDatasets,
  type DataRow,
} from "../../../mcp/data/datasets";

const SESSION_CAP = 10;

function rows(count: number): DataRow[] {
  return Array.from({ length: count }, (_, i) => ({ _id: String(i) }));
}

describe("[unit] data tool datasets", () => {
  it("cuts a load to the session's cap and leaves no room past it", () => {
    const datasets = createSessionDatasets(createDatasetPool(100), SESSION_CAP);
    expect(datasets.put("orders", rows(15))).to.equal(SESSION_CAP);
    expect(datasets.room("customers")).to.equal(0);
    expect(datasets.room("orders")).to.equal(SESSION_CAP);
  });

  it("keeps every session together within the process budget, however many sessions load", () => {
    const pool = createDatasetPool(12);
    const sessions = Array.from({ length: 5 }, () =>
      createSessionDatasets(pool, SESSION_CAP),
    );
    for (const datasets of sessions) datasets.put("orders", rows(5));
    expect(pool.held()).to.be.at.most(12);
    expect(sessions.at(-1)?.all().get("orders")).to.have.length(5);
  });

  it("evicts the dataset used least recently and names it to its session", () => {
    const pool = createDatasetPool(10);
    const first = createSessionDatasets(pool, SESSION_CAP);
    const second = createSessionDatasets(pool, SESSION_CAP);
    first.put("orders", rows(4));
    second.put("orders", rows(4));
    first.all();
    second.put("customers", rows(4));
    expect([...first.all().keys()]).to.deep.equal(["orders"]);
    expect([...second.all().keys()]).to.deep.equal(["customers"]);
    expect(second.evicted()).to.deep.equal(["orders"]);
    expect(first.evicted()).to.deep.equal([]);
  });

  it("forgets an eviction once the dataset is loaded again", () => {
    const datasets = createSessionDatasets(createDatasetPool(6), SESSION_CAP);
    datasets.put("orders", rows(4));
    datasets.put("customers", rows(4));
    expect(datasets.evicted()).to.deep.equal(["orders"]);
    datasets.put("orders", rows(2));
    expect(datasets.evicted()).to.deep.equal([]);
  });

  it("keeps sessions apart by key, and forgets the one used least recently past the session limit", () => {
    const pool = createDatasetPool(100);
    const registry = createDatasetRegistry(pool, 2);
    registry.of("a").put("orders", rows(3));
    expect(registry.of("b").all().size).to.equal(0);
    expect(registry.of("a").all().get("orders")).to.have.length(3);
    registry.of("c").put("orders", rows(2));
    expect(registry.of("a").all().get("orders")).to.have.length(3);
    registry.of("d");
    expect(pool.held()).to.equal(3);
    expect(registry.of("a").all().get("orders")).to.have.length(3);
    expect(registry.of("c").all().size).to.equal(0);
  });
});
