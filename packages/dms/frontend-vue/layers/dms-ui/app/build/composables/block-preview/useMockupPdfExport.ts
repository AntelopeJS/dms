import { onScopeDispose, ref, type Ref } from "vue";
import { mockupEndpoint } from "../../utils/mockup";

/** The options the viewer exports with: every page, its open annotations, the data model, and the tenant on screen in SaaS mode. */
export interface MockupPdfOptions {
  annotations: true;
  includeSchema: true;
  saasTenant?: string;
}

/** What `POST /api/mockup/:name/export` answers: the job to poll, or why the export is refused. */
export type PdfStartAnswer =
  { ok: true; id: string } | { ok: false; message: string };

/** What `GET /api/mockup/:name/export/:id` answers: the job's progress, then its outcome. */
export type PdfJobView =
  | { status: "running"; drawn: number; total: number }
  | { status: "done" }
  | { status: "failed"; message: string };

/** The export routes, called with the user's session (`$authFetch`). */
export interface PdfFetch {
  start: (url: string, body: MockupPdfOptions) => Promise<PdfStartAnswer>;
  status: (url: string) => Promise<PdfJobView>;
  /** Fetches the file at `url` and saves it under `filename`, as the browser downloads it. */
  download: (url: string, filename: string) => Promise<void>;
}

/** How far the export is: the pages drawn out of all of them. */
export interface PdfProgress {
  drawn: number;
  total: number;
}

const POLL_MS = 1000;

interface PdfExportOptions {
  name: string;
  /** The tenant the pages are drawn as in SaaS mode; none in single-tenant mode. */
  tenant: Readonly<Ref<string | undefined>>;
  fetch: PdfFetch;
  /** Called when the backend refused the export or its job failed, with the reason it gave. */
  onRefused: (message: string) => void;
  /** Called when a request failed: the browser could not reach the backend, or the job is gone. */
  onFailure: (error: Error) => void;
  /** Called once, after the PDF was downloaded; never for a refusal or a failure. */
  onDone: () => void;
  /** Waits between two reads of the job's progress. */
  wait?: (ms: number) => Promise<void>;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * The viewer's Export PDF button: starts the backend's export job, as
 * `mockup_export_pdf` prints, reads its progress until it ends, then saves
 * the PDF it printed. One export runs at a time, and leaving the viewer
 * stops reading it.
 */
export function useMockupPdfExport(options: PdfExportOptions) {
  const isExporting = ref(false);
  const progress = ref<PdfProgress>();
  const wait = options.wait ?? sleep;
  let isDisposed = false;
  onScopeDispose(() => {
    isDisposed = true;
  });

  async function finished(jobUrl: string): Promise<PdfJobView | undefined> {
    for (;;) {
      const view = await options.fetch.status(jobUrl);
      if (isDisposed) return undefined;
      if (view.status !== "running") return view;
      progress.value = { drawn: view.drawn, total: view.total };
      await wait(POLL_MS);
      if (isDisposed) return undefined;
    }
  }

  async function exportPdf(): Promise<void> {
    const tenant = options.tenant.value;
    const started = await options.fetch.start(
      mockupEndpoint(options.name, "/export"),
      {
        annotations: true,
        includeSchema: true,
        ...(tenant !== undefined && { saasTenant: tenant }),
      },
    );
    if (!started.ok) {
      options.onRefused(started.message);
      return;
    }
    const jobUrl = mockupEndpoint(
      options.name,
      `/export/${encodeURIComponent(started.id)}`,
    );
    const outcome = await finished(jobUrl);
    if (outcome?.status === "failed") {
      options.onRefused(outcome.message);
      return;
    }
    if (outcome?.status === "done") {
      await options.fetch.download(`${jobUrl}/pdf`, `${options.name}.pdf`);
      options.onDone();
    }
  }

  async function run(): Promise<void> {
    if (isExporting.value) return;
    isExporting.value = true;
    try {
      await exportPdf();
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
