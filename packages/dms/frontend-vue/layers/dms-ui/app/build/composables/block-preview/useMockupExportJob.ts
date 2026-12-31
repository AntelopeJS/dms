import { promiseTimeout } from "@vueuse/core";
import { onScopeDispose, ref } from "vue";

/** What starting an export answers: the job to poll, or why the export is refused. */
export type ExportStartAnswer =
  { ok: true; id: string } | { ok: false; message: string };

/** The pages an export drew, by id: `undrawn` are those of `screens` it has no picture of. */
export interface DrawnPages {
  screens: string[];
  undrawn: string[];
}

/** What an export's job answers: its progress, then its outcome. */
export type ExportJobView =
  | { status: "running"; drawn: number; total: number }
  | ({
      status: "done";
      replies?: string[];
      version?: number;
    } & Partial<DrawnPages>)
  | { status: "failed"; message: string };

/** How far the export is: the pages drawn out of all of them. */
export interface ExportProgress {
  drawn: number;
  total: number;
}

const POLL_MS = 1000;

interface ExportJobOptions {
  /** Reads the job at `url`, with the user's session. */
  status: (url: string) => Promise<ExportJobView>;
  /** Called when the backend refused the export or its job failed, with the reason it gave. */
  onRefused: (message: string) => void;
  /** Called when a request failed: the browser could not reach the backend, or the job is gone. */
  onFailure: (error: Error) => void;
  /** Waits between two reads of the job's progress. */
  wait?: (ms: number) => Promise<void>;
}

export interface FinishedExport extends Partial<DrawnPages> {
  /** The URL of its job. */
  url: string;
  /** For a customer file, the replies not sent when its drawing started, by id: the file may carry those alone. */
  replies?: string[];
  /** For a customer file, the number the history shows for the version drawn. */
  version?: number;
  /** Whether the viewer was left since. */
  isLeft: () => boolean;
}

/** One export to run. */
interface ExportRun {
  start: () => Promise<ExportStartAnswer>;
  /** The URL of the job `id`. */
  urlOf: (id: string) => string;
  /** Takes what the job made, once it is done. */
  finish: (made: FinishedExport) => Promise<void>;
}

/**
 * An export the backend runs as a job: starts it, reads its progress until it
 * ends, then takes what it made. One runs at a time, and leaving the viewer
 * stops reading it.
 */
export function useMockupExportJob(options: ExportJobOptions) {
  const isExporting = ref(false);
  const progress = ref<ExportProgress>();
  const wait = options.wait ?? promiseTimeout;
  let isDisposed = false;
  onScopeDispose(() => {
    isDisposed = true;
  });

  async function finished(jobUrl: string): Promise<ExportJobView | undefined> {
    for (;;) {
      const view = await options.status(jobUrl);
      if (isDisposed) return undefined;
      if (view.status !== "running") return view;
      progress.value = { drawn: view.drawn, total: view.total };
      await wait(POLL_MS);
      if (isDisposed) return undefined;
    }
  }

  async function runJob({ start, urlOf, finish }: ExportRun): Promise<void> {
    const started = await start();
    if (!started.ok) {
      options.onRefused(started.message);
      return;
    }
    const jobUrl = urlOf(started.id);
    const outcome = await finished(jobUrl);
    if (outcome?.status === "failed") options.onRefused(outcome.message);
    if (outcome?.status === "done") {
      const { screens, undrawn, replies, version } = outcome;
      await finish({
        url: jobUrl,
        screens,
        undrawn,
        replies,
        version,
        isLeft: () => isDisposed,
      });
    }
  }

  async function run(job: ExportRun): Promise<void> {
    if (isExporting.value) return;
    isExporting.value = true;
    try {
      await runJob(job);
    } catch (error) {
      options.onFailure(
        error instanceof Error ? error : new Error(String(error)),
      );
    } finally {
      isExporting.value = false;
      progress.value = undefined;
    }
  }

  return { isExporting, progress, run };
}
