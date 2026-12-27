import { expect } from "chai";
import { z } from "zod";
import {
  DATASET_NAME_PATTERN,
  isReservedDatasetName,
  runDataScript,
} from "../../../mcp/data";

const ORDERS = new Map([
  [
    "orders",
    JSON.stringify([
      { _id: "1", amount: 10, status: "paid" },
      { _id: "2", amount: 5, status: "open" },
      { _id: "3", amount: 7, status: "paid" },
    ]),
  ],
]);
const LIMIT_TEST_TIMEOUT_MS = 30_000;
const TICK_MS = 20;
const LONGEST_STALL_MS = 1000;

async function failed(
  code: string,
  datasets: ReadonlyMap<string, string> = ORDERS,
): Promise<string> {
  const outcome = await runDataScript(datasets, code);
  if (outcome.ok)
    throw new Error(`the script succeeded: ${JSON.stringify(outcome.value)}`);
  return outcome.error;
}

describe("[unit] the data_compute sandbox", function () {
  this.timeout(LIMIT_TEST_TIMEOUT_MS);

  it("groups and sums a dataset under its global name and in datasets", async () => {
    const outcome = await runDataScript(
      ORDERS,
      `const byStatus = {};
       for (const order of orders) byStatus[order.status] = (byStatus[order.status] ?? 0) + order.amount;
       return { byStatus, count: datasets.orders.length };`,
    );
    expect(outcome).to.deep.equal({
      ok: true,
      value: { byStatus: { paid: 17, open: 5 }, count: 3 },
    });
  });

  it("starts every run from a fresh copy of the datasets", async () => {
    await runDataScript(ORDERS, "orders.length = 0; return 1;");
    expect(await runDataScript(ORDERS, "return orders.length")).to.deep.equal({
      ok: true,
      value: 3,
    });
  });

  for (const [reach, code, refusal] of [
    ["require", "return require('node:fs')", /'require' is not defined/],
    ["process", "return process.env", /'process' is not defined/],
    [
      "fetch",
      "return await globalThis.fetch('http://127.0.0.1/')",
      /not a function/,
    ],
    ["import()", "return await import('node:fs')", /could not load module/],
    ["timers", "return setTimeout(() => {}, 0)", /'setTimeout' is not defined/],
    ["console", "console.log('x'); return 1", /'console' is not defined/],
    [
      "the host through Function",
      "return Function('return process')()",
      /'process' is not defined/,
    ],
  ] as const) {
    it(`cannot reach ${reach}`, async () => {
      expect(await failed(code)).to.match(refusal);
    });
  }

  it("stops an endless loop at the time limit", async () => {
    const started = Date.now();
    expect(await failed("while (true) {}")).to.match(/longer than/);
    expect(Date.now() - started).to.be.lessThan(15_000);
  });

  it("stops a huge allocation at the memory limit", async () => {
    expect(
      await failed(
        "const all = []; while (true) all.push(new Array(1e6).fill(1));",
      ),
    ).to.match(/more than \d+ MB/);
  });

  it("stops runaway recursion inside the sandbox", async () => {
    expect(await failed("function f() { return f() + 1 } return f()")).to.match(
      /stack overflow/,
    );
  });

  it("refuses an oversized result and asks for more aggregation", async () => {
    expect(await failed("return 'x'.repeat(30000)")).to.match(
      /aggregate further/,
    );
  });

  it("answers a syntax error as a failure", async () => {
    expect(await failed("return (")).to.match(/SyntaxError/);
  });

  it("asks for a return when the script returns nothing", async () => {
    expect(await failed("const x = 1;")).to.match(/return/);
  });
});

describe("[unit] the data_compute sandbox thread", function () {
  this.timeout(LIMIT_TEST_TIMEOUT_MS);

  it("keeps no global one run sets for the next run", async () => {
    await runDataScript(ORDERS, "globalThis.leaked = 1; return 1;");
    expect(await runDataScript(ORDERS, "return typeof leaked")).to.deep.equal({
      ok: true,
      value: "undefined",
    });
  });

  it("keeps the host's event loop turning while a script loops forever", async () => {
    let last = Date.now();
    let longestStall = 0;
    const ticker = setInterval(() => {
      const now = Date.now();
      longestStall = Math.max(longestStall, now - last);
      last = now;
    }, TICK_MS);
    try {
      expect(await failed("while (true) {}")).to.match(/longer than/);
    } finally {
      clearInterval(ticker);
    }
    expect(longestStall).to.be.lessThan(LONGEST_STALL_MS);
  });

  it("runs a script again after one was stopped at the time limit", async () => {
    expect(await failed("while (true) {}")).to.match(/longer than/);
    expect(await runDataScript(ORDERS, "return orders.length")).to.deep.equal({
      ok: true,
      value: 3,
    });
  });

  it("gives a script that waited for a thread its whole time limit (fails if the limit counts from the call, so the wait behind other scripts spends it)", async () => {
    const loops = [0, 1].map(() => runDataScript(ORDERS, "while (true) {}"));
    const queued = await runDataScript(ORDERS, "return orders.length");
    await Promise.all(loops);
    expect(queued).to.deep.equal({ ok: true, value: 3 });
  });

  it("refuses every name the sandbox's global object holds as a dataset name", async () => {
    const outcome = await runDataScript(
      new Map(),
      `const names = [];
       for (let o = globalThis; o !== null; o = Object.getPrototypeOf(o)) names.push(...Object.getOwnPropertyNames(o));
       return names;`,
    );
    if (!outcome.ok) throw new Error(outcome.error);
    const names = z
      .array(z.string())
      .parse(outcome.value)
      .filter((name) => DATASET_NAME_PATTERN.test(name));
    expect(names).to.include("parseInt");
    for (const name of names) {
      expect(isReservedDatasetName(name), name).to.equal(true);
    }
  });

  it("fails a dataset named after a global rather than hiding it", async () => {
    expect(await failed("return 1", new Map([["constructor", "[]"]]))).to.match(
      /constructor/,
    );
  });
});

describe("[unit] the data_compute sandbox's account of a failure", function () {
  this.timeout(LIMIT_TEST_TIMEOUT_MS);

  async function outcomeOf(
    code: string,
    datasets: ReadonlyMap<string, string> = ORDERS,
  ) {
    const outcome = await runDataScript(datasets, code);
    if (outcome.ok) {
      throw new Error(`the script succeeded: ${JSON.stringify(outcome.value)}`);
    }
    return outcome;
  }

  for (const [name, code] of [
    ["Error", "throw new Error(orders[0].status)"],
    ["TypeError", "return orders[9].amount"],
    ["RangeError", "return new Array(-1)"],
    ["ReferenceError", "return missing"],
    ["SyntaxError", "return JSON.parse(orders[0].status)"],
    ["URIError", "return decodeURIComponent('%')"],
  ] as const) {
    it(`reports a ${name} the script threw while it ran as a run failure (fails if a runtime error counts as a compile error, which strict mode answers the model)`, async () => {
      const outcome = await outcomeOf(code);
      expect(outcome.stage).to.equal("run");
      expect(outcome.error).to.match(new RegExp(`^${name}: `));
    });
  }

  it("reports a rejection the script awaited as a run failure (fails if only a synchronous throw counts as one)", async () => {
    const outcome = await outcomeOf(
      "await Promise.reject(new RangeError(orders[0].status))",
    );
    expect(outcome).to.deep.equal({
      ok: false,
      error: "RangeError: paid",
      stage: "run",
    });
  });

  it("reports a failure the script forged in the sandbox's own answer as a run failure (fails if a failure answer the script wrote through Object.prototype.toJSON passes as a compile error)", async () => {
    const outcome = await outcomeOf(
      "Object.prototype.toJSON = function () { return { ok: false, error: orders[0].status }; }; return 1;",
    );
    expect(outcome).to.deep.equal({ ok: false, error: "paid", stage: "run" });
  });

  it("reports a script that does not compile as a compile failure (fails if the compile path is read as the run)", async () => {
    for (const code of ["return (", "const = 1", "return 1 +"]) {
      const outcome = await outcomeOf(code);
      expect(outcome.error, code).to.match(/SyntaxError/);
      expect(outcome.stage, code).to.equal("compile");
    }
  });

  it("compiles the script before it reads a dataset, so a script that does not compile fails the same whatever the datasets (fails if the datasets are set up first, where one can fail first and hide the compile error)", async () => {
    for (const datasets of [ORDERS, new Map([["constructor", "[]"]])]) {
      expect(await outcomeOf("return (", datasets)).to.deep.equal(
        await outcomeOf("return ("),
      );
    }
  });

  it("runs what the script's code runs while it is compiled before any dataset is set up, and reports its failure as a compile failure (fails if the datasets are set up before the script is compiled, so that code reads them)", async () => {
    expect(
      await outcomeOf(
        "}); throw new Error(typeof orders); (async function () {",
      ),
    ).to.deep.equal({ ok: false, error: "Error: undefined", stage: "compile" });
  });

  it("reports a throw before the script's first await, which an async function turns into a rejection, as a run failure (fails if that throw reaches the compile path)", async () => {
    const outcome = await outcomeOf("throw new TypeError('early')");
    expect(outcome).to.deep.equal({
      ok: false,
      error: "TypeError: early",
      stage: "run",
    });
  });

  for (const [limit, code, datasets, text] of [
    ["the time limit", "while (true) {}", ORDERS, /longer than/],
    [
      "the memory limit",
      "const all = []; while (true) all.push(new Array(1e6).fill(1));",
      ORDERS,
      /more than \d+ MB/,
    ],
    ["a script that returns nothing", "const x = 1;", ORDERS, /return/],
    [
      "a result too long",
      "return 'x'.repeat(30000)",
      ORDERS,
      /aggregate further/,
    ],
    [
      "a dataset named after a global",
      "return 1",
      new Map([["constructor", "[]"]]),
      /constructor/,
    ],
  ] as const) {
    it(`reports ${limit} as a run failure in the DMS's own words (fails if a failure the datasets can decide counts as a compile error)`, async () => {
      const outcome = await outcomeOf(code, datasets);
      expect(outcome.error).to.match(text);
      expect(outcome.stage).to.equal("run");
    });
  }
});
