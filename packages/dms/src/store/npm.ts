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

/**
 * Runs npm for the store, {@link NPM_RUNS_AT_ONCE} processes at once at most,
 * the others waiting their turn. `timeout` counts from the call, so lookups
 * asked together give up together when the registry hangs.
 */
export async function runNpm(
  args: readonly string[],
  { cwd, timeout }: Pick<PackageManagerOptions, "cwd" | "timeout">,
): Promise<string> {
  const deadline = performance.now() + timeout;
  await npmSlots.take();
  try {
    const { stdout } = await runPackageManager("npm", args, {
      cwd,
      timeout: Math.max(1, Math.ceil(deadline - performance.now())),
    });
    return stdout;
  } finally {
    npmSlots.release();
  }
}
