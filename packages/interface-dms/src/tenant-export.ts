import type { Readable } from "node:stream";
import type { JsonValue } from "./json";

/**
 * Sink handed to `Hook.TENANT_DATA_EXPORT` contributors.
 *
 * Entry paths are namespaced with `modules/<moduleId>/` by the implementation,
 * so a contributor never has to guard against another module's paths. Every
 * method resolves only once the archiver has consumed the entry: awaiting them
 * is what propagates the archiver's back-pressure to the producer and keeps
 * memory flat whatever the exported volume.
 *
 * Every `path` is relative to that folder. Its empty, `.` and `..` segments are
 * dropped, and a path left with nothing is rejected. A method called after the
 * handler settled rejects.
 */
export interface TenantExportArchive {
  /** Serializes `data` as a JSON entry. */
  addJson(path: string, data: JsonValue): Promise<void>;
  /**
   * Adds an artifact already materialized on disk. Rejects when nothing exists
   * at `localPath`.
   */
  addFile(path: string, localPath: string): Promise<void>;
  /** Adds a remote or generated dump without ever holding it in memory. */
  addStream(path: string, stream: Readable): Promise<void>;
}

/**
 * JSON payload of a contributor, written to `modules/<moduleId>.json`.
 * Returning nothing is valid for contributors that only write archive entries.
 */
export interface TenantDataExportContribution {
  /**
   * Names the module in the contribution only. The archive files the entries
   * under the id the DMS knows the module by, and the manifest records this one
   * as `declaredModuleId` when the two differ.
   */
  moduleId: string;
  /** Written as indented JSON, so it must be serializable. */
  data: unknown;
}

/** Per-contributor outcome, as recorded in the archive manifest. */
export interface TenantExportModuleReport {
  /**
   * The id the archive files the module's entries under. Each character outside
   * letters, digits, `.`, `_` and `-` is written `-`. A module without an id is
   * named `module-<index>`, and an id already taken gets `-2`, then `-3`.
   */
  moduleId: string;
  /** Present when the returned contribution used another id than the archive one. */
  declaredModuleId?: string;
  /**
   * Full paths in the ZIP of what the handler added through the archive. The
   * `modules/<moduleId>.json` of a returned contribution is not listed. A
   * failed contributor keeps the entries it added before the failure.
   */
  entries: string[];
  failed: boolean;
  /** Message of the failure; set only when `failed` is `true`. */
  error?: string;
}

/** Content of the `manifest.json` at the root of the archive. */
export interface TenantExportManifest {
  tenantId: string;
  /** ISO 8601 date and time, in UTC. */
  exportedAt: string;
  /** True when at least one contributor failed and its data is missing. */
  partial: boolean;
  /** One report per contributor, in the order the handlers ran. */
  modules: TenantExportModuleReport[];
}
