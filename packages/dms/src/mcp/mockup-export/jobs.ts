import { randomUUID } from "node:crypto";
import type { MockupName } from "../../mockup";

/** What an export wrote to `mockups/<name>/export.pdf`. */
export interface PrintedExport {
  /** Page ids in print order. */
  screens: string[];
  /** Page ids the viewer did not draw in time, printed without a picture. */
  undrawn: string[];
  schema: boolean;
}

/** What an export job ended with. */
export type FinishedJobView =
  | ({ status: "done" } & PrintedExport)
  | { status: "failed"; message: string };

/** What an export job's status answers: its progress, then its outcome. */
export type ExportJobView =
  | { status: "running"; drawn: number; total: number }
  | FinishedJobView;

/** The work of one export: reports each screen drawn, stops when `signal` aborts, and writes the PDF. */
export type ExportWork = (
  onDrawn: (drawn: number) => void,
  signal: AbortSignal,
) => Promise<PrintedExport>;

/** A job started: its id, and its last view once it ends. */
export interface StartedJob {
  id: string;
  finished: Promise<FinishedJobView>;
}

interface Job extends StartedJob {
  view: ExportJobView;
  abort: AbortController;
}

/**
 * The mockup exports running in this process, one job per mockup: each runs
 * outside the request that started it, and its view stays readable until
 * the next export of that mockup replaces it.
 */
export function createExportJobs() {
  const jobs = new Map<MockupName, Job>();

  function start(
    name: MockupName,
    total: number,
    work: ExportWork,
  ): StartedJob | undefined {
    if (jobs.get(name)?.view.status === "running") return undefined;
    const running: Omit<Job, "finished"> = {
      id: randomUUID(),
      view: { status: "running", drawn: 0, total },
      abort: new AbortController(),
    };
    const finished = work((drawn) => {
      if (running.view.status === "running") {
        running.view = { ...running.view, drawn };
      }
    }, running.abort.signal)
      .then(
        (printed): FinishedJobView => ({ status: "done", ...printed }),
        (error: unknown): FinishedJobView => ({
          status: "failed",
          message: `The export could not run: ${error instanceof Error ? error.message : String(error)}`,
        }),
      )
      .then((last) => {
        running.view = last;
        return last;
      });
    const job: Job = Object.assign(running, { finished });
    jobs.set(name, job);
    return { id: job.id, finished };
  }

  return {
    /** Starts `work` as the export job of `name`; undefined while one already runs. */
    start,
    /** The view of job `id` of `name`; undefined once another export replaced it. */
    status: (name: MockupName, id: string): ExportJobView | undefined => {
      const job = jobs.get(name);
      return job?.id === id ? job.view : undefined;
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
