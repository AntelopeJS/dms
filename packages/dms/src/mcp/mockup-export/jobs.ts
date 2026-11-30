import { randomUUID } from "node:crypto";
import type { MockupName } from "../../mockup";

/** What an export printed: the PDF, and what the tool answers about it. */
export interface PrintedExport {
  pdf: Buffer;
  /** Page ids in print order. */
  screens: string[];
  /** Page ids the viewer did not draw in time, printed without a picture. */
  undrawn: string[];
  schema: boolean;
}

/** What an export job's status answers: its progress, then its outcome. */
export type ExportJobView =
  | { status: "running"; drawn: number; total: number }
  | ({ status: "done" } & Omit<PrintedExport, "pdf">)
  | { status: "failed"; message: string };

/** The work of one export: reports each screen drawn, stops when `signal` aborts, and answers the PDF. */
export type ExportWork = (
  onDrawn: (drawn: number) => void,
  signal: AbortSignal,
) => Promise<PrintedExport>;

/** A job started: its id, and its last view once it ends. */
export interface StartedJob {
  id: string;
  finished: Promise<Exclude<ExportJobView, { status: "running" }>>;
}

interface Job {
  id: string;
  view: ExportJobView;
  pdf?: Buffer;
  abort: AbortController;
}

/**
 * The mockup exports running in this process, one job per mockup: each runs
 * outside the request that started it, and keeps its PDF until the next
 * export of that mockup replaces it.
 */
export function createExportJobs() {
  const jobs = new Map<MockupName, Job>();

  function start(
    name: MockupName,
    total: number,
    work: ExportWork,
  ): StartedJob | undefined {
    if (jobs.get(name)?.view.status === "running") return undefined;
    const job: Job = {
      id: randomUUID(),
      view: { status: "running", drawn: 0, total },
      abort: new AbortController(),
    };
    jobs.set(name, job);
    const finished = work((drawn) => {
      if (job.view.status === "running") job.view = { ...job.view, drawn };
    }, job.abort.signal).then(
      ({ pdf, ...printed }) => {
        job.pdf = pdf;
        job.view = { status: "done", ...printed };
        return job.view;
      },
      (error: unknown) => {
        job.view = {
          status: "failed",
          message: `The export could not run: ${error instanceof Error ? error.message : String(error)}`,
        };
        return job.view;
      },
    );
    return { id: job.id, finished };
  }

  function find(name: MockupName, id: string): Job | undefined {
    const job = jobs.get(name);
    return job?.id === id ? job : undefined;
  }

  return {
    /** Starts `work` as the export job of `name`; undefined while one already runs. */
    start,
    /** The view of job `id` of `name`; undefined once another export replaced it. */
    status: (name: MockupName, id: string): ExportJobView | undefined =>
      find(name, id)?.view,
    /** The PDF job `id` of `name` printed; undefined until it is done. */
    pdf: (name: MockupName, id: string): Buffer | undefined =>
      find(name, id)?.pdf,
    /** Aborts every running job, as the module stops. */
    stop(): void {
      for (const job of jobs.values()) job.abort.abort();
      jobs.clear();
    },
  };
}

/** The export jobs of this process, which the route and `mockup_export_pdf` share. */
export const exportJobs = createExportJobs();
