import { expect } from "chai";
import {
  computeResult,
  createDatasetPool,
  createSessionDatasets,
  DataRefusal,
  loadResult,
  loadRows,
  type DataTable,
  type MemberReader,
  runDataScript,
  type SandboxOutcome,
  STRICT_COMPUTE_NOTES,
} from "../../../mcp/data";
import type { McpToolResult } from "../../../mcp/tool";

const TABLE: DataTable = {
  id: "content",
  location: "/api/orders",
  searchable: false,
  columns: [],
};
const ROWS = Array.from({ length: 5 }, (_, i) => ({ _id: String(i) }));
const FULL = { rows: 3, bytes: 1_000_000 };
const REQUEST = { name: "orders", page: "/orders", table: "content" };
const OTHER = { ...REQUEST, name: "refunds" };
const BUSY = new DataRefusal(503, "compute_busy", "Every thread is busy.");
const RETURNED: SandboxOutcome = { ok: true, value: { secret: 42 } };
const COMPILE_ERROR: SandboxOutcome = {
  ok: false,
  error: "SyntaxError: unexpected token",
  stage: "compile",
};
const LOOP_TIMEOUT_MS = 30_000;

/** A reader of a list route answering `ROWS`, counting its requests. */
function ordersReader() {
  const seen = { requests: 0 };
  const reader: MemberReader = {
    excludedFields: async () => new Map(),
    async get(_path, schema) {
      seen.requests += 1;
      return schema.parse({ results: ROWS, total: ROWS.length });
    },
  };
  return { reader, seen };
}

/** The blocks of an answer the model reads. */
function modelBlocks(answer: McpToolResult): string {
  return JSON.stringify({
    isError: answer.isError,
    content: answer.content.filter(
      (block) => !("annotations" in block) || block.annotations === undefined,
    ),
  });
}

async function loadInto(
  datasets: ReturnType<typeof createSessionDatasets>,
  request: typeof REQUEST,
  strict: boolean,
) {
  const { reader, seen } = ordersReader();
  const answer = await loadRows(reader, datasets, TABLE, request, strict);
  return { answer, seen };
}

describe("[unit] a strict workspace's data_load answer", () => {
  it("tells the model the same whether the session's datasets are full or the load went through (fails if the dataset_cap refusal reaches the model, which leaks that the rows a filter matched filled the session)", async () => {
    const datasets = createSessionDatasets(createDatasetPool(), FULL);
    const first = await loadInto(datasets, REQUEST, true);
    expect("ok" in first.answer).to.equal(false);
    const second = await loadInto(datasets, OTHER, true);
    expect("ok" in second.answer && second.answer.error.code).to.equal(
      "dataset_cap",
    );
    for (const delivery of ["user", "none"] as const) {
      expect(modelBlocks(loadResult(true, delivery, second.answer))).to.equal(
        modelBlocks(loadResult(true, delivery, first.answer)),
      );
    }
  });

  it("gives the user the refusal and a workspace that is not strict the refusal as before (fails if the user is not told, or the plain answer changes)", async () => {
    const datasets = createSessionDatasets(createDatasetPool(), FULL);
    await loadInto(datasets, REQUEST, false);
    const { answer } = await loadInto(datasets, OTHER, false);
    const plain = loadResult(false, "none", answer);
    expect(plain.isError).to.equal(true);
    expect(JSON.stringify(plain.content)).to.include("dataset_cap");
    const strict = loadResult(true, "user", answer);
    expect(strict.content).to.have.length(2);
    expect(JSON.stringify(strict.content[1])).to.include("dataset_cap");
  });

  it("reads one row of a full session in strict mode only, so a request the table refuses is refused either way (fails if the cap check runs before the read in strict mode, which lets a refusal show only while the session has room)", async () => {
    const datasets = createSessionDatasets(createDatasetPool(), FULL);
    await loadInto(datasets, REQUEST, false);
    expect((await loadInto(datasets, OTHER, false)).seen.requests).to.equal(0);
    expect((await loadInto(datasets, OTHER, true)).seen.requests).to.equal(1);
  });
});

describe("[unit] a strict workspace's data_compute answer", () => {
  it("names no evicted dataset to the model and names them to the user (fails if the evicted notice reaches the model, which leaks that the process's datasets filled its budget)", () => {
    for (const delivery of ["user", "none"] as const) {
      const evictedNone = computeResult(true, delivery, RETURNED, [], []);
      const evicted = computeResult(true, delivery, RETURNED, ["orders"], []);
      expect(modelBlocks(evicted)).to.equal(modelBlocks(evictedNone));
      expect(JSON.stringify(evicted.content).includes("orders")).to.equal(
        delivery === "user",
      );
    }
  });

  it("names no evicted dataset in the answer to a script that does not compile (fails if the compile error answer carries the evicted warning)", () => {
    const clear = computeResult(true, "user", COMPILE_ERROR, [], []);
    const evicted = computeResult(true, "user", COMPILE_ERROR, ["orders"], []);
    expect(modelBlocks(evicted)).to.equal(modelBlocks(clear));
    expect(modelBlocks(evicted)).to.include("SyntaxError");
  });

  it("still names the datasets a member may no longer read, which the member's role decides (fails if the revoked notice is dropped)", () => {
    const answer = computeResult(true, "user", RETURNED, [], ["orders"]);
    expect(modelBlocks(answer)).to.include("orders");
  });

  it("answers the model a refusal for a busy sandbox as it answers a result, and the user the refusal (fails if the refusal reaches the model as an error)", () => {
    for (const delivery of ["user", "none"] as const) {
      const refused = computeResult(true, delivery, BUSY, [], []);
      expect(modelBlocks(refused)).to.equal(
        modelBlocks(computeResult(true, delivery, RETURNED, [], [])),
      );
      expect(modelBlocks(refused)).to.not.include("compute_busy");
    }
    expect(
      JSON.stringify(computeResult(true, "user", BUSY, [], [])),
    ).to.include("compute_busy");
  });

  it("tells the model the note for who the answer reached, and that the script may not have run", () => {
    const answer = computeResult(true, "none", RETURNED, [], []);
    expect(modelBlocks(answer)).to.include(
      JSON.stringify(STRICT_COMPUTE_NOTES.none).slice(1, -1),
    );
  });
});

describe("[unit] a sandbox call that does not wait", function () {
  this.timeout(LOOP_TIMEOUT_MS);

  it("is refused at once while every sandbox thread is busy, and waits for none (fails if it queues behind the running scripts, whose run time its timing would then measure)", async () => {
    const orders = new Map([["orders", "[]"]]);
    const loops = [0, 1].map(() => runDataScript(orders, "while (true) {}"));
    await new Promise((resolve) => setTimeout(resolve, 200));
    const started = Date.now();
    let refusal: unknown;
    try {
      await runDataScript(orders, "return 1;", false);
    } catch (error) {
      refusal = error;
    }
    expect(Date.now() - started).to.be.lessThan(1000);
    expect(refusal).to.be.instanceOf(DataRefusal);
    expect(refusal instanceof DataRefusal && refusal.reason).to.equal(
      "compute_busy",
    );
    await Promise.all(loops);
  });
});
