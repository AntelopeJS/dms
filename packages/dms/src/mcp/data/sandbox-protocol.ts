import { COMPUTE_RESULT_CHARS, COMPUTE_TIMEOUT_MS } from "./constants";

/** What the host hands a sandbox thread as its `workerData`, so the thread knows it is one. */
export const SANDBOX_WORKER_MARK = "dms-data-sandbox";

/** One run the host hands a sandbox thread: the datasets as JSON arrays, the script, and when it must stop. */
export interface SandboxJob {
  datasets: Array<[string, string]>;
  code: string;
  deadline: number;
  /** Stop once the script is compiled, before any dataset is set up. */
  compileOnly?: boolean;
}

/**
 * Where a script failed: `compile` when it failed while the sandbox compiled
 * it, before any dataset reaches the sandbox, so the code alone decides it, as
 * for a script that does not compile; `run` for every failure after, which the
 * datasets can decide.
 */
export type SandboxStage = "compile" | "run";

/** What a sandbox thread answers: the script's envelope as JSON text, or why it has none and where it failed. */
export type SandboxReply =
  | { envelope: string }
  | { error: string; stage: SandboxStage };

/** The error a script that returns nothing fails with. */
export const NO_RESULT =
  "The script returned nothing: end it with `return <value>`.";

/** The error a script that outruns the time limit fails with. */
export const TIME_LIMIT_ERROR = `The script ran longer than ${COMPUTE_TIMEOUT_MS / 1000} s: compute less, or load fewer rows.`;

/** The error a script whose result is too long fails with. */
export const RESULT_SIZE_ERROR = `The result is longer than ${COMPUTE_RESULT_CHARS} characters of JSON: aggregate further and return only what the answer needs.`;
