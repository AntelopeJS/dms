import { ownValue } from "./own-value";
import fs from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { HTTPResult } from "@antelopejs/interface-api";
import { assert } from "@antelopejs/interface-api-util";
import { Logging } from "@antelopejs/interface-core/logging";
import type { StoredRow } from "@antelopejs/interface-data-api/metadata";
import { CROSS_INSTANCE, type Stream } from "@antelopejs/interface-database";
import { GetModel } from "@antelopejs/interface-database-decorators";
import {
  CreateReadUrl,
  CreateUploadUrl,
  DeleteFile,
  FileExists,
} from "@antelopejs/interface-file-storage";
import { type User, UserModel } from "@antelopejs/interface-dms/auth/db";
import { ExportStatus } from "@antelopejs/interface-dms/base/types";
import {
  GenerateHtml,
  RegisterHtmlTemplate,
} from "@antelopejs/interface-dms/html-render";
import { stringify } from "csv-stringify/sync";
import { z } from "zod";
import { getClientBaseUrl, getProvisioningLeaseConfig } from "../config";
import { ExportJobModel } from "@antelopejs/interface-dms/db/internal/exportJobs.model";
import { LIFECYCLE_HOLDER_ID } from "@antelopejs/interface-dms/db/internal/lifecycleHolder.model";
import { holderJudge } from "@antelopejs/interface-dms/internal/stopped-holders";
import type { ExportJob } from "@antelopejs/interface-dms/db/tables/exportJobs.table";
import { builtInEmailSubject } from "./email-subjects";
import { sendHtmlEmail } from "./html-email";
import { runInBatches } from "./run-in-batches";
import { spreadsheetText } from "./spreadsheet-text";
import {
  type Deliverer,
  type ExportJobDeliveryOptions,
  type ExportJobResultSummary,
  type Exporter,
  type ExportWriter,
  EXPORT_JOB_QUERY_PARAM,
  EXPORT_TTL_MS,
  type StreamedExport,
} from "@antelopejs/interface-dms/base/export-jobs";
import { getRowInstance } from "@antelopejs/interface-dms/utils/internal/row-instance";
import { MILLISECONDS_PER_HOUR } from "@antelopejs/interface-dms/utils/internal/time";

export type {
  Deliverer,
  ExportJobResultSummary,
  Exporter,
  ExportWriter,
  StreamedExport,
} from "@antelopejs/interface-dms/base/export-jobs";
export {
  DEFAULT_DELIVERY,
  DEFAULT_EXPORT_FORMAT,
  EXPORT_TTL_MS,
} from "@antelopejs/interface-dms/base/export-jobs";
export { DEFAULT_EXPORT_HISTORY_LIMIT } from "@antelopejs/interface-dms/base/internal/export-jobs";
const EXPORT_STORAGE_PREFIX = "table-view-exports";
const READ_URL_EXPIRES_IN_SEC = 60 * 60;

const FILENAME_ILLEGAL_CHARS = /[^a-zA-Z0-9._-]/g;
const FILENAME_REPLACEMENT = "-";

class CsvWriter implements ExportWriter {
  constructor(private readonly filePath: string) {}

  writeHeaders(headers: string[]): void {
    const headerLine = stringify([headers.map(spreadsheetText)], {
      header: false,
    });
    fs.writeFileSync(this.filePath, `﻿${headerLine}`);
  }

  appendRow(headers: string[], row: StoredRow): void {
    const csvRowContent = stringify([row], {
      header: false,
      columns: headers,
      cast: {
        date: (value: Date) => value.toISOString(),
        string: spreadsheetText,
      },
    });
    fs.appendFileSync(this.filePath, csvRowContent);
  }

  close(): void {}
}

const csvExporter: Exporter = {
  extension: "csv",
  contentType: "text/csv; charset=utf-8",
  createWriter(filePath: string): ExportWriter {
    return new CsvWriter(filePath);
  },
};

const HTTP_BAD_REQUEST = 400;

const exporters = {
  csv: csvExporter,
} satisfies Record<string, Exporter>;

export function getExporter(format: string): Exporter {
  const exporter = ownValue(exporters, format);
  if (!exporter) {
    throw new HTTPResult(HTTP_BAD_REQUEST, {
      message: "$dms.refusals.export.unknown_format",
      params: { format },
    });
  }
  return exporter;
}

const downloadDeliverer: Deliverer = {
  async deliver(): Promise<void> {},
};

interface ExportReadyEmailData {
  userName: string;
  downloadLink: string;
  expiresIn: string;
  expiresInHours: number;
  partial: boolean;
  failedSources: string[];
}

const ExportReadyTemplate =
  RegisterHtmlTemplate<ExportReadyEmailData>("EmailExportReady");

function buildDeliveryLink(exportRecord: ExportJob): string {
  const baseUrl = getClientBaseUrl();
  assert(baseUrl, 500, "clientBaseUrl is required to deliver an export link");
  return `${baseUrl}${exportRecord.deliveryPath}?${EXPORT_JOB_QUERY_PARAM}=${exportRecord._id}`;
}

const ExportJobFailureSchema = z
  .object({ source: z.string(), error: z.string().catch("") })
  .passthrough();

const ExportJobResultSummarySchema = z
  .object({
    partial: z.boolean().catch(false),
    failures: z.array(z.unknown()).catch([]),
  })
  .passthrough()
  .transform(({ partial, failures, ...rest }) => ({
    ...rest,
    partial: partial || failures.length > 0,
    failures: failures.flatMap((failure) => {
      const parsed = ExportJobFailureSchema.safeParse(failure);
      return parsed.success ? [parsed.data] : [];
    }),
  }));

/**
 * The summary `markAsCompleted` stored for the job, as the `generate` of its
 * export returned it. A summary that names a failure reads as partial, even
 * when its `partial` is missing or not a boolean; one that names none and
 * omits `partial` reads as complete. Its `failures` keep each entry with a
 * string `source`, an `error` that is not a string read as empty. `undefined`
 * when the job stored none, or stored a value that is not an object.
 */
export function readJobResult(
  exportRecord: ExportJob,
): ExportJobResultSummary | undefined {
  if (!exportRecord.json_result) return undefined;
  const parsed = ExportJobResultSummarySchema.safeParse(
    JSON.parse(exportRecord.json_result),
  );
  return parsed.success ? parsed.data : undefined;
}

function exportReadyEmailData(
  user: User,
  exportRecord: ExportJob,
): ExportReadyEmailData {
  const result = readJobResult(exportRecord);
  const expiresInHours = EXPORT_TTL_MS / MILLISECONDS_PER_HOUR;
  return {
    userName: user.name || user.email,
    downloadLink: buildDeliveryLink(exportRecord),
    expiresIn: `${expiresInHours} hours`,
    expiresInHours,
    partial: result?.partial ?? false,
    failedSources: (result?.failures ?? []).map((failure) => failure.source),
  };
}

const emailDeliverer: Deliverer = {
  validate(options: ExportJobDeliveryOptions): void {
    assert(
      options.deliveryPath,
      400,
      "$dms.refusals.export.email_requires_delivery_path",
    );
  },
  async deliver(exportRecord: ExportJob): Promise<void> {
    const user = await GetModel(UserModel).get(exportRecord.userId);
    assert(user, 500, "Export recipient not found");
    const html = await GenerateHtml(
      ExportReadyTemplate,
      exportReadyEmailData(user, exportRecord),
      user.language,
    );

    const sent = await sendHtmlEmail({
      to: user.email,
      subject: builtInEmailSubject("exportReady", user.language),
      html,
    });
    assert(
      sent.success,
      500,
      `Failed to send export email: ${sent.error?.message}`,
    );
  },
};

const deliverers = {
  download: downloadDeliverer,
  email: emailDeliverer,
} satisfies Record<string, Deliverer>;

export function getDeliverer(delivery: string): Deliverer {
  const deliverer = ownValue(deliverers, delivery);
  if (!deliverer) {
    throw new HTTPResult(HTTP_BAD_REQUEST, {
      message: "$dms.refusals.export.unknown_delivery",
      params: { delivery },
    });
  }
  return deliverer;
}

export async function uploadExportToStorage(
  localPath: string,
  tenantId: string,
  exportId: string,
  extension: string,
  contentType: string,
): Promise<string> {
  const { size } = await fs.promises.stat(localPath);
  const filename = `${exportId}.${extension}`;
  const presign = await CreateUploadUrl({
    filename,
    size,
    mimetype: contentType,
    path: `${EXPORT_STORAGE_PREFIX}/${tenantId}`,
  });

  const response = await fetch(presign.uploadUrl, {
    method: "PUT",
    headers: presign.headers,
    body: await fs.openAsBlob(localPath),
  });

  if (!response.ok) {
    await response.body?.cancel().catch(() => undefined);
    assert(false, 500, `Failed to upload export: HTTP ${response.status}`);
  }

  await fs.promises.unlink(localPath).catch(() => undefined);
  return presign.resourceKey;
}

export async function streamExportFromStorage(
  resourceKey: string,
  signal: AbortSignal,
): Promise<StreamedExport> {
  const presign = await CreateReadUrl(resourceKey, READ_URL_EXPIRES_IN_SEC);
  const response = await fetch(presign.url, { signal });
  assert(response.ok, 500, `Failed to fetch export: HTTP ${response.status}`);
  assert(response.body, 500, "Export response has no body");
  const contentLengthHeader = response.headers.get("content-length");
  const size = contentLengthHeader ? Number(contentLengthHeader) : undefined;
  return { body: response.body, size };
}

export async function deleteExportFromStorage(
  resourceKey: string,
): Promise<void> {
  try {
    await DeleteFile(resourceKey);
  } catch (error) {
    if (await FileExists(resourceKey)) throw error;
  }
}

const EPOCH_LOWER_BOUND = new Date(0);
const EXPORT_DELETE_BATCH_SIZE = 10;
const EXPORT_PAGE_SIZE = 100;

type ExportFileOwner = Pick<ExportJob, "_id" | "resultPath">;

/**
 * Deletes the stored file of a job, then the job. A file the storage refuses
 * to delete is logged and keeps its job, by which a later sweep finds it. A job
 * whose file changed since `record` was read stays too.
 *
 * @returns Whether this call deleted the job
 */
export async function removeExport(
  model: ExportJobModel,
  record: ExportFileOwner,
): Promise<boolean> {
  if (record.resultPath) {
    try {
      await deleteExportFromStorage(record.resultPath);
    } catch (error) {
      Logging.Error(
        `[DMS] the storage refused to delete the file '${record.resultPath}' of export '${record._id}', which a later sweep tries again:`,
        error,
      );
      return false;
    }
  }
  const deleted = await model.table
    .getAll(record._id)
    .filter((row) =>
      row
        .key("resultPath")
        .default(null)
        .eq(record.resultPath ?? null),
    )
    .delete()
    .run();
  return deleted > 0;
}

function anonymousJob({ _id, resultPath }: ExportFileOwner) {
  return {
    _id,
    status: ExportStatus.failed,
    updatedAt: EPOCH_LOWER_BOUND,
    resultPath,
  };
}

async function eraseExport(
  model: ExportJobModel,
  record: ExportFileOwner,
): Promise<void> {
  if (await removeExport(model, record)) return;
  const current = await model.get(record._id);
  if (!current) return;
  if (current.resultPath !== record.resultPath) {
    return eraseExport(model, current);
  }
  await model.table.get(record._id).replace(anonymousJob(record)).run();
}

export async function eraseOrphanedExport(
  model: ExportJobModel,
  jobId: string,
  resultPath: string,
): Promise<void> {
  if (await model.get(jobId)) return;
  const job = anonymousJob({ _id: jobId, resultPath });
  await model.table.insert(job, { conflict: "replace" }).run();
  await removeExport(model, job);
}

async function forEachExport(
  jobs: Stream<ExportJob>,
  work: (record: ExportJob) => Promise<void>,
): Promise<void> {
  let cursor = "";
  while (true) {
    const page = await jobs
      .filter((record) => record.key("_id").gt(cursor))
      .orderBy("_id")
      .slice(0, EXPORT_PAGE_SIZE)
      .run();
    await runInBatches(page, EXPORT_DELETE_BATCH_SIZE, work);
    if (page.length < EXPORT_PAGE_SIZE) return;
    cursor = page[page.length - 1]._id;
  }
}

/**
 * Deletes the finished jobs not updated for `ttlMs`, their stored files first,
 * those of deleted workspaces included. A job whose file the storage refuses to
 * delete stays for the next sweep.
 */
export async function sweepStaleExportsAllTenants(
  ttlMs: number,
): Promise<void> {
  const threshold = new Date(Date.now() - ttlMs);
  const stale = GetModel(ExportJobModel, CROSS_INSTANCE)
    .table.between("updatedAt", EPOCH_LOWER_BOUND, threshold)
    .filter((record) =>
      record
        .key("status")
        .eq(ExportStatus.completed)
        .or(record.key("status").eq(ExportStatus.failed)),
    );
  await forEachExport(stale, async (record) => {
    await removeExport(
      GetModel(ExportJobModel, getRowInstance(record)),
      record,
    );
  });
}

type HolderJudge = ReturnType<typeof holderJudge>;

/** Fails `job` unless it left `pending`, as when another server just failed it. */
async function failIfPending(job: ExportJob): Promise<boolean> {
  const model = GetModel(ExportJobModel, getRowInstance(job));
  const outcome = await model.table
    .atomicMutation(job._id, {
      type: "update",
      revisionField: "status",
      expectedRevision: ExportStatus.pending,
      nextRevision: ExportStatus.failed,
      patch: {
        error: "The server stopped during the export",
        updatedAt: new Date(),
      },
    })
    .run();
  return outcome === "applied";
}

async function failExportsOfStoppedServers(judge: HolderJudge): Promise<void> {
  const pending = await GetModel(ExportJobModel, CROSS_INSTANCE)
    .table.filter((job) => job.key("status").eq(ExportStatus.pending))
    .run();
  const jobsByHolder = Map.groupBy(pending, (job) => job.holderId);
  for (const [holderId, jobs] of jobsByHolder) {
    if (!holderId || holderId === LIFECYCLE_HOLDER_ID) continue;
    if ((await judge(holderId)) !== "stopped") continue;
    let failed = 0;
    for (const job of jobs) failed += Number(await failIfPending(job));
    if (failed > 0) {
      Logging.Warn(
        `[DMS] the server '${holderId}' stopped, which fails its ${failed} pending export(s)`,
      );
    }
  }
}

/**
 * Fails the pending jobs, in every tenant, of the servers that stopped, looking
 * for them every `pollEveryMs` until `signal` aborts.
 */
export async function failLeftExports(signal: AbortSignal): Promise<void> {
  const judge = holderJudge();
  const { pollEveryMs } = getProvisioningLeaseConfig();
  while (!signal.aborted) {
    await failExportsOfStoppedServers(judge).catch((error: unknown) => {
      Logging.Error(
        "[DMS] could not fail the exports of stopped servers:",
        error,
      );
    });
    await delay(pollEveryMs, undefined, { signal, ref: false }).catch(
      () => undefined,
    );
  }
}

/**
 * Deletes the export jobs a user started in a tenant, their stored files
 * first. A job whose file the storage refuses to delete stays for the next
 * sweep, without the user: nobody can list it or download the file.
 */
export async function deleteUserExportsInTenant(
  tenantId: string,
  userId: string,
): Promise<void> {
  const model = GetModel(ExportJobModel, tenantId);
  await forEachExport(model.table.getAll(userId, "userId"), (record) =>
    eraseExport(model, record),
  );
}

/**
 * Deletes every export job of a tenant, their stored files first. A job whose
 * file the storage refuses to delete stays for the next sweep, without its
 * user: nobody can list it or download the file.
 */
export async function deleteAllExportsForTenant(
  tenantId: string,
): Promise<void> {
  const model = GetModel(ExportJobModel, tenantId);
  await forEachExport(model.table, (record) => eraseExport(model, record));
}

function sanitizeFilenameSegment(segment: string): string {
  return segment.replace(FILENAME_ILLEGAL_CHARS, FILENAME_REPLACEMENT);
}

export function buildExportFilename(base: string, extension: string): string {
  const timestamp = sanitizeFilenameSegment(new Date().toISOString());
  const safeBase = sanitizeFilenameSegment(base);
  return `${safeBase}-${timestamp}.${extension}`;
}
