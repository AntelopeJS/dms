import fs from "node:fs";
import path from "node:path";
import type { Readable } from "node:stream";
import { finished, pipeline } from "node:stream/promises";
import { Logging } from "@antelopejs/interface-core/logging";
import {
  GetRegisteredHooks,
  Hook,
  type RegisteredHook,
  type TenantDataExportContribution,
  type TenantExportArchive,
  type TenantExportManifest,
  type TenantExportModuleReport,
} from "@antelopejs/interface-dms/hooks";
import ZipStream, { type FileDataInput } from "zip-stream";
import type {
  ExportJobResultSummary,
  ExportJobTicket,
} from "@antelopejs/interface-dms/base/export-jobs";
import type {
  BuildTenantExportArchiveOptions,
  StartTenantExportJobOptions,
} from "@antelopejs/interface-dms/base/tenant-export-archive";
import {
  TENANT_EXPORT_CONTENT_TYPE,
  TENANT_EXPORT_EXTENSION,
} from "@antelopejs/interface-dms/base/tenant-export-archive";
import { runExportJob } from "./export-jobs-run";

export type {
  BuildTenantExportArchiveOptions,
  StartTenantExportJobOptions,
} from "@antelopejs/interface-dms/base/tenant-export-archive";

const ABORTED_MESSAGE = "Tenant export aborted";
const MANIFEST_ENTRY = "manifest.json";
const MODULES_DIRECTORY = "modules";
const JSON_INDENT = 2;
const JSON_EXTENSION = "json";
const MODULE_ID_ILLEGAL_CHARS = /[^a-zA-Z0-9._-]/g;
const MODULE_ID_REPLACEMENT = "-";
const UNNAMED_MODULE_ID = "module";
const PATH_SEPARATORS = /[\\/]+/;
const TRAVERSAL_SEGMENTS: readonly string[] = [".", ".."];
const FULL_PROGRESS = 100;
const DEDUPE_START_SUFFIX = 2;
const GENERATED_ENTRY_MODE = 0o644;

type TenantExportContributor = RegisteredHook<Hook.TENANT_DATA_EXPORT>;

class ExportArchiveWriter {
  private readonly archive = new ZipStream();
  private readonly closed: Promise<void>;
  private queue: Promise<void> = Promise.resolve();
  private failure: unknown;

  constructor(
    localPath: string,
    private readonly signal: AbortSignal,
  ) {
    this.archive.on("error", (error) => {
      this.failure ??= error;
    });
    this.closed = pipeline(this.archive, fs.createWriteStream(localPath), {
      signal,
    });
    this.closed.catch((error: unknown) => {
      this.failure ??= error;
    });
  }

  throwIfAborted(): void {
    if (this.signal.aborted) {
      throw this.signal.reason ?? new Error(ABORTED_MESSAGE);
    }
  }

  /**
   * A broken zip stream cannot be recovered from, so it fails the export rather
   * than yielding an archive that claims to be merely partial.
   */
  assertUsable(): void {
    if (this.failure) {
      throw this.failure;
    }
  }

  /** Adds a JSON entry, `text` being the JSON already serialized. */
  appendJsonText(name: string, text: string): Promise<void> {
    const payload = Buffer.from(text);
    return this.append({ name, mode: GENERATED_ENTRY_MODE }, () => payload);
  }

  /** The stream may fail while the entries before it are written: its error is thrown at its turn. */
  appendStream(name: string, stream: Readable): Promise<void> {
    stream.on("error", () => undefined);
    return this.append({ name, mode: GENERATED_ENTRY_MODE }, () => {
      if (stream.errored) throw stream.errored;
      return stream;
    });
  }

  async appendFile(name: string, localPath: string): Promise<void> {
    await fs.promises.stat(localPath);
    const stats = await fs.promises.lstat(localPath);
    const data = { name, mode: stats.mode, date: stats.mtime };
    if (stats.isSymbolicLink()) {
      const directory = path.dirname(localPath);
      const target = await fs.promises.readlink(localPath);
      const linkname = path.relative(
        directory,
        path.resolve(directory, target),
      );
      return this.append({ ...data, type: "symlink", linkname }, () =>
        Buffer.alloc(0),
      );
    }
    return this.append(data, () =>
      fs.createReadStream(localPath, { signal: this.signal }),
    );
  }

  async finalize(): Promise<void> {
    await this.queue;
    this.throwIfAborted();
    this.assertUsable();
    this.archive.finish();
    await this.closed.catch((error: unknown) => {
      this.throwIfAborted();
      throw error;
    });
  }

  destroy(): void {
    this.archive.destroy();
  }

  /**
   * Resolves only once the archive has consumed the entry, so a producer
   * awaiting it inherits the archive's back-pressure instead of buffering.
   */
  private append(
    data: FileDataInput,
    openSource: () => Buffer | Readable,
  ): Promise<void> {
    const written = this.queue.then(() => this.write(data, openSource));
    this.queue = written.catch(() => undefined);
    return written;
  }

  private async write(
    data: FileDataInput,
    openSource: () => Buffer | Readable,
  ): Promise<void> {
    this.throwIfAborted();
    this.assertUsable();
    const source = openSource();
    const consumed = new Promise<void>((resolve, reject) => {
      this.archive.once("error", reject);
      this.archive.entry(source, data, (error) => {
        this.archive.off("error", reject);
        if (error) reject(error);
        else resolve();
      });
    });
    const ended = Buffer.isBuffer(source)
      ? undefined
      : finished(source, { writable: false });
    try {
      await Promise.all([consumed, ended]);
    } catch (error) {
      this.throwIfAborted();
      this.failure ??= error;
      throw error;
    }
  }
}

class ScopedTenantExportArchive implements TenantExportArchive {
  readonly entries: string[] = [];
  private closed = false;

  constructor(
    private readonly writer: ExportArchiveWriter,
    private readonly moduleId: string,
  ) {}

  close(): void {
    this.closed = true;
  }

  addJson(
    path: string,
    data: Parameters<TenantExportArchive["addJson"]>[1],
  ): Promise<void> {
    return this.add(path, (name) =>
      this.writer.appendJsonText(name, JSON.stringify(data, null, JSON_INDENT)),
    );
  }

  addFile(path: string, localPath: string): Promise<void> {
    return this.add(path, (name) => this.writer.appendFile(name, localPath));
  }

  addStream(path: string, stream: Readable): Promise<void> {
    return this.add(path, (name) => this.writer.appendStream(name, stream));
  }

  private async add(
    path: string,
    append: (name: string) => Promise<void>,
  ): Promise<void> {
    if (this.closed) {
      throw new Error(
        `Tenant export archive for '${this.moduleId}' is no longer writable`,
      );
    }
    const name = this.resolveEntryName(path);
    await append(name);
    this.entries.push(name);
  }

  private resolveEntryName(path: string): string {
    const segments = path
      .split(PATH_SEPARATORS)
      .filter(
        (segment) => segment !== "" && !TRAVERSAL_SEGMENTS.includes(segment),
      );
    if (segments.length === 0) {
      throw new Error(`Invalid tenant export archive path: '${path}'`);
    }
    return [MODULES_DIRECTORY, this.moduleId, ...segments].join("/");
  }
}

function sanitizeModuleId(moduleId: string): string {
  return moduleId.replace(MODULE_ID_ILLEGAL_CHARS, MODULE_ID_REPLACEMENT);
}

function resolveModuleIds(contributors: TenantExportContributor[]): string[] {
  const taken = new Set<string>();
  return contributors.map((contributor, index) => {
    const base = sanitizeModuleId(
      contributor.moduleId ?? `${UNNAMED_MODULE_ID}-${index}`,
    );
    let candidate = base;
    let suffix = DEDUPE_START_SUFFIX;
    while (taken.has(candidate)) {
      candidate = `${base}-${suffix}`;
      suffix++;
    }
    taken.add(candidate);
    return candidate;
  });
}

async function writeContribution(
  writer: ExportArchiveWriter,
  moduleId: string,

  contribution: TenantDataExportContribution | void,
): Promise<string | undefined> {
  if (!contribution) return undefined;
  await writer.appendJsonText(
    `${MODULES_DIRECTORY}/${moduleId}.${JSON_EXTENSION}`,
    JSON.stringify(contribution.data, null, JSON_INDENT),
  );
  return contribution.moduleId === moduleId ? undefined : contribution.moduleId;
}

async function collectContribution(
  scoped: ScopedTenantExportArchive,
  contributor: TenantExportContributor,
  options: BuildTenantExportArchiveOptions,
) {
  try {
    return await contributor.handler(options.tenantId, scoped, options.signal);
  } finally {
    scoped.close();
  }
}

async function runContributor(
  writer: ExportArchiveWriter,
  moduleId: string,
  contributor: TenantExportContributor,
  options: BuildTenantExportArchiveOptions,
): Promise<TenantExportModuleReport> {
  const scoped = new ScopedTenantExportArchive(writer, moduleId);
  try {
    const contribution = await collectContribution(
      scoped,
      contributor,
      options,
    );
    const declaredModuleId = await writeContribution(
      writer,
      moduleId,
      contribution,
    );
    return {
      moduleId,
      declaredModuleId,
      entries: scoped.entries,
      failed: false,
    };
  } catch (error) {
    writer.throwIfAborted();
    writer.assertUsable();
    Logging.Error(
      `[dms] tenant data export contributor '${moduleId}' failed:`,
      error,
    );
    return {
      moduleId,
      entries: scoped.entries,
      failed: true,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

async function runContributors(
  writer: ExportArchiveWriter,
  options: BuildTenantExportArchiveOptions,
): Promise<TenantExportModuleReport[]> {
  const contributors = GetRegisteredHooks(Hook.TENANT_DATA_EXPORT);
  const moduleIds = resolveModuleIds(contributors);
  const reports: TenantExportModuleReport[] = [];
  for (const [index, contributor] of contributors.entries()) {
    writer.throwIfAborted();
    reports.push(
      await runContributor(writer, moduleIds[index], contributor, options),
    );
    await options.reportProgress?.(
      ((index + 1) / contributors.length) * FULL_PROGRESS,
    );
  }
  return reports;
}

function buildManifest(
  tenantId: string,
  reports: TenantExportModuleReport[],
): TenantExportManifest {
  return {
    tenantId,
    exportedAt: new Date().toISOString(),
    partial: reports.some((report) => report.failed),
    modules: reports,
  };
}

function summarize(
  reports: TenantExportModuleReport[],
): ExportJobResultSummary {
  const failures = reports
    .filter((report) => report.failed)
    .map((report) => ({
      source: report.moduleId,
      error: report.error ?? "",
    }));
  return { partial: failures.length > 0, failures };
}

/**
 * Assembles a tenant's data export as a ZIP holding `manifest.json`, one
 * `modules/<moduleId>.json` per JSON contribution and the heavy entries each
 * contributor streamed in. Contributors run serially so the archive applies
 * back-pressure to a single producer at a time; a failing one is recorded in
 * the manifest and yields a partial archive rather than failing the export.
 */
export async function buildTenantExportArchive(
  options: BuildTenantExportArchiveOptions,
): Promise<ExportJobResultSummary> {
  const writer = new ExportArchiveWriter(options.localPath, options.signal);
  try {
    const reports = await runContributors(writer, options);
    await writer.appendJsonText(
      MANIFEST_ENTRY,
      JSON.stringify(
        buildManifest(options.tenantId, reports),
        null,
        JSON_INDENT,
      ),
    );
    await writer.finalize();
    return summarize(reports);
  } catch (error) {
    writer.destroy();
    throw error;
  }
}

/**
 * Runs {@link buildTenantExportArchive} as a background export job. The job is
 * retained until expiry: its archive is reachable from a delivered link and
 * from the job history long after the first download.
 */
export function startTenantExportJob(
  options: StartTenantExportJobOptions,
): Promise<ExportJobTicket> {
  return runExportJob({
    ...options,
    extension: TENANT_EXPORT_EXTENSION,
    contentType: TENANT_EXPORT_CONTENT_TYPE,
    retainUntilExpiry: true,
    generate: ({ tenantId, localPath, signal, reportProgress }) =>
      buildTenantExportArchive({
        tenantId,
        localPath,
        signal,
        reportProgress,
      }),
  });
}
