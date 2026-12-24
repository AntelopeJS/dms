/**
 * Assembling the archive is DMS behaviour -- it walks the registered
 * contributors, streams their entries into a ZIP and hands the result to the
 * export engine -- so the module implements it and this file declares the
 * entry points a caller needs.
 *
 * @packageDocumentation
 */
import type { RequestContext } from "@antelopejs/interface-api";
import { InterfaceFunction } from "@antelopejs/interface-core";
import type { User } from "../auth/db";
import type { ExportJobResultSummary, ExportJobTicket } from "./export-jobs";

/**
 * The `extension` to give `runExportJob` when its `generate` calls
 * {@link buildTenantExportArchive}. {@link startTenantExportJob} sets it.
 */
export const TENANT_EXPORT_EXTENSION = "zip";
/**
 * The `contentType` to give `runExportJob` when its `generate` calls
 * {@link buildTenantExportArchive}. {@link startTenantExportJob} sets it.
 */
export const TENANT_EXPORT_CONTENT_TYPE = "application/zip";

/** What {@link buildTenantExportArchive} takes. */
export interface BuildTenantExportArchiveOptions {
  tenantId: string;
  /** Scratch file the ZIP is written to, typically the export job's local path. */
  localPath: string;
  /**
   * Handed to every contributor. Aborting it rejects the call instead of
   * yielding a partial archive.
   */
  signal: AbortSignal;
  /** Called after each contributor with the share of them done, 0 to 100. */
  reportProgress?: (progress: number) => Promise<void>;
}

/** What {@link startTenantExportJob} takes. */
export interface StartTenantExportJobOptions {
  /** The request that starts the job. Its tenant is the one exported. */
  ctx: RequestContext;
  /**
   * The owner of the job, the only user who can read its status or download
   * it. A missing user fails with a 401.
   */
  user: User;
  /**
   * Names what started the job. Pass the same value to `getExportJobStatus` and
   * `downloadExportJob` to refuse a job of another scope, and to
   * `listExportJobs` to list this one alone.
   */
  scope: string;
  /**
   * Base name of the downloaded file, without extension. The download adds the
   * time to it and writes `-` for each character outside `a-z`, `A-Z`, `0-9`,
   * `.`, `_` and `-`.
   */
  filename: string;
  /**
   * Id of the delivery mode, `download` by default or `email`. An unknown id
   * fails with a 400.
   */
  delivery?: string;
  /** Client-side path a delivered link points to, required by email delivery. */
  deliveryPath?: string;
  /** Defaults to 10 minutes. The job is marked failed when it runs longer. */
  maxExecutionTimeMs?: number;
}

/**
 * Assembles a tenant's data export as a ZIP holding `manifest.json`, one
 * `modules/<moduleId>.json` per JSON contribution and the heavy entries each
 * contributor streamed in. A failing contributor is recorded in the manifest
 * and yields a partial archive rather than failing the export.
 */
export const buildTenantExportArchive =
  InterfaceFunction<
    (options: BuildTenantExportArchiveOptions) => ExportJobResultSummary
  >();

/**
 * Runs {@link buildTenantExportArchive} as a background export job. The job is
 * retained until expiry: its archive is reachable from a delivered link and
 * from the job history long after the first download. It does not check what
 * `user` may read: guard the route that calls it.
 */
export const startTenantExportJob =
  InterfaceFunction<
    (options: StartTenantExportJobOptions) => ExportJobTicket
  >();
