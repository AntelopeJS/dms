/**
 * Running an export is DMS behaviour -- it writes database rows, spools files
 * through temporary storage, zips and mails them -- so the module implements it
 * and this file only declares what a caller needs: the vocabulary, the
 * defaults, and the entry points. Everything the engine uses on the way
 * (storage upload, stale sweeps, filename building) stays inside the module.
 *
 * @packageDocumentation
 */
import type { RequestContext } from "@antelopejs/interface-api";
import { InterfaceFunction } from "@antelopejs/interface-core";
import type { User } from "../auth/db";
import type { ZodType } from "zod";
import type { ExportJob } from "../db/tables/exportJobs.table";
import { MILLISECONDS_PER_DAY } from "../utils/internal/time";
import { readExportJobContext } from "./internal/export-jobs";
import type { ExportJobResultSummary } from "../export-status";
import type { ExportStatus } from "./types/export-status";

export type {
  ExportJobFailure,
  ExportJobResultSummary,
} from "../export-status";

/** Lifetime of a stored export, enforced by the `sweep-stale-exports` cron. */
export const EXPORT_TTL_MS = MILLISECONDS_PER_DAY;

/** Query parameter carrying the job id on a delivered download link. */
export const EXPORT_JOB_QUERY_PARAM = "exportJob";
/**
 * The format id a table view exports in without another. It writes a
 * comma-separated file that starts with a UTF-8 byte order mark, with dates as
 * ISO strings.
 */
export const DEFAULT_EXPORT_FORMAT = "csv";
/** Keeps the file in storage until the download route serves it. */
export const DEFAULT_DELIVERY = "download";
/**
 * Mails the user a link once the export is ready: `deliveryPath` with
 * `?exportJob=<jobId>` appended. The page at that path must read the parameter
 * and start the download itself.
 */
export const EMAIL_DELIVERY = "email";

/** A stored export, opened for reading. */
export interface StreamedExport {
  body: ReadableStream<Uint8Array>;
  /** In bytes; `undefined` when the storage sends no `Content-Length`. */
  size: number | undefined;
}

/** Writes one export file, row by row: headers first, then the rows. */
export interface ExportWriter {
  /** Starts the file; the `csv` writer replaces what the path held. */
  writeHeaders(headers: string[]): void;
  /** Writes the fields of `row` that `headers` names, in that order. */
  // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- Published export writers receive arbitrary application columns; each writer owns value serialization.
  appendRow(headers: string[], row: Record<string, unknown>): void;
  /**
   * Called once the export ends, failed or not. A table view export calls it
   * twice when it succeeds, so a second call must do nothing.
   */
  close(): void;
}

/** One export format. */
export interface Exporter {
  /** Without the leading dot (`csv`). */
  readonly extension: string;
  /** MIME type the file is uploaded and downloaded with. */
  readonly contentType: string;
  /** Opens a writer on a local path, not on the file storage. */
  createWriter(filePath: string): ExportWriter;
}

/** What a {@link Deliverer} checks before the job is created. */
export interface ExportJobDeliveryOptions {
  /** Id of the delivery mode, `download` or `email`. */
  delivery: string;
  /** Client-side path the delivered link points to. */
  deliveryPath?: string;
}

/** One way to hand a finished export to its user. */
export interface Deliverer {
  /** Called when the job is created, so an unusable delivery fails fast. */
  validate?(options: ExportJobDeliveryOptions): void;
  /**
   * Called once the job is completed, with the storage key of its file. The
   * DMS logs a failure and the job stays completed.
   */
  deliver(exportRecord: ExportJob, resultPath: string): Promise<void>;
}

/** What {@link RunExportJobOptions.generate} receives. */
export interface ExportJobGenerateContext<TContext = unknown> {
  jobId: string;
  /** The tenant of the request that started the job. */
  tenantId: string;
  /**
   * The path `generate` writes the file to, in this process's own directory
   * under the temporary directory of the server. The DMS uploads it to the file
   * storage, then deletes it.
   */
  localPath: string;
  /** The `context` passed to `runExportJob`: `undefined` when it passed none. */
  context: TContext | undefined;
  /**
   * Records a percentage, rounded down and kept between 0 and 99: the DMS sets
   * 100 when the job completes. Repeating the last value writes nothing. Throws
   * once the job is aborted.
   */
  reportProgress: (progress: number) => Promise<void>;
  /** Aborted when the job exceeds `maxExecutionTimeMs`. */
  signal: AbortSignal;
}

/** What {@link runExportJob} takes. */
export interface RunExportJobOptions<TContext = unknown> {
  /** The request that starts the job; the job is stored in its tenant. */
  ctx: RequestContext;
  /**
   * The owner of the job, the only user who can read its status or download
   * it. A missing user fails with a 401.
   */
  user: User;
  /**
   * Names what started the job (`"customer-report"`). Pass the same value to
   * `getExportJobStatus` and `downloadExportJob` to refuse a job of another
   * scope, and to `listExportJobs` to list this one alone.
   */
  scope: string;
  /**
   * Stored on the job as JSON. `generate` receives it as passed here, and
   * `isOwnedBy` receives it read back through `contextSchema`.
   */
  context?: TContext;
  /**
   * Base name of the downloaded file, without extension. The download adds the
   * time to it and writes `-` for each character outside `a-z`, `A-Z`, `0-9`,
   * `.`, `_` and `-`.
   */
  filename: string;
  /** Without the leading dot (`csv`). */
  extension: string;
  /** MIME type the file is uploaded and downloaded with. */
  contentType: string;
  /**
   * Id of the delivery mode, `download` by default or `email`. An unknown id
   * fails with a 400.
   */
  delivery?: string;
  /** Client-side path a delivered link points to, required by email delivery. */
  deliveryPath?: string;
  /**
   * Keeps the record and its stored file after a download, until the stale
   * export sweep expires them. Required for scopes exposing a job history or a
   * delivered link, which both outlive the first download.
   */
  retainUntilExpiry?: boolean;
  /** Defaults to 10 minutes. Job is marked failed if `generate` exceeds this. */
  maxExecutionTimeMs?: number;
  /**
   * Writes the file to `localPath`. It runs in the background: `runExportJob`
   * returns its ticket without waiting for it. When it throws or runs past
   * `maxExecutionTimeMs`, the DMS deletes what it wrote and marks the job
   * failed. When its server stops first, a DMS running on the same database
   * marks the job failed, once that server has been silent for
   * `provisioningLease.staleAfterMs`, a minute by default. When none runs, the
   * next one to start does it.
   *
   * A returned summary is stored on the job and surfaced to its consumers.
   * `void` rather than `undefined`, which would reject the generators that
   * report no summary.
   */
  generate: (
    ctx: ExportJobGenerateContext<TContext>,
  ) => Promise<ExportJobResultSummary | void>;
}

/**
 * An access check of your own, run after the owner and scope checks: the
 * context the job was started with is read back through `contextSchema`, and
 * `isOwnedBy` decides on it.
 */
export interface ExportJobContextCheck<TContext> {
  /**
   * A zod schema that reads back the `context` the job was started with,
   * from the JSON it was stored as: `null` for a job started without one, a
   * `Date` as its ISO string. A stored context the schema refuses refuses the
   * job.
   */
  contextSchema: ZodType<TContext, unknown>;
  /** Extra ACL beyond the userId check, on the context `contextSchema` read. */
  isOwnedBy: (record: ExportJob, context: TContext, user: User) => boolean;
}

/** An optional {@link ExportJobContextCheck}: both of its members, or neither. */
export type ExportJobOwnership<TContext = unknown> =
  | ExportJobContextCheck<TContext>
  | { contextSchema?: undefined; isOwnedBy?: undefined };

/**
 * What a status or a download call checks besides the owner of the job, which
 * is always checked first. A job that fails a check is refused with a 403.
 * `scope` refuses a job started under another scope; any scope passes without
 * it.
 */
export type ExportJobAccessOptions<TContext = unknown> =
  ExportJobOwnership<TContext> & { scope?: string };

/** What {@link runExportJob} answers while the export still runs. */
export interface ExportJobTicket {
  /** Pass it to `getExportJobStatus`, then to `downloadExportJob`. */
  jobId: string;
  /** The `extension` the job was started with. */
  extension: string;
  /** The `filename` the job was started with, without the time or extension. */
  filename: string;
}

/** The state of an export job, as its owner reads it. */
export interface ExportJobStatus {
  status: ExportStatus;
  /** Percentage: at most 99 while the job runs, 100 once it completed. */
  progress: number;
  /** Message of the error that failed the job; set on a failed job only. */
  error?: string;
  /** The `filename` the job was started with, without the time or extension. */
  filename?: string;
  /** Without the leading dot (`csv`). */
  extension?: string;
  /**
   * What `generate` returned, once the job completed: it reports whether parts
   * of the export are missing. Absent when `generate` returned nothing.
   */
  result?: ExportJobResultSummary;
  /**
   * When the stale export sweep drops the job and its stored file: one day
   * after the last change of the job. A job still running is not swept.
   */
  expiresAt?: Date;
}

/** One job of the list {@link listExportJobs} answers. */
export interface ExportJobSummary extends ExportJobStatus {
  jobId: string;
  /** The `scope` the job was started with. */
  scope: string;
  createdAt: Date;
}

/** Narrows what {@link listExportJobs} answers. */
export interface ListExportJobsOptions {
  /** Lists the jobs started under this scope; every scope without it. */
  scope?: string;
  /** Most jobs to answer, 20 by default. */
  limit?: number;
}

/**
 * Looks up an export format by id; the DMS ships `csv`. An unknown id fails
 * with a 400.
 */
export const getExporter = InterfaceFunction<(format: string) => Exporter>();

/**
 * Looks up a delivery mode by id; the DMS ships `download` and `email`. An
 * unknown id fails with a 400.
 */
export const getDeliverer =
  InterfaceFunction<(delivery: string) => Deliverer>();

/**
 * The access options a proxy takes: the caller's
 * {@link ExportJobContextCheck} folded into one check that reads the job's
 * context itself, so no context type crosses the proxy.
 */
interface ErasedExportJobAccessOptions {
  scope?: string;
  isOwnedBy?: (record: ExportJob, user: User) => boolean;
}

function eraseAccess<TContext>(
  access: ExportJobAccessOptions<TContext> | undefined,
): ErasedExportJobAccessOptions | undefined {
  if (!access?.isOwnedBy) return access;
  const { contextSchema, isOwnedBy } = access;
  if (!contextSchema) {
    throw new TypeError(
      "An export job access check gives isOwnedBy without the contextSchema it reads the job's context through",
    );
  }
  return {
    scope: access.scope,
    isOwnedBy: (record, user) => {
      const context = readExportJobContext(record, contextSchema);
      return context.success && isOwnedBy(record, context.data, user);
    },
  };
}

/**
 * The proxies behind the generic entry points below. `ImplementInterface`
 * binds a proxy only by walking this subpath's exports, so a module-private
 * proxy is never bound and every call to it waits forever. Not in an
 * `internal` namespace: the `base` barrel already re-exports table-view's.
 *
 * @internal
 */
export const runExportJobProxy =
  InterfaceFunction<(options: RunExportJobOptions) => ExportJobTicket>();

/** @internal */
export const getExportJobStatusProxy =
  InterfaceFunction<
    (
      ctx: RequestContext,
      user: User,
      jobId: string,
      access?: ErasedExportJobAccessOptions,
    ) => ExportJobStatus
  >();

/** @internal */
export const downloadExportJobProxy =
  InterfaceFunction<
    (
      ctx: RequestContext,
      user: User,
      jobId: string,
      access?: ErasedExportJobAccessOptions,
    ) => void
  >();

/**
 * Starts an export job and returns the ticket its caller polls.
 *
 * Once `generate` resolves, the DMS uploads the file to the file storage, marks
 * the job completed, then delivers it. The file and the job are deleted after
 * the first download, unless `retainUntilExpiry` is set.
 *
 * It fails with a 401 without a `user`, and with a 400 on an unknown `delivery`
 * or an email delivery without a `deliveryPath`.
 *
 * A proxy carries no type parameter of its own, so the context type is erased
 * on the way in: `generate` closes over the caller's own `context` and the
 * engine stores it only.
 */
export function runExportJob<TContext = unknown>(
  options: RunExportJobOptions<TContext>,
): Promise<ExportJobTicket> {
  const { context, generate } = options;
  return runExportJobProxy({
    ...options,
    generate: (job) => generate({ ...job, context }),
  });
}

/**
 * The status of an export job its caller may read. The job is looked up in the
 * tenant of the request. A missing job fails with a 404, a job of another user
 * or one `access` refuses with a 403.
 *
 * @throws TypeError, at the call, when `access` gives `isOwnedBy` without
 * `contextSchema`.
 */
export function getExportJobStatus<TContext = unknown>(
  ctx: RequestContext,
  user: User,
  jobId: string,
  access?: ExportJobAccessOptions<TContext>,
): Promise<ExportJobStatus> {
  return getExportJobStatusProxy(ctx, user, jobId, eraseAccess(access));
}

/**
 * Streams a completed export job to the response. Returns once the pipe is
 * started, not once it has drained. When the response closes, the DMS deletes
 * the job and its stored file, unless the job was started with
 * `retainUntilExpiry`.
 *
 * It refuses a caller as `getExportJobStatus` does. A job that is not completed
 * fails with a 400.
 *
 * @throws TypeError, at the call, when `access` gives `isOwnedBy` without
 * `contextSchema`.
 */
export function downloadExportJob<TContext = unknown>(
  ctx: RequestContext,
  user: User,
  jobId: string,
  access?: ExportJobAccessOptions<TContext>,
): Promise<void> {
  return downloadExportJobProxy(ctx, user, jobId, eraseAccess(access));
}

/**
 * Lists the caller's own export jobs in the tenant of the request, most recent
 * first.
 */
export const listExportJobs =
  InterfaceFunction<
    (
      ctx: RequestContext,
      user: User,
      options?: ListExportJobsOptions,
    ) => ExportJobSummary[]
  >();
