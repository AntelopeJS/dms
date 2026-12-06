import { join } from "node:path";
import { Worker } from "node:worker_threads";
import { z } from "zod";
import type { JsonValue } from "@antelopejs/interface-dms/json";
import { JsonValueSchema } from "../json";
import {
  COMPUTE_BUSY_MESSAGE,
  COMPUTE_QUEUE_LIMIT,
  COMPUTE_QUEUE_WAIT_MS,
  COMPUTE_RESULT_CHARS,
  COMPUTE_TERMINATE_GRACE_MS,
  COMPUTE_TIMEOUT_MS,
  COMPUTE_WORKER_IDLE_MS,
  COMPUTE_WORKERS,
} from "./constants";
import { DataRefusal } from "./refusal";
import { createSlots } from "./slots";
import {
  NO_RESULT,
  RESULT_SIZE_ERROR,
  SANDBOX_WORKER_MARK,
  type SandboxJob,
  type SandboxReply,
  type ScriptErrorName,
  TIME_LIMIT_ERROR,
} from "./sandbox-protocol";

/**
 * What a script run gives back: its JSON result, or why it has none. A failure
 * carries `thrown`, the name of what the script threw, when its message may
 * quote a dataset value, a failure the script forged in the sandbox's answer
 * included; every other failure's text is the DMS's own.
 */
export type SandboxOutcome =
  | { ok: true; value: JsonValue }
  | { ok: false; error: string; thrown?: ScriptErrorName };

const WORKER_FILE = join(__dirname, "sandbox-worker.js");
const HTTP_SERVICE_UNAVAILABLE = 503;
const STOPPED_ERROR = "The sandbox stopped before the script finished.";

const EnvelopeSchema = z.discriminatedUnion("ok", [
  z.object({ ok: z.literal(true), value: JsonValueSchema }),
  z.object({ ok: z.literal(false), error: z.string() }),
]);

function sandboxFailure(reason: string): SandboxOutcome {
  return { ok: false, error: `The sandbox failed: ${reason}` };
}

type Envelope = z.infer<typeof EnvelopeSchema>;

function envelopeOf(text: string): Envelope | undefined {
  try {
    return EnvelopeSchema.safeParse(JSON.parse(text)).data;
  } catch {
    return undefined;
  }
}

function outcomeOf(reply: SandboxReply): SandboxOutcome {
  if ("error" in reply) {
    return reply.thrown === undefined
      ? { ok: false, error: reply.error }
      : { ok: false, error: reply.error, thrown: reply.thrown };
  }
  const envelope = envelopeOf(reply.envelope);
  if (envelope === undefined) {
    return sandboxFailure("its answer is not readable.");
  }
  if (!envelope.ok) {
    return envelope.error === NO_RESULT
      ? envelope
      : { ...envelope, thrown: "Error" };
  }
  return JSON.stringify(envelope.value).length > COMPUTE_RESULT_CHARS
    ? { ok: false, error: RESULT_SIZE_ERROR }
    : envelope;
}

function stop(worker: Worker): void {
  worker.terminate().then(
    () => undefined,
    () => undefined,
  );
}

interface IdleWorker {
  worker: Worker;
  retire: NodeJS.Timeout;
}

let idle: IdleWorker | undefined;
const slots = createSlots(
  {
    running: COMPUTE_WORKERS,
    waiting: COMPUTE_QUEUE_LIMIT,
    waitMs: COMPUTE_QUEUE_WAIT_MS,
  },
  () =>
    new DataRefusal(
      HTTP_SERVICE_UNAVAILABLE,
      "compute_busy",
      COMPUTE_BUSY_MESSAGE,
    ),
);

function spawnWorker(): Worker {
  const worker = new Worker(WORKER_FILE, { workerData: SANDBOX_WORKER_MARK });
  worker.unref();
  return worker;
}

function takeWorker(): Worker {
  const warm = idle;
  if (warm === undefined) return spawnWorker();
  idle = undefined;
  clearTimeout(warm.retire);
  return warm.worker;
}

function keepWarm(worker: Worker): void {
  if (idle !== undefined) {
    stop(worker);
    return;
  }
  const retire = setTimeout(() => {
    if (idle?.worker === worker) idle = undefined;
    stop(worker);
  }, COMPUTE_WORKER_IDLE_MS).unref();
  idle = { worker, retire };
}

function runOn(worker: Worker, job: SandboxJob): Promise<SandboxOutcome> {
  return new Promise((resolve) => {
    const finish = (outcome: SandboxOutcome, reusable: boolean) => {
      clearTimeout(timer);
      worker.off("message", onMessage);
      worker.off("error", onError);
      worker.off("exit", onExit);
      if (reusable) keepWarm(worker);
      else stop(worker);
      resolve(outcome);
    };
    const onMessage = (reply: SandboxReply) => finish(outcomeOf(reply), true);
    const onError = (error: Error) =>
      finish(sandboxFailure(error.message), false);
    const onExit = () => finish({ ok: false, error: STOPPED_ERROR }, false);
    const timer = setTimeout(
      () => finish({ ok: false, error: TIME_LIMIT_ERROR }, false),
      job.deadline - Date.now() + COMPUTE_TERMINATE_GRACE_MS,
    );
    worker.on("message", onMessage);
    worker.on("error", onError);
    worker.on("exit", onExit);
    worker.postMessage(job);
  });
}

/**
 * Runs `code`, the body of an async function, over a fresh copy of the
 * datasets in a QuickJS interpreter on a thread of its own, so the process
 * keeps answering while it runs: a new runtime and context per run, with no
 * host function, module loader, timer or I/O, under the time, memory and stack
 * limits. `datasets` maps each name to its rows as one JSON array. Every
 * dataset is a global array under its name, and `datasets` maps the names to
 * them. At most {@link COMPUTE_WORKERS} scripts run at once, and at most
 * {@link COMPUTE_QUEUE_LIMIT} further calls wait their turn, each for at most
 * {@link COMPUTE_QUEUE_WAIT_MS}. The time limit counts from the run's start, reading the
 * datasets included; past it, the host stops the thread. The function's return value
 * comes back as JSON.
 *
 * @throws DataRefusal 503 `compute_busy` when the queue is full or the wait
 * ran out
 */
export async function runDataScript(
  datasets: ReadonlyMap<string, string>,
  code: string,
): Promise<SandboxOutcome> {
  await slots.take();
  try {
    return await runOn(takeWorker(), {
      datasets: [...datasets],
      code,
      deadline: Date.now() + COMPUTE_TIMEOUT_MS,
    });
  } catch (err) {
    return sandboxFailure(err instanceof Error ? err.message : String(err));
  } finally {
    slots.release();
  }
}
