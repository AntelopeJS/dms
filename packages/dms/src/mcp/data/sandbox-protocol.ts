import { COMPUTE_RESULT_CHARS, COMPUTE_TIMEOUT_MS } from "./constants";

/** What the host hands a sandbox thread as its `workerData`, so the thread knows it is one. */
export const SANDBOX_WORKER_MARK = "dms-data-sandbox";

/** One run the host hands a sandbox thread: the datasets as JSON arrays, the script, and when it must stop. */
export interface SandboxJob {
  datasets: Array<[string, string]>;
  code: string;
  deadline: number;
}

/** What a sandbox thread answers: the script's envelope as JSON text, or why it has none. */
export type SandboxReply = { envelope: string } | { error: string };

/** The error a script that returns nothing fails with. */
export const NO_RESULT =
  "The script returned nothing: end it with `return <value>`.";

/** The error a script that outruns the time limit fails with. */
export const TIME_LIMIT_ERROR = `The script ran longer than ${COMPUTE_TIMEOUT_MS / 1000} s: compute less, or load fewer rows.`;

/** The error a script whose result is too long fails with. */
export const RESULT_SIZE_ERROR = `The result is longer than ${COMPUTE_RESULT_CHARS} characters of JSON: aggregate further and return only what the answer needs.`;
