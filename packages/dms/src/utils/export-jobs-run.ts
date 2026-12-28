import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import type { RequestContext } from "@antelopejs/interface-api";
import { assert } from "@antelopejs/interface-api-util";
import { Logging } from "@antelopejs/interface-core/logging";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { getRequestTenantId } from "@antelopejs/interface-dms/request-tenant";
import { type User } from "@antelopejs/interface-dms/auth/db";
import { ExportStatus } from "@antelopejs/interface-dms/base/types";
import { ExportJobModel } from "@antelopejs/interface-dms/db/internal/exportJobs.model";
import type { ExportJob } from "@antelopejs/interface-dms/db/tables/exportJobs.table";
import type {
  ExportJobStatus,
  ExportJobSummary,
  ExportJobTicket,
  getExportJobStatusProxy,
  ListExportJobsOptions,
  RunExportJobOptions,
} from "@antelopejs/interface-dms/base/export-jobs";
import {
  buildExportFilename,
  DEFAULT_DELIVERY,
  DEFAULT_EXPORT_HISTORY_LIMIT,
  deleteExportFromStorage,
  eraseOrphanedExport,
  EXPORT_TTL_MS,
  getDeliverer,
  readJobResult,
  removeExport,
  streamExportFromStorage,
  uploadExportToStorage,
} from "./export-jobs";
import { getExportLocalScratchPath } from "./export-scratch";
import { fireAndForget } from "@antelopejs/interface-dms/utils/fire-and-forget";

export type {
  ExportJobStatus,
  ExportJobSummary,
  ExportJobTicket,
  ListExportJobsOptions,
  RunExportJobOptions,
} from "@antelopejs/interface-dms/base/export-jobs";
const DEFAULT_MAX_EXECUTION_TIME_MS = 10 * 60 * 1000;
const OWNER_ONLY = 0o700;
const MIN_PROGRESS = 0;
const MAX_IN_PROGRESS = 99;
const EXPORT_NOT_ACCESSIBLE = "$dms.refusals.export.not_accessible";

/**
 * The access checks of a status or download call, the caller's own check
 * already folded into one on the context as the job stored it.
 */
export type ExportJobAccess = Parameters<typeof getExportJobStatusProxy>[3];

interface LoadedExportJob {
  model: ExportJobModel;
  record: ExportJob;
}

function assertOwnership(
  record: ExportJob,
  user: User,
  access: ExportJobAccess,
): void {
  assert(record.userId === user._id, 403, EXPORT_NOT_ACCESSIBLE);
  if (access?.scope !== undefined) {
    assert(record.scope === access.scope, 403, EXPORT_NOT_ACCESSIBLE);
  }
  if (access?.isOwnedBy) {
    assert(access.isOwnedBy(record, user), 403, EXPORT_NOT_ACCESSIBLE);
  }
}

interface ProcessedExportJob {
  jobId: string;
  tenantId: string;
  extension: string;
  contentType: string;
  maxExecutionTimeMs: number;
}

async function deliverExportJob(
  model: ExportJobModel,
  jobId: string,
  resourceKey: string,
): Promise<void> {
  const record = await model.get(jobId);
  if (!record) return;
  try {
    await getDeliverer(record.delivery).deliver(record, resourceKey);
  } catch (error) {
    Logging.Error(`Export job ${jobId} delivery failed:`, error);
  }
}

async function processExportJob<TContext>(
  model: ExportJobModel,
  job: ProcessedExportJob,
  context: TContext | undefined,
  generate: RunExportJobOptions<TContext>["generate"],
): Promise<void> {
  const localPath = getExportLocalScratchPath(job.jobId, job.extension);
  const removeScratchFile = (): void => fs.rmSync(localPath, { force: true });

  let uploadedResourceKey: string | undefined;
  const abortController = new AbortController();
  const timeoutHandle = setTimeout(() => {
    abortController.abort(
      new Error(`Export exceeded ${job.maxExecutionTimeMs}ms`),
    );
  }, job.maxExecutionTimeMs);
  const throwIfAborted = (): void => {
    if (abortController.signal.aborted) {
      throw abortController.signal.reason ?? new Error("Export aborted");
    }
  };
  try {
    await fs.promises.mkdir(path.dirname(localPath), {
      recursive: true,
      mode: OWNER_ONLY,
    });
    let lastProgressUpdate = 0;
    const reportProgress = async (progress: number): Promise<void> => {
      throwIfAborted();
      const clamped = Math.max(
        MIN_PROGRESS,
        Math.min(MAX_IN_PROGRESS, Math.floor(progress)),
      );
      if (clamped === lastProgressUpdate) return;
      lastProgressUpdate = clamped;
      await model.updateProgress(job.jobId, clamped);
    };
    const generatePromise = generate({
      jobId: job.jobId,
      tenantId: job.tenantId,
      localPath,
      context,
      reportProgress,
      signal: abortController.signal,
    });
    fireAndForget(
      generatePromise
        .catch(() => undefined)
        .then(() => {
          if (abortController.signal.aborted) removeScratchFile();
        }),
      `removal of the scratch file of export job ${job.jobId}`,
    );
    const abortPromise = new Promise<never>((_, reject) => {
      abortController.signal.addEventListener(
        "abort",
        () =>
          reject(abortController.signal.reason ?? new Error("Export aborted")),
        { once: true },
      );
    });
    const result = await Promise.race([generatePromise, abortPromise]);
    throwIfAborted();
    const resourceKey = await uploadExportToStorage(
      localPath,
      job.tenantId,
      job.jobId,
      job.extension,
      job.contentType,
    );
    uploadedResourceKey = resourceKey;
    throwIfAborted();
    await model.markAsCompleted(job.jobId, resourceKey, result ?? undefined);
    await eraseOrphanedExport(model, job.jobId, resourceKey);

    uploadedResourceKey = undefined;
    await deliverExportJob(model, job.jobId, resourceKey);
  } catch (error: unknown) {
    removeScratchFile();

    await model.markAsFailed(job.jobId, error, uploadedResourceKey);

    if (uploadedResourceKey) {
      await eraseOrphanedExport(model, job.jobId, uploadedResourceKey);
      await deleteExportFromStorage(uploadedResourceKey);
    }
    throw error;
  } finally {
    clearTimeout(timeoutHandle);
  }
}

export async function runExportJob<TContext = unknown>(
  opts: RunExportJobOptions<TContext>,
): Promise<ExportJobTicket> {
  assert(opts.user, 401, "$dms.refusals.auth.authentication_required");
  const tenantId = getRequestTenantId(opts.ctx);
  const model = GetModel(ExportJobModel, tenantId);

  const jobId = crypto.randomUUID();
  const delivery = opts.delivery ?? DEFAULT_DELIVERY;
  getDeliverer(delivery).validate?.({
    delivery,
    deliveryPath: opts.deliveryPath,
  });

  await model.createNewJob({
    jobId,
    userId: opts.user._id,
    scope: opts.scope,
    context: opts.context ?? null,
    filename: opts.filename,
    extension: opts.extension,
    contentType: opts.contentType,
    delivery,
    deliveryPath: opts.deliveryPath,
    retainUntilExpiry: opts.retainUntilExpiry ?? false,
  });

  processExportJob(
    model,
    {
      jobId,
      tenantId,
      extension: opts.extension,
      contentType: opts.contentType,
      maxExecutionTimeMs:
        opts.maxExecutionTimeMs ?? DEFAULT_MAX_EXECUTION_TIME_MS,
    },
    opts.context,
    opts.generate,
  ).catch((error: unknown) => {
    Logging.Error(`Export job ${jobId} failed:`, error);
  });

  return { jobId, extension: opts.extension, filename: opts.filename };
}

export async function loadExportJobForUser(
  ctx: RequestContext,
  user: User,
  jobId: string,
  access?: ExportJobAccess,
): Promise<LoadedExportJob> {
  assert(user, 401, "$dms.refusals.auth.authentication_required");
  const tenantId = getRequestTenantId(ctx);
  const model = GetModel(ExportJobModel, tenantId);
  const record = await model.get(jobId);
  assert(record, 404, "$dms.refusals.export.not_found");
  assertOwnership(record, user, access);
  return { model, record };
}

/** Moment the stale export sweep drops the record and its stored file. */
export function getExportJobExpiry(record: ExportJob): Date {
  return new Date(new Date(record.updatedAt).getTime() + EXPORT_TTL_MS);
}

function toExportJobStatus(record: ExportJob): ExportJobStatus {
  return {
    status: record.status,
    progress: record.progress,
    error: record.status === ExportStatus.failed ? record.error : undefined,
    filename: record.filename,
    extension: record.extension,
    result: readJobResult(record),
    expiresAt: getExportJobExpiry(record),
  };
}

export async function getExportJobStatus(
  ctx: RequestContext,
  user: User,
  jobId: string,
  access?: ExportJobAccess,
): Promise<ExportJobStatus> {
  const { record } = await loadExportJobForUser(ctx, user, jobId, access);
  return toExportJobStatus(record);
}

/**
 * Lists the caller's own export jobs, most recent first — the history a scope
 * such as a tenant data export surfaces alongside its request action.
 */
export async function listExportJobs(
  ctx: RequestContext,
  user: User,
  options?: ListExportJobsOptions,
): Promise<ExportJobSummary[]> {
  assert(user, 401, "$dms.refusals.auth.authentication_required");
  const tenantId = getRequestTenantId(ctx);
  const model = GetModel(ExportJobModel, tenantId);
  const records = await model.listForUser(
    user._id,
    options?.scope,
    options?.limit ?? DEFAULT_EXPORT_HISTORY_LIMIT,
  );
  return records.map((record) => ({
    ...toExportJobStatus(record),
    jobId: record._id,
    scope: record.scope,
    createdAt: record.createdAt,
  }));
}

/** Aborts once `response` closed, whether it was sent whole or cut. */
function closedSignal(response: RequestContext["rawResponse"]): AbortSignal {
  const closed = new AbortController();
  if (response.closed) closed.abort();
  else response.once("close", () => closed.abort());
  return closed.signal;
}

/**
 * Streams a completed export job to the response, then returns without
 * awaiting the pipe. The api framework consumes the response stream only after
 * the handler resolves, so awaiting a backpressured pipe here would deadlock
 * any export larger than the stream highWaterMark. Storage/DB cleanup runs on
 * the stream's `end` event, once the whole file was read, unless the job is
 * retained until expiry. A download that is cut or fails keeps the export,
 * which the stale export sweep deletes at its expiry. One the client cuts also
 * closes the storage's connection.
 */
export async function downloadExportJob(
  ctx: RequestContext,
  user: User,
  jobId: string,
  access?: ExportJobAccess,
): Promise<void> {
  const { model, record } = await loadExportJobForUser(
    ctx,
    user,
    jobId,
    access,
  );
  assert(
    record.status === ExportStatus.completed,
    400,
    "$dms.refusals.export.not_ready",
  );
  assert(record.resultPath, 500, "Export result missing");

  const filename = buildExportFilename(record.filename, record.extension);
  const resourceKey = record.resultPath;
  const closed = closedSignal(ctx.rawResponse);
  const { body, size } = await streamExportFromStorage(resourceKey, closed);

  if (size !== undefined) {
    ctx.response.addHeader("Content-Length", size.toString());
  }
  ctx.response.addHeader(
    "Content-Disposition",
    `attachment; filename="${filename}"`,
  );
  ctx.response.addHeader(
    "Access-Control-Expose-Headers",
    "Content-Disposition, Content-Length",
  );
  const writeStream = ctx.response.getWriteStream(record.contentType);

  const nodeReadable = Readable.from(body, { objectMode: false });

  const cleanup = (): void => {
    fireAndForget(
      removeExport(model, record),
      `cleanup of export job ${jobId}`,
    );
  };

  if (!record.retainUntilExpiry) {
    writeStream.once("end", cleanup);
  }
  nodeReadable.on("error", (err) => {
    if (closed.aborted) return;
    Logging.Error(`Export stream error for job ${jobId}:`, err);
    writeStream.destroy(err);
  });
  nodeReadable.pipe(writeStream);
}
