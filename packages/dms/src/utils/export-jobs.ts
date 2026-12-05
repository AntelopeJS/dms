import { ownValue } from "./own-value";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { HTTPResult } from "@antelopejs/interface-api";
import { assert } from "@antelopejs/interface-api-util";
import type { StoredRow } from "@antelopejs/interface-data-api/metadata";
import { GetModel } from "@antelopejs/interface-database-decorators";
import {
  CreateReadUrl,
  CreateUploadUrl,
  DeleteFile,
  FileExists,
} from "@antelopejs/interface-file-storage";
import { TenantModel } from "@antelopejs/interface-dms/db";
import { type User, UserModel } from "@antelopejs/interface-dms/auth/db";
import { ExportStatus } from "@antelopejs/interface-dms/base/types";
import {
  GenerateHtml,
  RegisterHtmlTemplate,
} from "@antelopejs/interface-dms/html-render";
import { stringify } from "csv-stringify/sync";
import { z } from "zod";
import { getClientBaseUrl } from "../config";
import { ExportJobModel } from "@antelopejs/interface-dms/db/internal/exportJobs.model";
import type { ExportJob } from "@antelopejs/interface-dms/db/tables/exportJobs.table";
import { builtInEmailSubject } from "./email-subjects";
import { sendHtmlEmail } from "./html-email";
import { runInBatches } from "./run-in-batches";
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
import { MILLISECONDS_PER_HOUR } from "@antelopejs/interface-dms/utils/internal/time";

export type {
  Deliverer,
  ExportJobDeliveryOptions,
  ExportJobFailure,
  ExportJobResultSummary,
  Exporter,
  ExportWriter,
  StreamedExport,
} from "@antelopejs/interface-dms/base/export-jobs";
export {
  DEFAULT_DELIVERY,
  DEFAULT_EXPORT_FORMAT,
  EMAIL_DELIVERY,
  EXPORT_JOB_QUERY_PARAM,
  EXPORT_TTL_MS,
} from "@antelopejs/interface-dms/base/export-jobs";
export { DEFAULT_EXPORT_HISTORY_LIMIT } from "@antelopejs/interface-dms/base/internal/export-jobs";
const EXPORT_TMP_PREFIX = "dms-export-";
const EXPORT_STORAGE_PREFIX = "table-view-exports";
const READ_URL_EXPIRES_IN_SEC = 60 * 60;

const FILENAME_ILLEGAL_CHARS = /[^a-zA-Z0-9._-]/g;
const FILENAME_REPLACEMENT = "-";

class CsvWriter implements ExportWriter {
  constructor(private readonly filePath: string) {}

  writeHeaders(headers: string[]): void {
    const headerLine = stringify([headers], { header: false });
    fs.writeFileSync(this.filePath, `﻿${headerLine}`);
  }

  appendRow(headers: string[], row: StoredRow): void {
    const csvRowContent = stringify([row], {
      header: false,
      columns: headers,
      cast: {
        date: (value: Date) => value.toISOString(),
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

export function getExportLocalScratchPath(
  exportId: string,
  extension: string,
): string {
  return path.join(os.tmpdir(), `${EXPORT_TMP_PREFIX}${exportId}.${extension}`);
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
): Promise<StreamedExport> {
  const presign = await CreateReadUrl(resourceKey, READ_URL_EXPIRES_IN_SEC);
  const response = await fetch(presign.url);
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

const UPDATED_AT_INDEX = "updatedAt";
const EPOCH_LOWER_BOUND = new Date(0);
const EXPORT_DELETE_BATCH_SIZE = 10;
const EXPORT_SWEEP_PAGE_SIZE = 100;
const TENANT_SWEEP_BATCH_SIZE = 5;

async function removeExportRecord(
  model: ExportJobModel,
  record: ExportJob,
): Promise<void> {
  if (record.resultPath) {
    await deleteExportFromStorage(record.resultPath);
  }
  await model.delete(record._id);
}

async function removeStaleRecords(
  model: ExportJobModel,
  threshold: Date,
): Promise<void> {
  while (true) {
    const staleRecords = await model.table
      .between(UPDATED_AT_INDEX, EPOCH_LOWER_BOUND, threshold)
      .filter((record) =>
        record
          .key("status")
          .eq(ExportStatus.completed)
          .or(record.key("status").eq(ExportStatus.failed)),
      )
      .slice(0, EXPORT_SWEEP_PAGE_SIZE)
      .run();
    await runInBatches(staleRecords, EXPORT_DELETE_BATCH_SIZE, (record) =>
      removeExportRecord(model, record),
    );
    if (staleRecords.length < EXPORT_SWEEP_PAGE_SIZE) return;
  }
}

async function sweepStaleExportsForTenant(
  tenantId: string,
  ttlMs: number,
): Promise<void> {
  const threshold = new Date(Date.now() - ttlMs);
  const model = GetModel(ExportJobModel, tenantId);
  await removeStaleRecords(model, threshold);
}

export async function sweepStaleExportsAllTenants(
  ttlMs: number,
): Promise<void> {
  const tenantModel = GetModel(TenantModel);
  const tenants = await tenantModel.getAll();
  await runInBatches(tenants, TENANT_SWEEP_BATCH_SIZE, (tenant) =>
    sweepStaleExportsForTenant(tenant._id, ttlMs),
  );
}

/**
 * Deletes the export jobs a user started in a tenant, their stored files
 * first: an account deletion leaves none behind.
 */
export async function deleteUserExportsInTenant(
  tenantId: string,
  userId: string,
): Promise<void> {
  const model = GetModel(ExportJobModel, tenantId);
  const records = await model.table.getAll(userId, "userId").run();
  await runInBatches(records, EXPORT_DELETE_BATCH_SIZE, (record) =>
    removeExportRecord(model, record),
  );
}

export async function deleteAllExportsForTenant(
  tenantId: string,
): Promise<void> {
  const model = GetModel(ExportJobModel, tenantId);
  let offset = 0;
  while (true) {
    const records = await model.table
      .slice(offset, offset + EXPORT_SWEEP_PAGE_SIZE)
      .run();
    await runInBatches(records, EXPORT_DELETE_BATCH_SIZE, async (record) => {
      if (record.resultPath) await deleteExportFromStorage(record.resultPath);
    });
    if (records.length < EXPORT_SWEEP_PAGE_SIZE) break;
    offset += EXPORT_SWEEP_PAGE_SIZE;
  }
  await model.table.delete().run();
}

function sanitizeFilenameSegment(segment: string): string {
  return segment.replace(FILENAME_ILLEGAL_CHARS, FILENAME_REPLACEMENT);
}

export function buildExportFilename(base: string, extension: string): string {
  const timestamp = sanitizeFilenameSegment(new Date().toISOString());
  const safeBase = sanitizeFilenameSegment(base);
  return `${safeBase}-${timestamp}.${extension}`;
}
