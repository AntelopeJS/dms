import { randomUUID } from "node:crypto";
import { Logging } from "@antelopejs/interface-core/logging";
import type { MockupName, SentVia } from "../../mockup";
import { BrowserFailureSchema } from "../tool";
import type { ScreenShots } from "./document";

/** What an export holds: a PDF written to `mockups/<name>/export.pdf`, or the pictures of the pages. */
export interface PrintedExport {
  /** Page ids in print order. */
  screens: string[];
  /** Page ids the viewer did not draw in time, printed without a picture. */
  undrawn: string[];
  schema: boolean;
  /** For a customer file, the ids of the replies to the customer's comments not sent when the drawing started: the file may carry those alone. */
  replies?: string[];
  /** For a customer file, the number the history shows for the version drawn; absent when no version holds its spec. */
  version?: number;
}

/** What an export job ended with. */
export type FinishedJobView =
  | ({ status: "done" } & PrintedExport)
  | { status: "failed"; message: string };

/** What an export job's status answers: its progress, then its outcome. */
export type ExportJobView =
  | { status: "running"; drawn: number; total: number }
  | FinishedJobView;

/** What the work of an export ends with: what it holds, and the pictures the job keeps for the viewer to fetch, when it wrote no file. */
export interface ExportOutcome {
  printed: PrintedExport;
  shots?: ScreenShots;
  /** What the export does once the viewer saved the file it made, or published it for the staging: a customer file marks the version it drew sent that way. */
  onSaved?: (via: SentVia) => Promise<void>;
}

/** The work of one export: reports each screen drawn, and stops when `signal` aborts. */
export type ExportWork = (
  onDrawn: (drawn: number) => void,
  signal: AbortSignal,
) => Promise<ExportOutcome>;

/** A job started: its id, and its last view once it ends. */
export interface StartedJob {
  id: string;
  finished: Promise<FinishedJobView>;
}

interface Job extends StartedJob {
  view: ExportJobView;
  shots?: ScreenShots;
  onSaved?: (via: SentVia) => Promise<void>;
  /** Set once the viewer said it saved the file, so a second report does nothing more. */
  saved?: Promise<void>;
  abort: AbortController;
  /** For a job its caller polls, the ticks of {@link Ticker} since its status was last read. */
  unread?: number;
}

/** Calls `tick` at a steady pace until the function it answers is called. */
export type Ticker = (tick: () => void) => () => void;

const TICK_MS = 30_000;
/** How many ticks a polled job runs with no read of its status before it aborts: 5 minutes, room for a hidden tab that reads once a minute. */
const UNREAD_TICKS = 10;

/** Ticks every {@link TICK_MS}. A machine that slept fires one late tick on waking, so the tab that polls has the ticks left to read again. */
const everyHalfMinute: Ticker = (tick) => {
  const timer = setInterval(tick, TICK_MS);
  timer.unref();
  return () => clearInterval(timer);
};

/** Why a polled job nobody reads any more stops: the Studio that started it was left. */
export const UNREAD_JOB_REASON =
  "nobody read its progress for 5 minutes, so it stopped. Export again from the Studio.";

/**
 * The mockup exports running in this process, one job per mockup: each runs
 * outside the request that started it, and its view and its pictures stay
 * readable until the next export of that mockup replaces it. A job started
 * `polled` aborts once {@link UNREAD_TICKS} ticks of `ticker` passed with no
 * read of its status.
 */
export function createExportJobs(ticker: Ticker = everyHalfMinute) {
  const jobs = new Map<MockupName, Job>();

  function watchReads(
    name: MockupName,
    job: Omit<Job, "finished">,
  ): () => void {
    job.unread = 0;
    return ticker(() => {
      job.unread = (job.unread ?? 0) + 1;
      if (job.unread === UNREAD_TICKS) {
        Logging.Warn(
          `[DMS] mockup "${name}": the export stopped, since nobody read its progress for 5 minutes`,
        );
        job.abort.abort(new Error(UNREAD_JOB_REASON));
      }
    });
  }

  function start(
    name: MockupName,
    total: number,
    work: ExportWork,
    { polled = false }: { polled?: boolean } = {},
  ): StartedJob | undefined {
    if (jobs.get(name)?.view.status === "running") return undefined;
    const running: Omit<Job, "finished"> = {
      id: randomUUID(),
      view: { status: "running", drawn: 0, total },
      abort: new AbortController(),
    };
    const stopWatching = polled ? watchReads(name, running) : () => undefined;
    const finished = work((drawn) => {
      if (running.view.status === "running") {
        running.view = { ...running.view, drawn };
      }
    }, running.abort.signal)
      .then(
        ({ printed, shots, onSaved }): FinishedJobView => {
          running.shots = shots;
          running.onSaved = onSaved;
          return { status: "done", ...printed };
        },
        (error: unknown): FinishedJobView => ({
          status: "failed",
          message: `The export could not run: ${BrowserFailureSchema.parse(error)}`,
        }),
      )
      .then((last) => {
        stopWatching();
        running.view = last;
        return last;
      });
    const job: Job = Object.assign(running, { finished });
    jobs.set(name, job);
    return { id: job.id, finished };
  }

  return {
    /** Starts `work` as the export job of `name`, `polled` when its caller reads its status as it runs; undefined while one already runs. */
    start,
    /** The view of job `id` of `name`, which counts as a read of a polled job; undefined once another export replaced it. */
    status: (name: MockupName, id: string): ExportJobView | undefined => {
      const job = jobs.get(name);
      if (job?.id !== id) return undefined;
      if (job.unread !== undefined) job.unread = 0;
      return job.view;
    },
    /** Whether job `id` of `name` is done and wrote `export.pdf`; false for one that kept pictures instead, and once another export replaced it. */
    wrotePdf: (name: MockupName, id: string): boolean => {
      const job = jobs.get(name);
      return (
        job?.id === id && job.view.status === "done" && job.shots === undefined
      );
    },
    /** The PNG of page `page` that job `id` of `name` kept; undefined for a page it did not draw, before it is done, and once another export replaced it. */
    shot: (name: MockupName, id: string, page: string): Buffer | undefined => {
      const job = jobs.get(name);
      return job?.id === id ? job.shots?.get(page) : undefined;
    },
    /** Runs, once, what job `id` of `name` does once the viewer saved its file, or published it as `via` says; nothing before it is done, and once another export replaced it. */
    saved: (
      name: MockupName,
      id: string,
      via: SentVia = "customer-file",
    ): Promise<void> => {
      const job = jobs.get(name);
      if (job?.id !== id || job.view.status !== "done")
        return Promise.resolve();
      job.saved ??= job.onSaved?.(via) ?? Promise.resolve();
      return job.saved;
    },
    /** Aborts every running job and waits until each one ended, as the module stops. */
    async stop(): Promise<void> {
      const running = [...jobs.values()];
      jobs.clear();
      for (const job of running) job.abort.abort();
      await Promise.all(running.map((job) => job.finished));
    },
  };
}

/** The export jobs of this process, which the route and `mockup_export_pdf` share. */
export const exportJobs = createExportJobs();
