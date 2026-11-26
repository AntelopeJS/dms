import { expect } from "chai";
import { runDataScript } from "../../../mcp/data/sandbox";

const ORDERS = new Map([
  [
    "orders",
    [
      { _id: "1", amount: 10, status: "paid" },
      { _id: "2", amount: 5, status: "open" },
      { _id: "3", amount: 7, status: "paid" },
    ],
  ],
]);
const LIMIT_TEST_TIMEOUT_MS = 30_000;

async function failed(code: string): Promise<string> {
  const outcome = await runDataScript(ORDERS, code);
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
