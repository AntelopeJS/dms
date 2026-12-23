import { strict as assert } from "node:assert";
import { existsSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { mock } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { CROSS_INSTANCE } from "@antelopejs/interface-database";
import { GetModel } from "@antelopejs/interface-database-decorators";
import * as storage from "@antelopejs/interface-file-storage";
import { bindVerifiedRequestIdentity } from "@antelopejs/interface-dms/auth";
import { UserModel } from "@antelopejs/interface-dms/auth/db";
import { ExportStatus } from "@antelopejs/interface-dms/base/types/export-status";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import { TenantModel } from "@antelopejs/interface-dms/db";
import { ExportJobModel } from "@antelopejs/interface-dms/db/internal/exportJobs.model";
import { ExecuteHooks, Hook } from "@antelopejs/interface-dms/hooks";
import { runSweepStaleExports } from "../../crons";
import { getExportLocalScratchPath, runExportJob } from "../../utils";
import {
  authorizedClient,
  registerUser,
  type RegisteredUser,
} from "../helpers/auth";
import { resetDatabase } from "../helpers/db";
import { defined } from "../helpers/defined";
import { captureErrors } from "../helpers/logging";
import { requestContextFixture } from "../helpers/request-context";

const TENANT = "running-export-tenant";
const ACCOUNT_DELETION = "/dms/pages/settings/user/profile/account-deletion";
const HTTP_OK = 200;
const DELETED_TOGETHER = 10;
const WAIT_MS = 5000;
const POLL_MS = 25;
const TIMEOUT_MS = 1000;

const { CreateUploadUrl, DeleteFile, FileExists } = storage;

let member: RegisteredUser;
let uploads: string[];
let refusing: boolean;
let beforeUpload: () => Promise<void>;
let beforeDelete: () => Promise<void>;
let logged: ReturnType<typeof captureErrors>;

async function deleteAccount(): Promise<void> {
  const response = await authorizedClient(member.accessToken).post(
    ACCOUNT_DELETION,
    { password: member.password, confirmation: member.email },
  );
  assert.equal(response.status, HTTP_OK, JSON.stringify(response.data));
}

async function deleteWorkspace(): Promise<void> {
  await ExecuteHooks(Hook.TENANT_DELETED, TENANT);
  await GetModel(TenantModel).delete(TENANT);
}

async function until(
  condition: () => boolean | Promise<boolean>,
): Promise<void> {
  const deadline = Date.now() + WAIT_MS;
  while (!(await condition()) && Date.now() < deadline) await sleep(POLL_MS);
}

/** An export the member started, whose generator writes its file once `finish` is called. */
async function startExport(tenantId: string, maxExecutionTimeMs?: number) {
  const ctx = requestContextFixture();
  bindVerifiedRequestIdentity(ctx, { id: member.userId, tenantId });
  const held = Promise.withResolvers<void>();
  const started = Promise.withResolvers<AbortSignal>();
  const { jobId } = await runExportJob({
    ctx,
    user: defined(await GetModel(UserModel).get(member.userId)),
    scope: "running-export",
    filename: "rows",
    extension: "csv",
    contentType: "text/csv",
    maxExecutionTimeMs,
    generate: async ({ localPath, signal }) => {
      started.resolve(signal);
      await held.promise;
      await writeFile(localPath, "name\nAda\n");
    },
  });
  return {
    jobId,
    signal: await started.promise,
    finish: held.resolve,
  };
}

async function uploadedFile(jobId: string): Promise<string> {
  const scratch = getExportLocalScratchPath(jobId, "csv");
  await until(() => uploads.length > 0 && !existsSync(scratch));
  assert.equal(existsSync(scratch), false, "the scratch file is still there");
  return defined(uploads[0]);
}

function storedJobs() {
  return GetModel(ExportJobModel, CROSS_INSTANCE).getAll();
}

async function assertNothingLeft(file: string): Promise<void> {
  await until(
    async () => !(await FileExists(file)) && (await storedJobs()).length === 0,
  );
  assert.equal(await FileExists(file), false, "the file is still stored");
  assert.deepEqual(await storedJobs(), []);
}

async function assertNextSweepDeletes(
  jobId: string,
  file: string,
): Promise<void> {
  const refusal = `'${file}' of export '${jobId}'`;
  const isLogged = () => logged.messages.some((it) => it.includes(refusal));
  await until(isLogged);
  assert.ok(isLogged(), `not logged, only: ${logged.messages.join("\n")}`);
  assert.equal(await FileExists(file), true);
  const jobs = await storedJobs();
  assert.deepEqual(
    jobs.map(({ resultPath }) => resultPath),
    [file],
  );
  assert.equal(JSON.stringify(jobs).includes(member.userId), false);

  refusing = false;
  await runSweepStaleExports();
  assert.equal(await FileExists(file), false, "the sweep left the file");
  assert.deepEqual(await storedJobs(), []);
}

describe("[integration] an export still running when its user or workspace is deleted", () => {
  beforeEach(async () => {
    await resetDatabase();
    await registerUser({ owner: true });
    member = await registerUser();
    await GetModel(TenantModel).insert({ _id: TENANT, name: "First" });
    uploads = [];
    refusing = false;
    beforeUpload = async () => {};
    beforeDelete = async () => {};
    mock.method(
      storage,
      "CreateUploadUrl",
      async (...args: Parameters<typeof CreateUploadUrl>) => {
        await beforeUpload();
        const upload = await CreateUploadUrl(...args);
        uploads.push(upload.resourceKey);
        return upload;
      },
    );
    mock.method(storage, "DeleteFile", async (key: string) => {
      await beforeDelete();
      if (refusing) throw new Error("access denied");
      await DeleteFile(key);
    });
    logged = captureErrors();
  });

  afterEach(() => {
    logged.restore();
    mock.restoreAll();
  });

  for (const { gone, tenantId, leave } of [
    { gone: "account", tenantId: DEFAULT_TENANT_ID, leave: deleteAccount },
    { gone: "workspace", tenantId: TENANT, leave: deleteWorkspace },
  ]) {
    it(`leaves no file and no job of a deleted ${gone} (fails when the export stores its file for a job that is gone)`, async () => {
      const { jobId, finish } = await startExport(tenantId);

      await leave();
      finish();

      await assertNothingLeft(await uploadedFile(jobId));
      assert.deepEqual(logged.messages, []);
    });

    it(`keeps the file the storage refuses to delete for the next sweep, without the user of a deleted ${gone} (fails when no job names the file, or when that job waits a day)`, async () => {
      const { jobId, finish } = await startExport(tenantId);

      await leave();
      refusing = true;
      finish();

      await assertNextSweepDeletes(jobId, await uploadedFile(jobId));
    });
  }

  it("keeps that file for the next sweep when the export also timed out (fails when only a completed export looks for its job)", async () => {
    const { jobId, finish, signal } = await startExport(TENANT, TIMEOUT_MS);
    beforeUpload = async () => {
      await deleteWorkspace();
      refusing = true;
      await until(() => signal.aborted);
    };

    finish();

    await assertNextSweepDeletes(jobId, await uploadedFile(jobId));
  });

  it("leaves no file when the export completes after the deletion read its job (fails when the deletion drops a job that got its file meanwhile)", async () => {
    const jobs = GetModel(ExportJobModel, TENANT);
    const deletedFirst = Array.from(
      { length: DELETED_TOGETHER },
      (_, i) => `!${i}`,
    );
    await jobs.table
      .insert(
        deletedFirst.map((id) => ({
          _id: id,
          status: ExportStatus.completed,
          resultPath: id,
        })),
      )
      .run();
    const { jobId, finish } = await startExport(TENANT);
    beforeDelete = async () => {
      finish();
      await until(
        async () => (await jobs.get(jobId))?.status !== ExportStatus.pending,
      );
    };

    await deleteWorkspace();

    await assertNothingLeft(await uploadedFile(jobId));
  });
});
