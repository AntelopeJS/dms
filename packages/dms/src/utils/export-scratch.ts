import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { Logging } from "@antelopejs/interface-core/logging";
import { EXPORT_TTL_MS } from "@antelopejs/interface-dms/base/export-jobs";
import { LIFECYCLE_HOLDER_ID } from "@antelopejs/interface-dms/db/internal/lifecycleHolder.model";
import { getProvisioningLeaseConfig } from "../config";
import { failLeftExports } from "./export-jobs";

const PROCESS_DIRECTORY = /^dms-exports-(?<staleAfterMs>\d+)-[\da-f-]{36}$/;
const EARLIER_VERSION_FILE = /^dms-export-[\da-f-]{36}\./;

function ownDirectory(): string {
  const { staleAfterMs } = getProvisioningLeaseConfig();
  return path.join(
    os.tmpdir(),
    `dms-exports-${staleAfterMs}-${LIFECYCLE_HOLDER_ID}`,
  );
}

/** Where this process writes the file of an export, in its own directory, which the export creates. */
export function getExportLocalScratchPath(
  exportId: string,
  extension: string,
): string {
  return path.join(ownDirectory(), `${exportId}.${extension}`);
}

function lastChangeOf(entry: string): number | undefined {
  return fs.statSync(entry, { throwIfNoEntry: false })?.mtimeMs;
}

async function deleteOnceStale(
  directory: string,
  staleAfterMs: number,
  signal: AbortSignal,
): Promise<void> {
  const lastChange = lastChangeOf(directory);
  await delay(staleAfterMs, undefined, { signal, ref: false }).catch(
    () => undefined,
  );
  if (signal.aborted || lastChangeOf(directory) !== lastChange) return;
  await fs.promises.rm(directory, { recursive: true, force: true });
}

async function deleteIfLeft(name: string, signal: AbortSignal): Promise<void> {
  const entry = path.join(os.tmpdir(), name);
  const staleAfterMs = PROCESS_DIRECTORY.exec(name)?.groups?.staleAfterMs;
  if (staleAfterMs) return deleteOnceStale(entry, Number(staleAfterMs), signal);
  if (!EARLIER_VERSION_FILE.test(name)) return;
  const lastChange = lastChangeOf(entry);
  if (lastChange === undefined || Date.now() - lastChange < EXPORT_TTL_MS) {
    return;
  }
  await fs.promises.rm(entry, { force: true });
}

async function deleteLeftFiles(signal: AbortSignal): Promise<void> {
  const names = await fs.promises.readdir(os.tmpdir());
  await Promise.all(
    names.map((name) =>
      deleteIfLeft(name, signal).catch((error: unknown) => {
        Logging.Warn(
          `[DMS] could not delete '${name}', which a stopped server left in the temporary directory:`,
          error,
        );
      }),
    ),
  );
}

/**
 * Shows the other processes of the machine that this one runs, by touching the
 * directory of its exports every `renewEveryMs`, and deletes the directories
 * that nothing touches any more. Containers and other projects can share the
 * temporary directory, so neither a process ID nor the database tells whose
 * process stopped. The files of earlier versions, which had no directory to
 * touch, go once they are older than a stored export gets. While it runs, the
 * jobs of the servers that stop fail.
 *
 * @returns Stops touching the directory of this process, and deletes it
 */
export function holdExportScratch(): () => Promise<void> {
  const directory = ownDirectory();
  const stopping = new AbortController();
  let renewal = Promise.resolve();
  const timer = setInterval(() => {
    if (!fs.existsSync(directory)) return;
    const now = new Date();
    renewal = fs.promises
      .utimes(directory, now, now)
      .catch((error: unknown) => {
        Logging.Error(
          `[DMS] could not touch '${directory}'; another server of this machine may delete the running exports it holds:`,
          error,
        );
      });
  }, getProvisioningLeaseConfig().renewEveryMs).unref();
  const cleanups = [deleteLeftFiles, failLeftExports].map((cleanUp) =>
    cleanUp(stopping.signal).catch((error: unknown) => {
      Logging.Error(
        "[DMS] could not clean up the exports of stopped servers:",
        error,
      );
    }),
  );
  return async () => {
    clearInterval(timer);
    stopping.abort();
    await Promise.all([renewal, ...cleanups]);
    await fs.promises
      .rm(directory, { recursive: true, force: true })
      .catch((error: unknown) => {
        Logging.Error(
          `[DMS] could not delete '${directory}', which the next start deletes:`,
          error,
        );
      });
  };
}
