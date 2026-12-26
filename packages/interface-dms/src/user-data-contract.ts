import { randomUUID } from "node:crypto";
import { readdir, readFile, stat } from "node:fs/promises";
import { basename, join } from "node:path";
import { text as readText } from "node:stream/consumers";
import { CROSS_INSTANCE } from "@antelopejs/interface-database";
import {
  DatumStaticMetadata,
  getMetadata,
  type Table,
  type TableTarget,
} from "@antelopejs/interface-database-decorators";
import { z } from "zod";
import { DEFAULT_TENANT_ID, TENANT_SCHEMA_NAME } from "./constants";
import { ExecuteHooks, GetRegisteredHooks, Hook } from "./hooks";
import {
  canAppendEvents,
  readStoredEvents,
  readTenantEvents,
  type TenantStreamEvents,
  waitForAppendedEvents,
} from "./internal/stored-events";
import type { JsonValue } from "./json";
import type { TenantExportArchive } from "./tenant-export";

/** The made-up user the check stores, deletes and looks for. */
export interface UserDataSubject {
  userId: string;
  email: string;
  /** The member's display name, which production users carry in `name`. */
  name: string;
  /** `DEFAULT_TENANT_ID`: store the user's rows and events in that tenant. */
  tenantId: string;
}

/**
 * Every table class the module registers with `@RegisterTable`, the tenant
 * ones and the platform ones alike. A table left out is never scanned.
 */
type ModuleTables = readonly (typeof Table)[];

/**
 * Every path, absolute or relative to the working directory as `fs` resolves
 * it, of a file or a folder where the module writes data outside its tables.
 * A folder counts with every file and folder under it, at any depth. A path
 * left out is never scanned.
 */
type ModuleFiles = readonly string[];

/**
 * The name of every event stream that the tenant export leaves out on purpose,
 * such as one whose figures it holds in another form. The check still looks for
 * the user in them after `Hook.USER_DELETED`.
 */
type UnexportedStreams = readonly string[];

/**
 * What a module declares about the data it keeps on users.
 *
 * - `userData: "erased"`: the module keeps data about users. `store` writes
 *   every kind of row, event and file the module keeps about a user, through
 *   the module's own code as in production, so the check can prove
 *   `Hook.USER_DELETED` removes each of them. `store` builds any member it
 *   writes through from the whole subject, `name` included, as production
 *   members carry one.
 * - `userData: "none"`: the module keeps nothing about users. `store` is
 *   optional: give it to write the module's rows, events and files anyway, and
 *   the check fails when one of them names the user.
 *
 * `files` is optional: a module that keeps user data in files lists them there
 * so the check scans them like it scans `tables`. Event streams need no line:
 * the check finds the ones the running modules declare. `unexportedStreams`
 * names the ones it does not look for in the tenant export.
 */
export type UserDataContract =
  | {
      userData: "erased";
      tables: ModuleTables;
      files?: ModuleFiles;
      unexportedStreams?: UnexportedStreams;
      store(subject: UserDataSubject): Promise<void>;
    }
  | {
      userData: "none";
      tables: ModuleTables;
      files?: ModuleFiles;
      unexportedStreams?: UnexportedStreams;
      store?(subject: UserDataSubject): Promise<void>;
    };

const rowsSchema = z.array(z.object({ _id: z.string() }).catchall(z.json()));

type JsonRow = z.infer<typeof rowsSchema>[number];

interface ScannedTable {
  tableName: string;
  table: typeof Table;
}

function describeTable(table: typeof Table): ScannedTable {
  const metadata = getMetadata(table, DatumStaticMetadata);
  return { tableName: metadata.tableName ?? table.name, table };
}

/** The rows of `target`, as the JSON they serialize to. */
async function readRows(
  table: typeof Table,
  target: TableTarget,
): Promise<JsonRow[]> {
  const rows = await table.table(target).run();
  return rowsSchema.parse(JSON.parse(JSON.stringify(rows)));
}

function isText(value: JsonValue): value is string {
  return typeof value === "string";
}

function isFields(value: JsonValue): value is { [key: string]: JsonValue } {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Whether a text holds the user's id, email or name, ignoring case. */
type NamesUser = (text: string) => boolean;

function namesUserOf(subject: UserDataSubject): NamesUser {
  const needles = [subject.userId, subject.email, subject.name].map((needle) =>
    needle.toLowerCase(),
  );
  return (text) => {
    const lowered = text.toLowerCase();
    return needles.some((needle) => lowered.includes(needle));
  };
}

/** Every location in `value` whose key or text names the user. */
function findNeedles(
  value: JsonValue,
  namesUser: NamesUser,
  path: string,
): string[] {
  if (isText(value)) return namesUser(value) ? [path] : [];
  if (Array.isArray(value)) {
    return value.flatMap((item, index) =>
      findNeedles(item, namesUser, `${path}[${index}]`),
    );
  }
  if (!isFields(value)) return [];
  return Object.entries(value).flatMap(([key, item]) => [
    ...(namesUser(key) ? [`${path}.${key}`] : []),
    ...findNeedles(item, namesUser, `${path}.${key}`),
  ]);
}

/** What `read` resolves to, or `absent` when it fails because the path does not exist. */
async function whenPresent<T>(read: () => Promise<T>, absent: T): Promise<T> {
  try {
    return await read();
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return absent;
    }
    throw error;
  }
}

interface ScannedEntry {
  path: string;
  isFile: boolean;
}

/** The file at `location`, or every file and folder under it. A missing path holds nothing. */
function entriesAt(location: string): Promise<ScannedEntry[]> {
  return whenPresent(async () => {
    const info = await stat(location);
    if (!info.isDirectory()) {
      return [{ path: location, isFile: info.isFile() }];
    }
    const entries = await readdir(location, {
      recursive: true,
      withFileTypes: true,
    });
    return entries.map((entry) => ({
      path: join(entry.parentPath, entry.name),
      isFile: entry.isFile(),
    }));
  }, []);
}

function readTextIfPresent(path: string): Promise<string> {
  return whenPresent(() => readFile(path, "utf8"), "");
}

/** The path of each entry whose name names the user, and `<path>:<line>` of each line of a file that does. */
async function findInFiles(
  locations: readonly string[],
  namesUser: NamesUser,
): Promise<string[]> {
  const found: string[] = [];
  for (const location of locations) {
    for (const { path, isFile } of await entriesAt(location)) {
      if (namesUser(basename(path))) found.push(path);
      if (!isFile) continue;
      const lines = (await readTextIfPresent(path)).split("\n");
      lines.forEach((line, index) => {
        if (namesUser(line)) found.push(`${path}:${index + 1}`);
      });
    }
  }
  return found;
}

async function locateUser(
  tables: readonly ScannedTable[],
  files: ModuleFiles,
  subject: UserDataSubject,
): Promise<string[]> {
  const namesUser = namesUserOf(subject);
  const found: string[] = [];
  for (const { tableName, table } of tables) {
    for (const row of await readRows(table, CROSS_INSTANCE)) {
      found.push(...findNeedles(row, namesUser, tableName));
    }
  }
  found.push(...(await findInFiles(files, namesUser)));
  return found;
}

async function locateUserInEvents(subject: UserDataSubject): Promise<string[]> {
  const namesUser = namesUserOf(subject);
  const found: string[] = [];
  for await (const { location, value } of readStoredEvents()) {
    found.push(...findNeedles(value, namesUser, `event stream ${location}`));
  }
  return found;
}

/** A tenant export archive that keeps what it is given as text. */
function collectingArchive(texts: string[]): TenantExportArchive {
  return {
    addJson: async (_path, data) => {
      texts.push(JSON.stringify(data));
    },
    addStream: async (_path, stream) => {
      texts.push(await readText(stream));
    },
    addFile: async (_path, localPath) => {
      texts.push(await readFile(localPath, "utf8"));
    },
  };
}

async function collectTenantExport(tenantId: string): Promise<{
  text: string;
  findings: string[];
}> {
  const texts: string[] = [];
  const findings: string[] = [];
  for (const { moduleId, handler } of GetRegisteredHooks(
    Hook.TENANT_DATA_EXPORT,
  )) {
    try {
      const contribution = await handler(
        tenantId,
        collectingArchive(texts),
        new AbortController().signal,
      );
      if (contribution) texts.push(JSON.stringify(contribution.data));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      findings.push(
        `tenant export contributor ${moduleId ?? "(unknown module)"} threw: ${message}`,
      );
    }
  }
  return { text: texts.join("\n"), findings };
}

async function checkTenantExport(
  tables: readonly ScannedTable[],
  streams: readonly TenantStreamEvents[],
  tenantId: string,
): Promise<string[]> {
  const { text, findings } = await collectTenantExport(tenantId);
  for (const { tableName, table } of tables) {
    const { schemaName } = getMetadata(table, DatumStaticMetadata);
    if (schemaName !== TENANT_SCHEMA_NAME) continue;
    for (const row of await readRows(table, tenantId)) {
      if (!text.includes(row._id)) {
        findings.push(
          `${tableName} row ${row._id} of tenant ${tenantId} is missing from the tenant export`,
        );
      }
    }
  }
  for (const { stream, ids } of streams) {
    const missing = ids.filter((id) => !text.includes(id));
    if (missing.length > 0) {
      findings.push(
        `event stream ${stream} has ${missing.length} of its ${ids.length} events of tenant ${tenantId} missing from the tenant export, such as ${missing[0]}`,
      );
    }
  }
  return findings;
}

/**
 * Checks, against a live stack, what a module erases on `Hook.USER_DELETED`
 * and what it exports for a tenant. Call it from the module's integration
 * suite, the one `ajs module test` boots with the DMS, MongoDB and the module.
 *
 * The check stores a made-up user through `contract.store`, scans every table
 * of `contract.tables` and every file and folder of `contract.files` for the
 * user's id, email and name (in keys, strings, nested objects and arrays, in
 * file names and in file text, ignoring case), runs the tenant data export,
 * fires `Hook.USER_DELETED` and scans again. It throws one `Error` listing
 * every finding, one per line, and resolves when there are none. A table finding
 * reads `<table>.<field>`. A file finding reads `<path>:<line>` for a line of
 * text that names the user, or `<path>` when the file or folder name does. A
 * declared path that does not exist holds nothing.
 *
 * - `userData: "erased"` and no row, event or file names the user after
 *   `store`: the check proves nothing.
 * - `userData: "none"` and a row, event or file names the user after `store`.
 * - A `Hook.TENANT_DATA_EXPORT` handler of any running module throws.
 * - A row of a tenant-schema table is missing from the tenant export.
 * - An event of a workspace stream is missing from the tenant export, for a
 *   module that depends on `@antelopejs/interface-event-store`. The check
 *   looks for the `_id` of every event the tenant has in the streams of the
 *   running modules, except those of `contract.unexportedStreams`. It does not
 *   look for the rows that rollups kept, which have no id.
 * - A location still names the user after `Hook.USER_DELETED`.
 *
 * After `Hook.USER_DELETED` it also reads the event streams every running
 * module declares, in every workspace, with the rows their rollups kept. An
 * event finding reads `event stream <stream>.<field>`, and one in a kept row
 * `event stream <stream>.<rollup>.<group>`.
 *
 * The DMS's own audit trail, `audit_events`, is read like any other stream.
 * The DMS erases the user from who made a write and from what was written.
 *
 * An event is readable a few seconds after it was appended. When the module
 * depends on `@antelopejs/interface-event-store`, the check waits 5 seconds
 * after `store` and 5 more after `Hook.USER_DELETED`, so give its test 30
 * seconds. Another module's check waits for nothing, and its `store` is judged
 * by its tables and files alone.
 *
 * A `Hook.USER_DELETED` handler that throws rejects the call as is.
 */
export async function assertUserDataContract(
  contract: UserDataContract,
): Promise<void> {
  const uuid = randomUUID();
  const subject: UserDataSubject = {
    userId: `user-data-contract-${uuid}`,
    email: `user-data-contract-${uuid}@example.test`,
    name: `Contract Member ${uuid}`,
    tenantId: DEFAULT_TENANT_ID,
  };
  const tables = contract.tables.map(describeTable);
  const files = contract.files ?? [];
  const findings: string[] = [];

  await contract.store?.(subject);

  const stored = await locateUser(tables, files, subject);
  const appendsEvents = await canAppendEvents();
  if (appendsEvents) {
    await waitForAppendedEvents();
    stored.push(...(await locateUserInEvents(subject)));
  }
  if (contract.userData === "erased" && stored.length === 0) {
    findings.push(
      "store() wrote no row or file naming the user, and no event either, so the check proves nothing",
    );
  }
  if (contract.userData === "none") {
    for (const location of stored) {
      findings.push(
        `${location} names the user although the contract declares userData: "none"`,
      );
    }
  }

  const { unexportedStreams = [] } = contract;
  const streams = appendsEvents ? await readTenantEvents(subject.tenantId) : [];
  findings.push(
    ...(await checkTenantExport(
      tables,
      streams.filter(({ stream }) => !unexportedStreams.includes(stream)),
      subject.tenantId,
    )),
  );

  await ExecuteHooks(Hook.USER_DELETED, {
    userId: subject.userId,
    email: subject.email,
    tenantIds: [subject.tenantId],
    reason: "self",
    deletedAt: new Date(),
  });
  if (appendsEvents) await waitForAppendedEvents();

  for (const location of [
    ...(await locateUser(tables, files, subject)),
    ...(await locateUserInEvents(subject)),
  ]) {
    findings.push(
      `${location} still names the deleted user after USER_DELETED`,
    );
  }

  if (findings.length > 0) {
    throw new Error(
      `User data contract failed:\n${findings.map((finding) => `- ${finding}`).join("\n")}`,
    );
  }
}
