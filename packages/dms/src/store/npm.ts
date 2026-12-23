import {
  type PackageManagerOptions,
  runPackageManager,
} from "../utils/package-manager/index";
import { createSlots } from "../utils/slots/index";

/** An npm run takes about 90 MB, and past five at once a first listing answers no sooner. */
const NPM_RUNS_AT_ONCE = 5;
const NPM_WAIT_MS = 30_000;

const npmSlots = createSlots(
  {
    running: NPM_RUNS_AT_ONCE,
    waiting: Number.POSITIVE_INFINITY,
    waitMs: NPM_WAIT_MS,
  },
  () => new Error("npm had no free slot in time"),
);

/** When npm last answered a run: a registry that still answers is slow, not down. */
let answeredAt = Number.NEGATIVE_INFINITY;

async function takeTurn(signal: AbortSignal | undefined): Promise<void> {
  const waitingSince = performance.now();
  try {
    await npmSlots.take(true, signal);
  } catch (error) {
    if (signal?.aborted || answeredAt < waitingSince) throw error;
    await takeTurn(signal);
  }
}

/**
 * Runs npm for the backend, {@link NPM_RUNS_AT_ONCE} processes at once at
 * most, the others waiting their turn. `timeout` counts from the call, or from
 * npm's last answer to any run when that is later: a wait behind runs that
 * npm answers costs a run nothing, and runs asked together give up together
 * when the registry hangs. `signal` ends the run, or its wait.
 */
export async function runNpm(
  args: readonly string[],
  {
    cwd,
    timeout,
    signal,
  }: Pick<PackageManagerOptions, "cwd" | "timeout" | "signal">,
): Promise<string> {
  const askedAt = performance.now();
  await takeTurn(signal);
  try {
    const deadline = Math.max(askedAt, answeredAt) + timeout;
    const { stdout } = await runPackageManager("npm", args, {
      cwd,
      signal,
      timeout: Math.max(1, Math.ceil(deadline - performance.now())),
    });
    answeredAt = performance.now();
    return stdout;
  } finally {
    npmSlots.release();
  }
}
