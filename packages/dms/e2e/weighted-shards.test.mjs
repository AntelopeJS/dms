import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { readJsonFile } from "./helpers/json-file.mjs";
import { decode, isNumber, recordOf } from "./json.mjs";
import WeightedShards from "./weighted-shards.mjs";

const RECORDED = fileURLToPath(
  new URL("../../../e2e/test-weights.json", import.meta.url),
);
const WEIGHTS = decode(
  recordOf(isNumber),
  readJsonFile(RECORDED),
  "e2e/test-weights.json",
  "seconds per test",
);

/**
 * @param {string} key A `test-weights.json` key
 * @returns {{ titlePath: () => string[] }}
 */
function testCase(key) {
  return { titlePath: () => ["", "chromium", ...key.split(" › ")] };
}

/**
 * Runs `preprocess` on `tests` as shard `current` of `total`.
 *
 * @param {ReturnType<typeof testCase>[]} tests The suite's tests
 * @param {{ current: number, total: number } | null} shard The shard
 * @param {string} [weights] The weights file, the recorded one by default
 * @returns {Promise<{ kept: ReturnType<typeof testCase>[], skippedSharding: boolean }>}
 */
async function preprocess(tests, shard, weights = RECORDED) {
  const excluded = new Set();
  let skippedSharding = false;
  await new WeightedShards({ weights }).preprocess({
    config: { shard, workers: 2 },
    suite: { allTests: () => tests },
    testRun: {
      skipSharding: () => {
        skippedSharding = true;
      },
      exclude: (/** @type {unknown} */ excludedTest) => {
        excluded.add(excludedTest);
      },
    },
  });
  return { kept: tests.filter((t) => !excluded.has(t)), skippedSharding };
}

await test("keeps every test and Playwright's sharding off a run without --shard, so the @smoke run is whole", async () => {
  const tests = Object.keys(WEIGHTS).map(testCase);
  const { kept, skippedSharding } = await preprocess(tests, null);
  assert.equal(kept.length, tests.length);
  assert.equal(skippedSharding, false);
});

await test("cuts the suite into contiguous shards that together hold every test once, an unweighted one included, so no journey is dropped, run twice or run after journeys it never followed", async () => {
  const tests = [...Object.keys(WEIGHTS), "new.spec.ts › feature › added"].map(
    testCase,
  );
  const shards = await Promise.all(
    [1, 2, 3, 4, 5].map((current) => preprocess(tests, { current, total: 5 })),
  );
  assert.ok(shards.every(({ skippedSharding }) => skippedSharding));
  assert.deepEqual(
    shards.flatMap(({ kept }) => kept),
    tests,
  );
});

/** Half the seconds of the heaviest recorded journey: how far a shard's load can sit from its share when a cut falls inside that journey. */
const HALF_HEAVIEST = Math.max(...Object.values(WEIGHTS)) / 2;

await test("splits by the weights rather than by count, so the slowest shard of the recorded suite is within half its heaviest journey of the mean", async () => {
  const tests = Object.keys(WEIGHTS).map(testCase);
  const total = 3;
  const loads = await Promise.all(
    Array.from({ length: total }, async (_, index) => {
      const { kept } = await preprocess(tests, { current: index + 1, total });
      return kept.reduce(
        (sum, t) => sum + WEIGHTS[t.titlePath().slice(2).join(" › ")],
        0,
      );
    }),
  );
  const mean = loads.reduce((sum, load) => sum + load, 0) / total;
  assert.ok(
    Math.max(...loads) <= mean + HALF_HEAVIEST,
    `loads ${loads.join(", ")} around a mean of ${mean}`,
  );
});

/**
 * The recorded seconds each of `total` shards takes, with
 * `DMS_E2E_FIRST_SHARD_EXTRA` set to `extra`.
 *
 * @param {number} total How many shards
 * @param {string} extra The variable's value
 * @returns {Promise<number[]>}
 */
async function loadsWith(total, extra) {
  process.env["DMS_E2E_FIRST_SHARD_EXTRA"] = extra;
  try {
    const tests = Object.keys(WEIGHTS).map(testCase);
    return await Promise.all(
      Array.from({ length: total }, async (_, index) => {
        const { kept } = await preprocess(tests, {
          current: index + 1,
          total,
        });
        return kept.reduce(
          (sum, t) => sum + WEIGHTS[t.titlePath().slice(2).join(" › ")],
          0,
        );
      }),
    );
  } finally {
    delete process.env["DMS_E2E_FIRST_SHARD_EXTRA"];
  }
}

await test("gives shard 1 fewer journeys by the seconds it spends after the suite on each of its two workers, so it ends with the others (catches a split that ignores DMS_E2E_FIRST_SHARD_EXTRA)", async () => {
  const loads = await loadsWith(3, "80");
  const ends = [loads[0] + 160, ...loads.slice(1)];
  const mean = ends.reduce((sum, end) => sum + end, 0) / ends.length;
  assert.ok(
    ends[0] <= mean + HALF_HEAVIEST,
    `ends ${ends.join(", ")} around a mean of ${mean}`,
  );
});

await test("leaves shard 1 no journey when its extra seconds fill its share, and splits the suite over the others as it would over one shard fewer (catches a split whose second shard absorbs the overflow)", async () => {
  const loads = await loadsWith(9, "400");
  assert.deepEqual(loads, [0, ...(await loadsWith(8, "0"))]);
});

await test("refuses a DMS_E2E_FIRST_SHARD_EXTRA that is not seconds, rather than a NaN split that runs no journey on any shard", async () => {
  await assert.rejects(loadsWith(3, "a minute"), /not a count of seconds/);
});

await test("splits by count, contiguous and complete, when the weights file does not exist (catches a reporter that throws on a missing file or sends every test to one shard)", async () => {
  const tests = Array.from({ length: 10 }, (_, index) =>
    testCase(`a.spec.ts › feature › test ${index}`),
  );
  const missing = fileURLToPath(
    new URL("./no-such-test-weights.json", import.meta.url),
  );
  const shards = await Promise.all(
    [1, 2, 3].map((current) =>
      preprocess(tests, { current, total: 3 }, missing),
    ),
  );
  assert.deepEqual(
    shards.flatMap(({ kept }) => kept),
    tests,
  );
  assert.deepEqual(
    shards.map(({ kept }) => kept.length).sort((left, right) => left - right),
    [3, 3, 4],
  );
});

await test("refuses reporter options without a weights path, rather than reading the recorded weights of another suite (catches a reporter that falls back to a default file)", () => {
  assert.throws(() => new WeightedShards({}), /reporter options is malformed/);
});
