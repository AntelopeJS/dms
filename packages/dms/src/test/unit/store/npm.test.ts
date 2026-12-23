import { tmpdir } from "node:os";
import { expect } from "chai";
import { runNpm } from "../../../store";
import { itOnPosix } from "../../helpers/posix";
import { recordNpm, type RecordingNpm } from "../../helpers/recording-npm";

const NPM_RUNS_AT_ONCE = 5;
const TIMEOUT_MS = 2000;
const SLOW_MS = 1000;
const PACKAGES = Array.from(
  { length: NPM_RUNS_AT_ONCE + 2 },
  (_, index) => `@acme/turn-${index}`,
);

const viewAll = () =>
  Promise.allSettled(
    PACKAGES.map((name) =>
      runNpm(["view", name, "version"], { cwd: tmpdir(), timeout: TIMEOUT_MS }),
    ),
  );

const countOf = (
  outcomes: PromiseSettledResult<string>[],
  status: "fulfilled" | "rejected",
) => outcomes.filter((outcome) => outcome.status === status).length;

describe("[unit] store/npm — the timeout of a run that waited for its turn", () => {
  let npm: RecordingNpm;

  beforeEach(async () => {
    npm = await recordNpm();
  });

  afterEach(() => npm.restore());

  it("leaves a run its whole time after a wait behind runs that npm answered (fails when the wait counts, so a slow registry loses the last answers)", async () => {
    await npm.answer(
      Object.fromEntries(PACKAGES.map((name) => [name, "1.0.0"])),
      SLOW_MS,
    );

    expect(countOf(await viewAll(), "fulfilled")).to.equal(PACKAGES.length);
  });

  itOnPosix(
    "gives every run up together when npm answers none (fails when the runs that waited start a time of their own, so a dead registry doubles the wait)",
    async () => {
      await npm.answer({}, 4 * TIMEOUT_MS);
      const started = performance.now();

      expect(countOf(await viewAll(), "rejected")).to.equal(PACKAGES.length);
      expect(performance.now() - started).to.be.lessThan(1.5 * TIMEOUT_MS);
    },
  );
});
