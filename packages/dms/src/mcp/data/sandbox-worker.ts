import { parentPort, workerData } from "node:worker_threads";
import {
  newQuickJSWASMModule,
  type QuickJSContext,
  type QuickJSHandle,
  type QuickJSRuntime,
  type QuickJSWASMModule,
  RELEASE_SYNC,
  shouldInterruptAfterDeadline,
} from "quickjs-emscripten";
import {
  COMPUTE_MEMORY_BYTES,
  COMPUTE_RESULT_CHARS,
  COMPUTE_STACK_BYTES,
} from "./constants";
import {
  NO_RESULT,
  RESULT_SIZE_ERROR,
  SANDBOX_WORKER_MARK,
  SCRIPT_ERROR_NAMES,
  type SandboxJob,
  type SandboxReply,
  type ScriptErrorName,
  TIME_LIMIT_ERROR,
} from "./sandbox-protocol";

const DATA_GLOBAL = "__dmsData";
const CODE_GLOBAL = "__dmsCode";

const SETUP = `(() => {
  "use strict";
  const data = JSON.parse(globalThis.${DATA_GLOBAL});
  delete globalThis.${DATA_GLOBAL};
  for (const name of Object.keys(data)) {
    if (name in globalThis || name === "datasets") {
      throw new TypeError("The dataset name " + name + " is a global of the sandbox: load it under another name.");
    }
  }
  globalThis.datasets = data;
  for (const name of Object.keys(data)) globalThis[name] = data[name];
})()`;

const RUN = `(() => {
  "use strict";
  const stringify = JSON.stringify;
  const code = globalThis.${CODE_GLOBAL};
  delete globalThis.${CODE_GLOBAL};
  const AsyncFunction = (async () => {}).constructor;
  const script = new AsyncFunction(code);
  return script().then((value) =>
    value === undefined
      ? stringify({ ok: false, error: ${JSON.stringify(NO_RESULT)} })
      : stringify({ ok: true, value }),
  );
})()`;

const MEMORY_LIMIT_ERROR = `The script used more than ${COMPUTE_MEMORY_BYTES / 1024 / 1024} MB: compute less, or load fewer rows.`;
const PENDING_ERROR =
  "The script awaited something that never settles: compute synchronously.";

function readString(vm: QuickJSContext, handle: QuickJSHandle) {
  return vm.typeof(handle) === "string" ? vm.getString(handle) : undefined;
}

function stringProp(vm: QuickJSContext, handle: QuickJSHandle, key: string) {
  const prop = vm.getProp(handle, key);
  try {
    return readString(vm, prop);
  } finally {
    prop.dispose();
  }
}

/** What a failure says, and the name it threw under unless it is the DMS's own text for a limit. */
interface DescribedError {
  text: string;
  thrown?: ScriptErrorName;
}

function scriptErrorName(name: string | undefined): ScriptErrorName {
  return SCRIPT_ERROR_NAMES.find((known) => known === name) ?? "Error";
}

function describeError(
  vm: QuickJSContext,
  handle: QuickJSHandle,
  deadline: number,
): DescribedError {
  const message = stringProp(vm, handle, "message") ?? readString(vm, handle);
  if (Date.now() >= deadline && message === "interrupted") {
    return { text: TIME_LIMIT_ERROR };
  }
  if (message === "out of memory") return { text: MEMORY_LIMIT_ERROR };
  const name = stringProp(vm, handle, "name");
  const text = message ?? "The script failed.";
  return {
    text: name === undefined ? text : `${name}: ${text}`,
    thrown: scriptErrorName(name),
  };
}

/**
 * The failure a handle holds. `ranScript` marks one raised while the script
 * ran, which then names what it threw: its message may quote a dataset value.
 */
function fail(
  vm: QuickJSContext,
  handle: QuickJSHandle,
  deadline: number,
  ranScript: boolean,
): SandboxReply {
  try {
    const { text, thrown } = describeError(vm, handle, deadline);
    return ranScript && thrown !== undefined
      ? { error: text, thrown }
      : { error: text };
  } finally {
    handle.dispose();
  }
}

function readEnvelope(vm: QuickJSContext, handle: QuickJSHandle): SandboxReply {
  const length = vm.getProp(handle, "length");
  const tooLong = vm.getNumber(length) > COMPUTE_RESULT_CHARS * 2;
  length.dispose();
  if (tooLong) return { error: RESULT_SIZE_ERROR };
  const text = readString(vm, handle);
  return text === undefined ? { error: NO_RESULT } : { envelope: text };
}

function settle(
  runtime: QuickJSRuntime,
  vm: QuickJSContext,
  promise: QuickJSHandle,
  deadline: number,
): SandboxReply {
  const jobs = runtime.executePendingJobs();
  if (jobs.error !== undefined) return fail(vm, jobs.error, deadline, true);
  const state = vm.getPromiseState(promise);
  if (state.type === "pending") return { error: PENDING_ERROR };
  if (state.type === "rejected") return fail(vm, state.error, deadline, true);
  try {
    return readEnvelope(vm, state.value);
  } finally {
    state.value.dispose();
  }
}

function setGlobal(vm: QuickJSContext, name: string, value: string): void {
  const handle = vm.newString(value);
  vm.setProp(vm.global, name, handle);
  handle.dispose();
}

function dataText(datasets: Array<[string, string]>): string {
  const members = datasets.map(
    ([name, json]) => `${JSON.stringify(name)}:${json}`,
  );
  return `{${members.join(",")}}`;
}

function evaluate(
  runtime: QuickJSRuntime,
  vm: QuickJSContext,
  job: SandboxJob,
): SandboxReply {
  setGlobal(vm, DATA_GLOBAL, dataText(job.datasets));
  const setup = vm.evalCode(SETUP);
  if (setup.error !== undefined) {
    return fail(vm, setup.error, job.deadline, false);
  }
  setup.value.dispose();
  setGlobal(vm, CODE_GLOBAL, job.code);
  const run = vm.evalCode(RUN);
  if (run.error !== undefined) return fail(vm, run.error, job.deadline, false);
  try {
    return settle(runtime, vm, run.value, job.deadline);
  } finally {
    run.value.dispose();
  }
}

function runJob(quickJs: QuickJSWASMModule, job: SandboxJob): SandboxReply {
  const runtime = quickJs.newRuntime();
  runtime.setMemoryLimit(COMPUTE_MEMORY_BYTES);
  runtime.setMaxStackSize(COMPUTE_STACK_BYTES);
  runtime.setInterruptHandler(shouldInterruptAfterDeadline(job.deadline));
  const vm = runtime.newContext();
  try {
    return evaluate(runtime, vm, job);
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    return { error: `The sandbox failed: ${reason}` };
  } finally {
    vm.dispose();
    runtime.dispose();
  }
}

const port = parentPort;
if (port !== null && workerData === SANDBOX_WORKER_MARK) {
  const quickJs = newQuickJSWASMModule(RELEASE_SYNC);
  port.on("message", (job: SandboxJob) => {
    void quickJs.then(
      (module) => port.postMessage(runJob(module, job)),
      (err: unknown) =>
        port.postMessage({
          error: `The sandbox failed: ${err instanceof Error ? err.message : String(err)}`,
        }),
    );
  });
}
