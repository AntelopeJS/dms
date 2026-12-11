import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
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
import type { JsonValue } from "./json";
import type { TenantExportArchive } from "./tenant-export";

/** The made-up user the check stores, deletes and looks for. */
export interface UserDataSubject {
  userId: string;
  email: string;
  tenantId: string;
}

/**
 * Every table class the module registers with `@RegisterTable`, the tenant
 * ones and the platform ones alike. A table left out is never scanned.
 */
type ModuleTables = readonly (typeof Table)[];

/**
 * What a module declares about the data it keeps on users.
 *
 * - `userData: "erased"`: the module keeps data about users. `store` writes
 *   every kind of row the module keeps about a user, through the module's own
 *   code as in production, so the check can prove `Hook.USER_DELETED` removes
 *   each of them.
 * - `userData: "none"`: the module keeps nothing about users. `store` is
 *   optional: give it to write the module's rows anyway, and the check fails
 *   when one of them names the user.
 */
export type UserDataContract =
  | {
      userData: "erased";
      tables: ModuleTables;
      store(subject: UserDataSubject): Promise<void>;
    }
  | {
      userData: "none";
      tables: ModuleTables;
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

/** Every location in `value` whose key or text holds one of `needles`. */
function findNeedles(
  value: JsonValue,
  needles: readonly string[],
  path: string,
): string[] {
  const holdsNeedle = (text: string) => {
    const lowered = text.toLowerCase();
    return needles.some((needle) => lowered.includes(needle));
  };
  if (isText(value)) return holdsNeedle(value) ? [path] : [];
  if (Array.isArray(value)) {
    return value.flatMap((item, index) =>
      findNeedles(item, needles, `${path}[${index}]`),
    );
  }
  if (!isFields(value)) return [];
  return Object.entries(value).flatMap(([key, item]) => [
    ...(holdsNeedle(key) ? [`${path}.${key}`] : []),
    ...findNeedles(item, needles, `${path}.${key}`),
  ]);
}

async function locateUser(
  tables: readonly ScannedTable[],
  subject: UserDataSubject,
): Promise<string[]> {
  const needles = [subject.userId, subject.email].map((needle) =>
    needle.toLowerCase(),
  );
  const found: string[] = [];
  for (const { tableName, table } of tables) {
    for (const row of await readRows(table, CROSS_INSTANCE)) {
      found.push(...findNeedles(row, needles, tableName));
    }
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
  return findings;
}

/**
 * Checks, against a live stack, what a module erases on `Hook.USER_DELETED`
 * and what it exports for a tenant. Call it from the module's integration
 * suite, the one `ajs module test` boots with the DMS, MongoDB and the module.
 *
 * The check stores a made-up user through `contract.store`, scans every table
 * of `contract.tables` for the user's id and email (in keys, strings, nested
 * objects and arrays, ignoring case), runs the tenant data export, fires
 * `Hook.USER_DELETED` and scans again. It throws one `Error` listing every
 * finding, one per line, and resolves when there are none:
 *
 * - `userData: "erased"` and no row names the user after `store`: the check
 *   proves nothing.
 * - `userData: "none"` and a row names the user after `store`.
 * - A row of a tenant-schema table is missing from the tenant export.
 * - A location still names the user after `Hook.USER_DELETED`.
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
    tenantId: DEFAULT_TENANT_ID,
  };
  const tables = contract.tables.map(describeTable);
  const findings: string[] = [];

  await contract.store?.(subject);

  const stored = await locateUser(tables, subject);
  if (contract.userData === "erased" && stored.length === 0) {
    findings.push(
      "store() wrote no row naming the user, so the check proves nothing",
    );
  }
  if (contract.userData === "none") {
    for (const location of stored) {
      findings.push(
        `${location} names the user although the contract declares userData: "none"`,
      );
    }
  }

  findings.push(...(await checkTenantExport(tables, subject.tenantId)));

  await ExecuteHooks(Hook.USER_DELETED, {
    userId: subject.userId,
    email: subject.email,
    tenantIds: [subject.tenantId],
    reason: "self",
  });

  for (const location of await locateUser(tables, subject)) {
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
