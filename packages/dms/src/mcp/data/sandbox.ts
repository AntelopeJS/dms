import { join } from "node:path";
import { Worker } from "node:worker_threads";
import { z } from "zod";
import type { JsonValue } from "@antelopejs/interface-dms/json";
import { createSlots, type Slots } from "../../utils/slots/index";
import { JsonValueSchema } from "../json";
import {
  COMPUTE_BUSY_MESSAGE,
  COMPUTE_QUEUE_LIMIT,
  COMPUTE_QUEUE_WAIT_MS,
  COMPUTE_RESULT_CHARS,
  COMPUTE_TERMINATE_GRACE_MS,
  COMPUTE_TIMEOUT_MS,
  COMPUTE_WORKER_IDLE_MS,
  COMPILE_WORKERS,
  COMPUTE_WORKERS,
} from "./constants";
import { DataRefusal } from "./refusal";
import {
  RESULT_SIZE_ERROR,
  SANDBOX_WORKER_MARK,
  type SandboxJob,
  type SandboxReply,
  type SandboxStage,
  TIME_LIMIT_ERROR,
} from "./sandbox-protocol";

/**
 * What a script run gives back: its JSON result, or why it has none and the
 * {@link SandboxStage} it failed at. Only a `compile` failure is decided by
 * the script's code alone.
 */
export type SandboxOutcome =
  | { ok: true; value: JsonValue }
  | { ok: false; error: string; stage: SandboxStage };

const WORKER_FILE = join(__dirname, "sandbox-worker.js");
const HTTP_SERVICE_UNAVAILABLE = 503;
const STOPPED_ERROR = "The sandbox stopped before the script finished.";

const EnvelopeSchema = z.discriminatedUnion("ok", [
  z.object({ ok: z.literal(true), value: JsonValueSchema }),
  z.object({ ok: z.literal(false), error: z.string() }),
]);

function runFailure(error: string): SandboxOutcome {
  return { ok: false, error, stage: "run" };
}

function sandboxFailure(reason: string): SandboxOutcome {
  return runFailure(`The sandbox failed: ${reason}`);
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
  if ("error" in reply) return { ok: false, ...reply };
  const envelope = envelopeOf(reply.envelope);
  if (envelope === undefined) {
    return sandboxFailure("its answer is not readable.");
  }
  if (!envelope.ok) return runFailure(envelope.error);
  return JSON.stringify(envelope.value).length > COMPUTE_RESULT_CHARS
    ? runFailure(RESULT_SIZE_ERROR)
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

/** A group of sandbox threads that share a gate and keep one thread warm. */
interface Lane {
  slots: Slots;
  idle?: IdleWorker;
}

function busyRefusal(): DataRefusal {
  return new DataRefusal(
    HTTP_SERVICE_UNAVAILABLE,
    "compute_busy",
    COMPUTE_BUSY_MESSAGE,
  );
}

const runLane: Lane = {
  slots: createSlots(
    {
      running: COMPUTE_WORKERS,
      waiting: COMPUTE_QUEUE_LIMIT,
      waitMs: COMPUTE_QUEUE_WAIT_MS,
    },
    busyRefusal,
  ),
};
const compileLane: Lane = {
  slots: createSlots(
    { running: COMPILE_WORKERS, waiting: 0, waitMs: 0 },
    busyRefusal,
  ),
};

function spawnWorker(): Worker {
  const worker = new Worker(WORKER_FILE, { workerData: SANDBOX_WORKER_MARK });
  worker.unref();
  return worker;
}

function takeWorker(lane: Lane): Worker {
  const warm = lane.idle;
  if (warm === undefined) return spawnWorker();
  lane.idle = undefined;
  clearTimeout(warm.retire);
  return warm.worker;
}

function keepWarm(lane: Lane, worker: Worker): void {
  if (lane.idle !== undefined) {
    stop(worker);
    return;
  }
  const retire = setTimeout(() => {
    if (lane.idle?.worker === worker) lane.idle = undefined;
    stop(worker);
  }, COMPUTE_WORKER_IDLE_MS).unref();
  lane.idle = { worker, retire };
}

function runOn(
  lane: Lane,
  worker: Worker,
  job: SandboxJob,
): Promise<SandboxOutcome> {
  return new Promise((resolve) => {
    const finish = (outcome: SandboxOutcome, reusable: boolean) => {
      clearTimeout(timer);
      worker.off("message", onMessage);
      worker.off("error", onError);
      worker.off("exit", onExit);
      if (reusable) keepWarm(lane, worker);
      else stop(worker);
      resolve(outcome);
    };
    const onMessage = (reply: SandboxReply) => finish(outcomeOf(reply), true);
    const onError = (error: Error) =>
      finish(sandboxFailure(error.message), false);
    const onExit = () => finish(runFailure(STOPPED_ERROR), false);
    const timer = setTimeout(
      () => finish(runFailure(TIME_LIMIT_ERROR), false),
      job.deadline - Date.now() + COMPUTE_TERMINATE_GRACE_MS,
    );
    worker.on("message", onMessage);
    worker.on("error", onError);
    worker.on("exit", onExit);
    worker.postMessage(job);
  });
}

async function runInLane(
  lane: Lane,
  job: Omit<SandboxJob, "deadline">,
  wait: boolean,
  deadline?: number,
): Promise<SandboxOutcome> {
  await lane.slots.take(wait);
  try {
    return await runOn(lane, takeWorker(lane), {
      ...job,
      deadline: deadline ?? Date.now() + COMPUTE_TIMEOUT_MS,
    });
  } catch (err) {
    return sandboxFailure(err instanceof Error ? err.message : String(err));
  } finally {
    lane.slots.release();
  }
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
 * @param wait Whether the call queues for a sandbox thread. A caller that
 * answers what it is told of a busy sandbox to nobody who may learn how long
 * other scripts ran passes `false`: it is then refused at once, never after a
 * wait that measures them.
 * @param deadline When the run must stop, as a `Date.now()` time; the limit
 * counted from the run's start when omitted.
 * @throws DataRefusal 503 `compute_busy` when the queue is full, the wait ran
 * out or the call does not wait and every thread is busy
 */
export async function runDataScript(
  datasets: ReadonlyMap<string, string>,
  code: string,
  wait = true,
  deadline?: number,
): Promise<SandboxOutcome> {
  return runInLane(runLane, { datasets: [...datasets], code }, wait, deadline);
}

/**
 * Compiles `code` on a thread that only compiles, before any dataset reaches
 * a sandbox, so what the code alone decides is answered whether or not the
 * threads that run scripts are busy. Succeeds with a `null` value when it
 * compiles. Never waits: a call is refused when {@link COMPILE_WORKERS}
 * compiles already run.
 *
 * @param deadline When the compile must stop, as a `Date.now()` time.
 * @throws DataRefusal 503 `compute_busy` when every compile thread is busy
 */
export async function compileDataScript(
  code: string,
  deadline?: number,
): Promise<SandboxOutcome> {
  return runInLane(
    compileLane,
    { datasets: [], code, compileOnly: true },
    false,
    deadline,
  );
}
