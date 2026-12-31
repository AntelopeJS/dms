import type { Ref } from "vue";
import { mockupEndpoint } from "../../utils/mockup";
import {
  type ExportJobView,
  type ExportProgress,
  type ExportStartAnswer,
  useMockupExportJob,
} from "./useMockupExportJob";

/** The options the viewer exports with: every page, its open annotations, the data model, and the tenant on screen in SaaS mode. */
export interface MockupPdfOptions {
  annotations: true;
  includeSchema: true;
  saasTenant?: string;
}

/** What `POST /api/mockup/:name/export` answers: the job to poll, or why the export is refused. */
export type PdfStartAnswer = ExportStartAnswer;

/** What `GET /api/mockup/:name/export/:id` answers: the job's progress, then its outcome. */
export type PdfJobView = ExportJobView;

/** The export routes, called with the user's session (`$authFetch`). */
export interface PdfFetch {
  start: (url: string, body: MockupPdfOptions) => Promise<PdfStartAnswer>;
  status: (url: string) => Promise<PdfJobView>;
  /** Fetches the file at `url` and saves it under `filename`, as the browser downloads it. */
  download: (url: string, filename: string) => Promise<void>;
}

/** How far the export is: the pages drawn out of all of them. */
export type PdfProgress = ExportProgress;

interface PdfExportOptions {
  name: string;
  /** The tenant the pages are drawn as in SaaS mode; none in single-tenant mode. */
  tenant: Readonly<Ref<string | undefined>>;
  fetch: PdfFetch;
  /** Called when the backend refused the export or its job failed, with the reason it gave. */
  onRefused: (message: string) => void;
  /** Called when a request failed: the browser could not reach the backend, or the job is gone. */
  onFailure: (error: Error) => void;
  /** Called once, after the PDF was downloaded, with the ids of the pages it has no picture of; never for a refusal or a failure. */
  onDone: (undrawn: readonly string[]) => void;
  /** Waits between two reads of the job's progress. */
  wait?: (ms: number) => Promise<void>;
}

/**
 * The viewer's Export PDF button: starts the backend's export job, as
 * `mockup_export_pdf` prints, reads its progress until it ends, then saves
 * the PDF it printed. One export runs at a time, and leaving the viewer
 * stops reading it.
 */
export function useMockupPdfExport(options: PdfExportOptions) {
  const { name, tenant, fetch, onDone } = options;
  const job = useMockupExportJob({ ...options, status: fetch.status });
  return {
    isExporting: job.isExporting,
    progress: job.progress,
    run: () =>
      job.run({
        start: () =>
          fetch.start(mockupEndpoint(name, "/export"), {
            annotations: true,
            includeSchema: true,
            ...(tenant.value !== undefined && { saasTenant: tenant.value }),
          }),
        urlOf: (id) =>
          mockupEndpoint(name, `/export/${encodeURIComponent(id)}`),
        finish: async ({ url, undrawn = [] }) => {
          await fetch.download(`${url}/pdf`, `${name}.pdf`);
          onDone(undrawn);
        },
      }),
  };
}
