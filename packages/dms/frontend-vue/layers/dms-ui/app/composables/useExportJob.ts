import { h } from "vue";
import { publicComponent } from "../build/registry/publicComponent";

const POLLING_INTERVAL_MS = 400;
const EXPORT_TOAST_DURATION = 5000;
const ONE_HOUR_MS = 60 * 60 * 1000;
const TOAST_DURATION_UNTIL_REPLACED = ONE_HOUR_MS;
const FILENAME_HEADER_PATTERN = /filename="([^"]+)"/i;

function parseFilenameFromContentDisposition(
  header: string | null,
): string | null {
  if (!header) return null;
  const match = header.match(FILENAME_HEADER_PATTERN);
  return match?.[1] ?? null;
}

type ProgressValue = number | null;

export interface ExportJobTicket {
  jobId: string;
  extension?: string;
  filename?: string;
}

export interface ExportJobStatusResponse {
  status: string;
  progress: number;
  error?: string;
  filename?: string;
  extension?: string;
}

export interface UseExportJobLabels {
  title: string;
  exporting: string;
  downloading: string;
  successTitle: string;
  successMessage: string;
  /** An i18n key only: a failure toast never shows a literal. */
  errorTitle: string;
  fallbackErrorTitle: string;
  /** An i18n key only: the button is left out for a literal. */
  retry: string;
}

type ExportFetchInit = NonNullable<
  Parameters<ReturnType<typeof useAuthFetch>["$authFetch"]>[1]
>;

export interface RunExportJobOptions {
  startUrl: string;
  startMethod?: "GET" | "POST";
  startQuery?: ExportFetchInit["query"];
  startBody?: ExportFetchInit["body"];
  /** Function from jobId → URL. Defaults to `${startBase}/status/${jobId}`. */
  statusUrl?: (ticket: ExportJobTicket) => string;
  /** Function from jobId → URL. Defaults to `${startBase}/download/${jobId}`. */
  downloadUrl?: (ticket: ExportJobTicket) => string;
  /**
   * Fallback when the response headers carry no filename (headers always
   * win). Defaults to `${ticket.filename}.${extension}`, or
   * `export-${jobId}.${extension}` when the ticket has no filename.
   */
  fallbackFilename?: (ticket: ExportJobTicket) => string;
  /**
   * i18n labels override (defaults to `dms.table.export.*`, except
   * `fallbackErrorTitle` which defaults to `dms.form.error_title`).
   */
  labels?: Partial<UseExportJobLabels>;
  /** Show a retry button in the failure toast (defaults to true). */
  retryable?: boolean;
}

const EXPORT_STATUS_COMPLETED = "completed";
const EXPORT_STATUS_FAILED = "failed";

type ExportProgressLabels = Omit<UseExportJobLabels, "errorTitle" | "retry">;

function resolveExportLabels(
  t: ReturnType<typeof useI18n>["t"],
  overrides?: Partial<UseExportJobLabels>,
): ExportProgressLabels {
  const merged = overrides ?? {};
  return {
    title: merged.title ?? t("dms.table.export.title"),
    exporting: merged.exporting ?? t("dms.table.export.exporting"),
    downloading: merged.downloading ?? t("dms.table.export.downloading"),
    successTitle: merged.successTitle ?? t("dms.table.export.success_title"),
    successMessage:
      merged.successMessage ?? t("dms.table.export.success_message"),
    fallbackErrorTitle: merged.fallbackErrorTitle ?? t("dms.form.error_title"),
  };
}

function createExportToasts(
  runJob: (opts: RunExportJobOptions) => Promise<void>,
) {
  const toast = useToast();
  const { t } = useI18n();
  const presenter = useApiErrorPresenter();
  const { $authFetch } = useAuthFetch();

  function renderProgressDescription(label: string, progress: ProgressValue) {
    return () =>
      h(publicComponent("DmsExportToastContent"), { label, progress });
  }

  function createExportToast(labels: ExportProgressLabels) {
    return toast.add({
      color: Color.info,
      icon: "i-ph-export",
      title: labels.title,
      description: renderProgressDescription(labels.exporting, 0),
      duration: TOAST_DURATION_UNTIL_REPLACED,
      progress: false,
    });
  }

  function updateProgressToast(
    toastId: string | number,
    label: string,
    progress: ProgressValue,
  ) {
    toast.update(toastId, {
      description: renderProgressDescription(label, progress),
      duration: TOAST_DURATION_UNTIL_REPLACED,
      progress: false,
    });
  }

  function showSuccess(toastId: string | number, labels: ExportProgressLabels) {
    toast.remove(toastId);
    toast.add({
      color: Color.success,
      icon: "i-ph-check-circle",
      title: labels.successTitle,
      description: labels.successMessage,
      duration: EXPORT_TOAST_DURATION,
      progress: true,
    });
  }

  function buildRetryActions(
    opts: RunExportJobOptions,
    getCurrentToastId: () => string | number,
  ): ApiErrorAction[] | undefined {
    if (opts.retryable === false) return undefined;
    return [
      {
        labelKey: opts.labels?.retry ?? "dms.table.export.retry",
        onSelect: async () => {
          toast.remove(getCurrentToastId());
          await runJob(opts);
        },
      },
    ];
  }

  function showFailure(
    toastId: string | number,
    opts: RunExportJobOptions,
    cause: unknown,
  ): void {
    presenter.presentError(cause, {
      fallbackKey: opts.labels?.errorTitle ?? "dms.table.export.error_title",
      replaceToastId: toastId,
      actions: buildRetryActions(opts, () => toastId),
    });
  }

  return {
    $authFetch,
    t,
    createExportToast,
    updateProgressToast,
    showSuccess,
    showFailure,
  };
}

/** The address the job's own routes extend: `startUrl` without its query, its fragment and its final `/start`. */
function exportJobBase(startUrl: string): string {
  return startUrl.replace(/[?#].*$/s, "").replace(/\/start$/, "");
}

function resolveJobUrl(
  opts: RunExportJobOptions,
  segment: "status" | "download",
  ticket: ExportJobTicket,
): string {
  const custom = segment === "status" ? opts.statusUrl : opts.downloadUrl;
  if (custom) return custom(ticket);
  return `${exportJobBase(opts.startUrl)}/${segment}/${ticket.jobId}`;
}

function createExportTransport(context: ReturnType<typeof createExportToasts>) {
  const { $authFetch, updateProgressToast } = context;

  async function startJob(opts: RunExportJobOptions): Promise<ExportJobTicket> {
    const method = opts.startMethod ?? "POST";
    const init: NonNullable<Parameters<typeof $authFetch<ExportJobTicket>>[1]> =
      { method };
    if (opts.startQuery) init.query = opts.startQuery;
    if (opts.startBody && method !== "GET") init.body = opts.startBody;
    return $authFetch<ExportJobTicket>(opts.startUrl, init);
  }

  async function pollStatus(
    statusUrl: string,
    toastId: string | number,
    labels: ExportProgressLabels,
  ): Promise<void> {
    for (;;) {
      await new Promise((resolve) => setTimeout(resolve, POLLING_INTERVAL_MS));
      const status = await $authFetch<ExportJobStatusResponse>(statusUrl);
      if (status.status === EXPORT_STATUS_COMPLETED) {
        updateProgressToast(toastId, labels.exporting, 100);
        return;
      }
      if (status.status === EXPORT_STATUS_FAILED) {
        throw new Error(status.error);
      }
      updateProgressToast(toastId, labels.exporting, status.progress);
    }
  }

  async function downloadResult(
    downloadUrl: string,
    ticket: ExportJobTicket,
    fallbackFilename: (t: ExportJobTicket) => string,
    toastId: string | number,
    labels: ExportProgressLabels,
  ): Promise<void> {
    updateProgressToast(toastId, labels.downloading, 0);

    const response = await $authFetch.raw(downloadUrl, {
      responseType: "stream",
    });

    const stream = response._data;
    if (!stream) throw new Error("Empty download stream");
    const totalBytes = Number(response.headers.get("content-length")) || 0;
    const serverFilename = parseFilenameFromContentDisposition(
      response.headers.get("content-disposition"),
    );

    const blob = await readExportStream(stream, totalBytes, (progress) =>
      updateProgressToast(toastId, labels.downloading, progress),
    );

    const objectUrl = URL.createObjectURL(blob);
    try {
      const filename = serverFilename || fallbackFilename(ticket);
      downloadFile(objectUrl, filename);
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }

  return {
    startJob,
    pollStatus,
    downloadResult,
  };
}

const isArrayBufferBacked = (
  bytes: Uint8Array,
): bytes is Uint8Array<ArrayBuffer> => bytes.buffer instanceof ArrayBuffer;

async function readExportStream(
  stream: ReadableStream<Uint8Array>,
  totalBytes: number,
  onProgress: (progress: ProgressValue) => void,
): Promise<Blob> {
  const reader = stream.getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let receivedBytes = 0;

  onProgress(totalBytes > 0 ? 0 : null);

  let chunk = await reader.read();
  while (!chunk.done) {
    chunks.push(
      isArrayBufferBacked(chunk.value)
        ? chunk.value
        : new Uint8Array(chunk.value),
    );
    receivedBytes += chunk.value.length;
    if (totalBytes > 0) {
      onProgress(Math.floor((receivedBytes / totalBytes) * 100));
    }
    chunk = await reader.read();
  }

  if (totalBytes > 0 && receivedBytes !== totalBytes) {
    throw new Error(
      `Download incomplete: received ${receivedBytes} of ${totalBytes} bytes`,
    );
  }

  return new Blob(chunks);
}

export const useExportJob = () => {
  const context = createExportToasts((opts) => runJob(opts));
  const { t, createExportToast, showSuccess, showFailure } = context;
  const { startJob, pollStatus, downloadResult } =
    createExportTransport(context);

  async function runJobOrThrow(opts: RunExportJobOptions): Promise<void> {
    const labels = resolveExportLabels(t, opts.labels);
    const fallbackFilename =
      opts.fallbackFilename ??
      ((ticket: ExportJobTicket) =>
        ticket.filename
          ? `${ticket.filename}.${ticket.extension ?? "bin"}`
          : `export-${ticket.jobId}.${ticket.extension ?? "bin"}`);

    const exportToast = createExportToast(labels);

    try {
      const ticket = await startJob(opts);
      const statusUrl = resolveJobUrl(opts, "status", ticket);
      const downloadUrl = resolveJobUrl(opts, "download", ticket);
      await pollStatus(statusUrl, exportToast.id, labels);
      await downloadResult(
        downloadUrl,
        ticket,
        fallbackFilename,
        exportToast.id,
        labels,
      );
      showSuccess(exportToast.id, labels);
    } catch (error) {
      showFailure(exportToast.id, opts, error);
      throw error;
    }
  }

  const runJob = (opts: RunExportJobOptions): Promise<void> =>
    runJobOrThrow(opts).catch(() => undefined);

  return { runJob, runJobOrThrow };
};
