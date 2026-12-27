import { strict as assert } from "node:assert";
import fs from "node:fs";
import { mock } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { Query } from "@antelopejs/interface-data-api/components";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { UserModel } from "@antelopejs/interface-dms/auth/db";
import { ExportStatus } from "@antelopejs/interface-dms/base/types/export-status";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import { ExportJobModel } from "@antelopejs/interface-dms/db/internal/exportJobs.model";
import { z } from "zod";
import { getExportLocalScratchPath, runExportJob } from "../../utils";
import {
  authorizedClient,
  registerUser,
  type RegisteredUser,
} from "../helpers/auth";
import { resetDatabase } from "../helpers/db";
import { defined } from "../helpers/defined";
import { captureErrors } from "../helpers/logging";
import { parseBody } from "../helpers/parse-body";
import { requestContextFixture } from "../helpers/request-context";

const LOCATION = "/api/capabilities/invoices";
const HTTP_OK = 200;
const DEFAULT_TIMEOUT_MS = 10 * 60 * 1000;
const TIMEOUT_MS = 300;
const WAIT_MS = 5000;
const POLL_MS = 25;

const StartBody = z.object({ jobId: z.string() });

let owner: RegisteredUser;
let logged: ReturnType<typeof captureErrors>;

async function until(
  condition: () => boolean | Promise<boolean>,
): Promise<void> {
  const deadline = Date.now() + WAIT_MS;
  while (!(await condition()) && Date.now() < deadline) await sleep(POLL_MS);
}

function hasScratchFile(jobId: string): boolean {
  return fs.existsSync(getExportLocalScratchPath(jobId, "csv"));
}

async function assertTimeoutReported(jobId: string): Promise<void> {
  const jobs = GetModel(ExportJobModel, DEFAULT_TENANT_ID);
  await until(
    async () => (await jobs.get(jobId))?.status !== ExportStatus.pending,
  );
  const job = await jobs.get(jobId);
  assert.equal(job?.status, ExportStatus.failed);
  assert.match(job.error ?? "", /^Export exceeded \d+ms$/);
  assert.equal(hasScratchFile(jobId), false);
}

async function assertNoScratchFileLeft(jobId: string): Promise<void> {
  await until(() => !hasScratchFile(jobId));
  assert.equal(hasScratchFile(jobId), false, "the scratch file came back");
}

describe("[integration] an export that goes on after its timeout", () => {
  beforeEach(async () => {
    await resetDatabase();
    owner = await registerUser({ owner: true });
    logged = captureErrors();
  });

  afterEach(() => {
    logged.restore();
    mock.restoreAll();
  });

  it("leaves no scratch file of a table view whose page is read after the timeout (fails when the page is written to a file nobody deletes, or when the timeout waits for the page)", async () => {
    const client = authorizedClient(owner.accessToken);
    const created = await client.post(`${LOCATION}/new`, { number: "INV-1" });
    assert.equal(created.status, HTTP_OK, JSON.stringify(created.data));
    const { setTimeout } = globalThis;
    mock.method(
      globalThis,
      "setTimeout",
      <Args extends unknown[]>(
        callback: (...args: Args) => void,
        delay?: number,
        ...args: Args
      ) =>
        setTimeout(
          callback,
          delay === DEFAULT_TIMEOUT_MS ? TIMEOUT_MS : delay,
          ...args,
        ),
    );
    const { ListPage } = Query;
    const pageRead = Promise.withResolvers<void>();
    mock.method(Query, "ListPage", (...args: Parameters<typeof ListPage>) => {
      const page = ListPage(...args);
      const cursor = page.cursor.bind(page);
      mock.method(page, "cursor", async function* () {
        await pageRead.promise;
        yield* cursor();
      });
      return page;
    });
    const rowWritten = mock.method(fs, "appendFileSync");

    const started = await client.get(`${LOCATION}/export/start`, {
      params: { format: "csv" },
    });
    assert.equal(started.status, HTTP_OK, JSON.stringify(started.data));
    const { jobId } = parseBody(StartBody, started);
    await assertTimeoutReported(jobId);
    pageRead.resolve();
    await until(() => rowWritten.mock.callCount() > 0);

    assert.equal(rowWritten.mock.callCount(), 1);
    await assertNoScratchFileLeft(jobId);
  });

  it("leaves no scratch file of a generate that ignores its abort signal (fails when only the table view cleans up, or when only a generate that rejects does)", async () => {
    const held = Promise.withResolvers<void>();
    const written = Promise.withResolvers<void>();
    const { jobId } = await runExportJob({
      ctx: requestContextFixture(),
      user: defined(await GetModel(UserModel).get(owner.userId)),
      scope: "export-timeout",
      filename: "rows",
      extension: "csv",
      contentType: "text/csv",
      maxExecutionTimeMs: TIMEOUT_MS,
      generate: async ({ localPath }) => {
        await held.promise;
        fs.writeFileSync(localPath, "name\nAda\n");
        written.resolve();
      },
    });
    await assertTimeoutReported(jobId);

    held.resolve();
    await written.promise;

    await assertNoScratchFileLeft(jobId);
  });
});
