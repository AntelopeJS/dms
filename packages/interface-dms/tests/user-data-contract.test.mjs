import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, test } from "node:test";
import { Readable } from "node:stream";
import { internal as runtime } from "@antelopejs/interface-core/internal";
import { CROSS_INSTANCE } from "@antelopejs/interface-database";
import {
  RegisterTable,
  Table,
} from "@antelopejs/interface-database-decorators";
import { DEFAULT_TENANT_ID, TENANT_SCHEMA_NAME } from "../dist/constants.js";
import {
  Hook,
  RegisterHook,
  RegisterTenantDataExportContributor,
  UnregisterHook,
} from "../dist/hooks.js";
import { assertUserDataContract } from "../dist/user-data-contract.js";

/** @typedef {import("../dist/user-data-contract.js").UserDataSubject} Subject */
/** @typedef {Record<string, string | object>} Row */

const PLATFORM_SCHEMA = "test-platform";

runtime.testStubMode = true;

/** @type {Array<() => void>} */
let releases = [];

afterEach(() => {
  for (const release of releases) release();
  releases = [];
});

/**
 * @param {(payload: import("../dist/hooks.js").UserDeletedHookPayload) => unknown} handler
 */
function onUserDeleted(handler) {
  RegisterHook(Hook.USER_DELETED, handler);
  releases.push(() => UnregisterHook(Hook.USER_DELETED, handler));
}

/**
 * @param {string} moduleId
 * @param {import("../dist/hooks.js").HookHandler<Hook.TENANT_DATA_EXPORT>} handler
 */
function exportsTenant(moduleId, handler) {
  RegisterTenantDataExportContributor(moduleId, handler);
  releases.push(() => UnregisterHook(Hook.TENANT_DATA_EXPORT, handler));
}

/**
 * A table class whose reads come from memory: each row belongs to an instance,
 * and `CROSS_INSTANCE` reads them all.
 *
 * @param {string} name
 * @param {string} schema
 */
function memoryTable(name, schema = TENANT_SCHEMA_NAME) {
  /** @type {Array<{ instance: string; row: Row }>} */
  const rows = [];
  /** @param {string} target */
  const read = (target) =>
    rows
      .filter(
        ({ instance }) => target === CROSS_INSTANCE || instance === target,
      )
      .map(({ row }) => structuredClone(row));
  class Memory extends Table {
    /** @param {string} target */
    static table(target = DEFAULT_TENANT_ID) {
      return { run: async () => read(target) };
    }
  }
  RegisterTable(name, schema)(Memory);
  return {
    table: Memory,
    read,
    /**
     * @param {Row} row
     * @param {string} instance
     */
    insert: (row, instance = DEFAULT_TENANT_ID) => rows.push({ instance, row }),
    /** @param {(row: Row) => boolean} match */
    deleteWhere: (match) => {
      for (let index = rows.length - 1; index >= 0; index--) {
        if (match(rows[index].row)) rows.splice(index, 1);
      }
    },
  };
}

/**
 * The message the check fails with, or an empty text when it passes.
 *
 * @param {Promise<void>} check
 * @returns {Promise<string>}
 */
const failureOf = (check) =>
  check.then(
    () => "",
    (/** @type {unknown} */ error) =>
      error instanceof Error ? error.message : "",
  );

/**
 * A module that keeps a favorite per user, in the shape of dms-media: a
 * `userId` field and a `createdBy` field.
 *
 * @param {{ erases: boolean; exportsRows: boolean }} behaviour
 */
function mediaModule({ erases, exportsRows }) {
  const favorites = memoryTable("media_favorites");
  if (erases) {
    onUserDeleted(({ userId }) =>
      favorites.deleteWhere(
        (row) => row.userId === userId || row.createdBy === userId,
      ),
    );
  }
  exportsTenant("media", async (tenantId) => ({
    moduleId: "media",
    data: exportsRows ? favorites.read(tenantId) : [],
  }));
  return {
    userData: /** @type {const} */ ("erased"),
    tables: [favorites.table],
    /** @param {Subject} subject */
    store: async ({ userId, tenantId }) => {
      favorites.insert({ _id: "fav-1", userId, createdBy: userId }, tenantId);
    },
  };
}

await test("passes a module that erases and exports every row it keeps; fails an implementation that reports a finding against a correct module", async () => {
  await assertUserDataContract(
    mediaModule({ erases: true, exportsRows: true }),
  );
  assert.ok(true);
});

await test("names <table>.<field> of each field a USER_DELETED handler leaves behind; fails an implementation that checks one field or stops at the first", async () => {
  const favorites = memoryTable("media_favorites");
  onUserDeleted(({ userId }) =>
    favorites.deleteWhere((row) => row.userId === userId),
  );
  exportsTenant("media", async (tenantId) => ({
    moduleId: "media",
    data: favorites.read(tenantId),
  }));
  const result = await failureOf(
    assertUserDataContract({
      userData: "erased",
      tables: [favorites.table],
      /** @param {Subject} subject */
      store: async ({ userId, tenantId }) => {
        favorites.insert({ _id: "fav-1", userId }, tenantId);
        favorites.insert({ _id: "fav-2", createdBy: userId }, tenantId);
      },
    }),
  );
  assert.match(
    result,
    /media_favorites\.createdBy still names the deleted user after USER_DELETED/,
  );
  assert.doesNotMatch(result, /media_favorites\.userId still names/);
});

await test("names both fields when the module erases nothing; fails an implementation that reports one finding per table", async () => {
  const result = await failureOf(
    assertUserDataContract(mediaModule({ erases: false, exportsRows: true })),
  );
  assert.match(result, /media_favorites\.userId still names/);
  assert.match(result, /media_favorites\.createdBy still names/);
});

await test("finds an email in a nested field and in an array, in another case; fails an implementation that reads only top-level strings or compares case-sensitively", async () => {
  const audit = memoryTable("audit_log");
  exportsTenant("audit", async (tenantId) => ({
    moduleId: "audit",
    data: audit.read(tenantId),
  }));
  const result = await failureOf(
    assertUserDataContract({
      userData: "erased",
      tables: [audit.table],
      /** @param {Subject} subject */
      store: async ({ email, tenantId }) => {
        audit.insert(
          {
            _id: "log-1",
            actor: { contact: { mail: email.toUpperCase() } },
            recipients: ["someone@example.test", email],
          },
          tenantId,
        );
      },
    }),
  );
  assert.match(result, /audit_log\.actor\.contact\.mail still names/);
  assert.match(result, /audit_log\.recipients\[1\] still names/);
  assert.doesNotMatch(result, /recipients\[0\]/);
});

await test("finds the user in an object key; fails an implementation that reads values only", async () => {
  const usage = memoryTable("usage");
  exportsTenant("usage", async (tenantId) => ({
    moduleId: "usage",
    data: usage.read(tenantId),
  }));
  const result = await failureOf(
    assertUserDataContract({
      userData: "erased",
      tables: [usage.table],
      /** @param {Subject} subject */
      store: async ({ userId, tenantId }) => {
        usage.insert(
          { _id: "usage-1", countsByUser: { [userId]: 3 } },
          tenantId,
        );
      },
    }),
  );
  assert.match(
    result,
    /usage\.countsByUser\.user-data-contract-\S+ still names the deleted user/,
  );
});

await test("finds the member's display name in a column; fails an implementation that scans only the id and email", async () => {
  const templates = memoryTable("templates");
  onUserDeleted(({ userId, email }) =>
    templates.deleteWhere(
      (row) => row.ownerId === userId || row.updatedBy === email,
    ),
  );
  exportsTenant("templates", async (tenantId) => ({
    moduleId: "templates",
    data: templates.read(tenantId),
  }));
  const result = await failureOf(
    assertUserDataContract({
      userData: "erased",
      tables: [templates.table],
      /** @param {Subject} subject */
      store: async ({ userId, name, tenantId }) => {
        templates.insert({ _id: "tpl-1", ownerId: userId }, tenantId);
        templates.insert({ _id: "tpl-2", updatedBy: name }, tenantId);
      },
    }),
  );
  assert.match(
    result,
    /templates\.updatedBy still names the deleted user after USER_DELETED/,
  );
  assert.doesNotMatch(result, /templates\.ownerId/);
});

await test('fails "erased" when store writes nothing; fails an implementation that lets a check that proved nothing pass', async () => {
  const favorites = memoryTable("media_favorites");
  const result = await failureOf(
    assertUserDataContract({
      userData: "erased",
      tables: [favorites.table],
      store: async () => {},
    }),
  );
  assert.match(result, /store\(\) wrote no row or file naming the user/);
});

await test('fails "none" whose store writes a row naming the user; fails an implementation that trusts the declaration', async () => {
  const sessions = memoryTable("sessions");
  exportsTenant("sessions", async (tenantId) => ({
    moduleId: "sessions",
    data: sessions.read(tenantId),
  }));
  const result = await failureOf(
    assertUserDataContract({
      userData: "none",
      tables: [sessions.table],
      /** @param {Subject} subject */
      store: async ({ userId, tenantId }) => {
        sessions.insert({ _id: "session-1", userId }, tenantId);
      },
    }),
  );
  assert.match(
    result,
    /sessions\.userId names the user although the contract declares userData: "none"/,
  );
});

await test('passes "none" with no tables; fails an implementation that requires a row to exist', async () => {
  await assertUserDataContract({ userData: "none", tables: [] });
  assert.ok(true);
});

await test('passes "none" whose rows never name the user; fails an implementation that flags every row', async () => {
  const settings = memoryTable("settings");
  exportsTenant("settings", async (tenantId) => ({
    moduleId: "settings",
    data: settings.read(tenantId),
  }));
  await assertUserDataContract({
    userData: "none",
    tables: [settings.table],
    /** @param {Subject} subject */
    store: async ({ tenantId }) => {
      settings.insert({ _id: "settings-1", theme: "dark" }, tenantId);
    },
  });
  assert.ok(true);
});

await test("fails a tenant-schema row missing from the export; fails an implementation that never reads the tenant tables", async () => {
  const result = await failureOf(
    assertUserDataContract(mediaModule({ erases: true, exportsRows: false })),
  );
  assert.match(
    result,
    /media_favorites row fav-1 of tenant default is missing from the tenant export/,
  );
});

await test("counts what addJson, addStream and addFile wrote as exported; fails an implementation that reads only the returned contribution", async () => {
  const notes = memoryTable("notes");
  const directory = await mkdtemp(join(tmpdir(), "user-data-contract-"));
  const file = join(directory, "note-3.txt");
  await writeFile(file, "note-3");
  exportsTenant("notes", async (_tenantId, archive) => {
    await archive.addJson("one.json", { id: "note-1" });
    await archive.addStream("two.txt", Readable.from(["note-", "2"]));
    await archive.addFile("three.txt", file);
  });
  await assertUserDataContract({
    userData: "none",
    tables: [notes.table],
    /** @param {Subject} subject */
    store: async ({ tenantId }) => {
      for (const id of ["note-1", "note-2", "note-3"]) {
        notes.insert({ _id: id }, tenantId);
      }
    },
  });
  assert.ok(true);
});

await test("does not require a row of a non-tenant schema in the export; fails an implementation that checks every table", async () => {
  const platform = memoryTable("platform_flags", PLATFORM_SCHEMA);
  await assertUserDataContract({
    userData: "none",
    tables: [platform.table],
    store: async () => {
      platform.insert({ _id: "flag-1", enabled: "yes" });
    },
  });
  assert.ok(true);
});

await test("names the contributor that throws; fails an implementation that lets it pass or hides its module", async () => {
  exportsTenant("broken-module", async () => {
    throw new Error("archive offline");
  });
  const result = await failureOf(
    assertUserDataContract({
      userData: "none",
      tables: [],
    }),
  );
  assert.match(
    result,
    /tenant export contributor broken-module threw: archive offline/,
  );
});

await test("reports every finding in one error, one line each; fails an implementation that stops at the first", async () => {
  const result = await failureOf(
    assertUserDataContract(mediaModule({ erases: false, exportsRows: false })),
  );
  const lines = result.split("\n").filter((line) => line.startsWith("- "));
  assert.equal(lines.length, 3);
});

await test("lets a USER_DELETED handler that throws reject the check; fails an implementation that swallows it", async () => {
  onUserDeleted(() => {
    throw new Error("erasure failed");
  });
  const result = await failureOf(
    assertUserDataContract({
      userData: "none",
      tables: [],
    }),
  );
  assert.equal(result, "erasure failed");
});

await test("hands USER_DELETED the user it stored, deleted after the store; fails an implementation that deletes another user, or dates the deletion before the data", async () => {
  /** @type {import("../dist/hooks.js").UserDeletedHookPayload[]} */
  const payloads = [];
  /** @type {string[]} */
  const stored = [];
  let storedAt = Number.POSITIVE_INFINITY;
  onUserDeleted((payload) => {
    payloads.push(payload);
  });
  await assertUserDataContract({
    userData: "none",
    tables: [],
    /** @param {Subject} subject */
    store: async ({ userId }) => {
      stored.push(userId);
      storedAt = Date.now();
    },
  });
  const deletedAt = payloads[0]?.deletedAt;
  assert.ok(deletedAt && deletedAt.getTime() >= storedAt);
  assert.deepEqual(payloads, [
    {
      userId: stored[0],
      email: `${stored[0]}@example.test`,
      tenantIds: [DEFAULT_TENANT_ID],
      reason: "self",
      deletedAt,
    },
  ]);
});

const freshFolder = () => mkdtemp(join(tmpdir(), "user-data-contract-"));

await test("passes an erased module that keeps its data only in files; fails an implementation that counts only table rows as proof that store wrote something", async () => {
  const folder = await freshFolder();
  const conversation = join(folder, "conversation.json");
  onUserDeleted(() => rm(conversation, { force: true }));
  await assertUserDataContract({
    userData: "erased",
    tables: [],
    files: [folder],
    /** @param {Subject} subject */
    store: async ({ userId }) => {
      await writeFile(conversation, JSON.stringify({ owner: userId }));
    },
  });
  assert.ok(true);
});

await test("names <file>:<line> of the one line a USER_DELETED handler leaves in a nested file, in another case; fails an implementation that scans only tables, reads only the top level of a folder, compares case-sensitively, or reports the file without its line", async () => {
  const folder = await freshFolder();
  const file = join(folder, "transcripts", "2026", "session.jsonl");
  const result = await failureOf(
    assertUserDataContract({
      userData: "erased",
      tables: [],
      files: [folder],
      /** @param {Subject} subject */
      store: async ({ email }) => {
        await mkdir(join(folder, "transcripts", "2026"), { recursive: true });
        await writeFile(
          file,
          [
            '{"role":"system"}',
            JSON.stringify({ role: "user", from: email.toUpperCase() }),
            '{"role":"assistant"}',
          ].join("\n"),
        );
      },
    }),
  );
  assert.ok(
    result.includes(
      `${file}:2 still names the deleted user after USER_DELETED`,
    ),
    result,
  );
  assert.ok(!result.includes(`${file}:1`), result);
  assert.ok(!result.includes(`${file}:3`), result);
});

await test("names the path of a file or folder called after the user, and not the entries under that folder; fails an implementation that reads only file contents or matches the user against the full path", async () => {
  const folder = await freshFolder();
  let file = "";
  let userFolder = "";
  const result = await failureOf(
    assertUserDataContract({
      userData: "erased",
      tables: [],
      files: [folder],
      /** @param {Subject} subject */
      store: async ({ userId }) => {
        file = join(folder, `changes-${userId}.json`);
        await writeFile(file, "{}");
        userFolder = join(folder, userId);
        await mkdir(userFolder);
        await writeFile(join(userFolder, "attachment.txt"), "{}");
      },
    }),
  );
  assert.ok(
    result.includes(`${file} still names the deleted user after USER_DELETED`),
    result,
  );
  assert.ok(
    result.includes(
      `${userFolder} still names the deleted user after USER_DELETED`,
    ),
    result,
  );
  assert.ok(!result.includes(join(userFolder, "attachment.txt")), result);
});

await test('fails "none" whose store writes a file naming the user; fails an implementation that scans files only after USER_DELETED', async () => {
  const folder = await freshFolder();
  const file = join(folder, "notes.txt");
  onUserDeleted(() => rm(file, { force: true }));
  const result = await failureOf(
    assertUserDataContract({
      userData: "none",
      tables: [],
      files: [folder],
      /** @param {Subject} subject */
      store: async ({ userId }) => {
        await writeFile(file, `owner: ${userId}`);
      },
    }),
  );
  assert.ok(
    result.includes(
      `${file}:1 names the user although the contract declares userData: "none"`,
    ),
    result,
  );
});

await test('passes "none" declaring a path that never exists; fails an implementation that throws on a missing path', async () => {
  const folder = await freshFolder();
  await assertUserDataContract({
    userData: "none",
    tables: [],
    files: [join(folder, "not-created-yet"), join(folder, "gone.json")],
  });
  assert.ok(true);
});
