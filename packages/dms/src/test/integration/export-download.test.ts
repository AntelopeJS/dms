import { once } from "node:events";
import { writeFile } from "node:fs/promises";
import { mock } from "node:test";
import { text } from "node:stream/consumers";
import { setTimeout as sleep } from "node:timers/promises";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { type User, UserModel } from "@antelopejs/interface-dms/auth/db";
import {
  downloadExportJob,
  runExportJob,
} from "@antelopejs/interface-dms/base/export-jobs";
import { ExportStatus } from "@antelopejs/interface-dms/base/types/export-status";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import { ExportJobModel } from "@antelopejs/interface-dms/db/internal/exportJobs.model";
import * as storage from "@antelopejs/interface-file-storage";
import { expect } from "chai";
import { registerUser } from "../helpers/auth";
import { resetDatabase } from "../helpers/db";
import { defined } from "../helpers/defined";
import { requestContextFixture } from "../helpers/request-context";

const LARGER_THAN_THE_STREAM_BUFFERS = "Ada,London\n".repeat(100_000);
const WAIT_MS = 5000;
const POLL_MS = 25;

async function until(condition: () => Promise<boolean>): Promise<void> {
  const deadline = Date.now() + WAIT_MS;
  while (!(await condition()) && Date.now() < deadline) await sleep(POLL_MS);
}

async function jobOf(jobId: string) {
  return GetModel(ExportJobModel, DEFAULT_TENANT_ID).get(jobId);
}

async function finishedExport(user: User): Promise<string> {
  const { jobId } = await runExportJob({
    ctx: requestContextFixture(),
    user,
    scope: "export-download",
    filename: "rows",
    extension: "csv",
    contentType: "text/csv",
    generate: ({ localPath }) =>
      writeFile(localPath, LARGER_THAN_THE_STREAM_BUFFERS),
  });
  await until(
    async () => (await jobOf(jobId))?.status === ExportStatus.completed,
  );
  return jobId;
}

/** The body of a download, which the server destroys when its client leaves. */
async function downloadBody(user: User, jobId: string) {
  const ctx = requestContextFixture();
  await downloadExportJob(ctx, user, jobId);
  return ctx.response.getWriteStream();
}

describe("[integration] the export a download reads", () => {
  afterEach(() => mock.restoreAll());

  it("outlives a download cut midway, and goes once one read the whole file (fails when the cleanup follows the close of the body, or when no download deletes the export)", async () => {
    await resetDatabase();
    const { userId } = await registerUser({ owner: true });
    const user = defined(await GetModel(UserModel).get(userId));
    const jobId = await finishedExport(user);
    const deleteFile = mock.method(storage, "DeleteFile");

    const cut = await downloadBody(user, jobId);
    await once(cut, "data");
    const closed = once(cut, "close");
    cut.destroy();
    await closed;

    expect(deleteFile.mock.callCount()).to.equal(0);
    const whole = await text(await downloadBody(user, jobId));
    expect(whole === LARGER_THAN_THE_STREAM_BUFFERS).to.equal(true);
    await until(async () => (await jobOf(jobId)) === undefined);
    expect(await jobOf(jobId)).to.equal(undefined);
    expect(deleteFile.mock.callCount()).to.equal(1);
  });
});
