import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { UserModel } from "@antelopejs/interface-dms/auth/db";
import { ExportStatus } from "@antelopejs/interface-dms/base/types/export-status";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import { ExportJobModel } from "@antelopejs/interface-dms/db/internal/exportJobs.model";
import { expect } from "chai";
import { MongoClient } from "mongodb";
import { Client } from "pg";
import { getExportJobStatus, runExportJob } from "../../utils";
import { registerUser } from "../helpers/auth";
import { resetDatabase } from "../helpers/db";
import { defined } from "../helpers/defined";
import { usePostgres } from "../helpers/postgres-server";
import {
  exportStatusOf,
  type RunningExport,
  startExport,
} from "../helpers/replica-exports";
import {
  LEASE,
  type ReplicaOptions,
  ReplicaProcess,
} from "../helpers/replica-process";
import { requestContextFixture } from "../helpers/request-context";
import {
  dockerAvailable,
  LIVE_SUITE_NOTE,
  START_TIMEOUT_MS,
} from "../unit/builder/helpers/database-servers";

const BOOTS_TIMEOUT_MS = 240_000;
const NO_PROVISIONING_HOLD_MS = 0;
const POLL_MS = 100;
const JUDGED_WITHIN_MS = 5 * LEASE.staleAfterMs;

interface JobDatabase {
  options: () => ReplicaOptions;
  /** Leaves the stored jobs as a DMS from before `holderId` stored them. */
  forgetHolders: (database: string) => Promise<void>;
  drop?: (database: string) => Promise<void>;
}

function itFailsOnlyTheJobsOfStoppedServers(jobs: JobDatabase): void {
  const database = `export-jobs-${randomUUID()}`;
  const replicas: ReplicaProcess[] = [];

  afterEach(async () => {
    await Promise.all(replicas.map((replica) => replica.remove()));
    await jobs.drop?.(database);
  });

  async function startReplica(): Promise<ReplicaProcess> {
    const replica = await ReplicaProcess.start(
      database,
      NO_PROVISIONING_HOLD_MS,
      jobs.options(),
    );
    replicas.push(replica);
    await replica.started();
    return replica;
  }

  async function exportOfKilledServer(): Promise<RunningExport> {
    const killed = await startReplica();
    const left = await startExport(killed);
    await killed.kill();
    return left;
  }

  it("fails the job of a killed server after the next start, and leaves pending the one another server runs and the one stored before jobs named their server (fails when nobody ends the job, when every job pending at the start ends, or when a job without a holder ends or cannot be read)", async () => {
    const storedBefore = await exportOfKilledServer();
    await jobs.forgetHolders(database);
    const running = await startExport(await startReplica());
    const left = await exportOfKilledServer();

    const next = await startReplica();
    const deadline = Date.now() + JUDGED_WITHIN_MS;
    while (
      (await exportStatusOf(next, left)) === ExportStatus.pending &&
      Date.now() < deadline
    ) {
      await sleep(POLL_MS);
    }
    await sleep(LEASE.staleAfterMs);

    expect(
      {
        left: await exportStatusOf(next, left),
        running: await exportStatusOf(next, running),
        storedBefore: await exportStatusOf(next, storedBefore),
      },
      next.log,
    ).to.deep.equal({
      left: ExportStatus.failed,
      running: ExportStatus.pending,
      storedBefore: ExportStatus.pending,
    });
  });
}

describe("[integration] export jobs of a stopped server on MongoDB", function () {
  this.timeout(BOOTS_TIMEOUT_MS);

  let mongo: MongoClient;
  before(async () => {
    mongo = await MongoClient.connect(process.env.TEST_MONGO_URL ?? "");
  });
  after(() => mongo.close());

  itFailsOnlyTheJobsOfStoppedServers({
    options: () => ({}),
    forgetHolders: async (database) => {
      await mongo
        .db(database)
        .collection("dms-tenant__export_jobs")
        .updateMany({}, { $unset: { holderId: "" } });
    },
    drop: async (database) => {
      await mongo.db(database).dropDatabase();
    },
  });
});

(dockerAvailable ? describe : describe.skip)(
  `[integration] export jobs of a stopped server on a real PostgreSQL server${LIVE_SUITE_NOTE}`,
  function () {
    this.timeout(START_TIMEOUT_MS + BOOTS_TIMEOUT_MS);

    const postgres = usePostgres();

    itFailsOnlyTheJobsOfStoppedServers({
      options: () => ({ postgresUrl: postgres() }),
      forgetHolders: async () => {
        const client = new Client({ connectionString: postgres() });
        await client.connect();
        await client.query(
          `ALTER TABLE "dms-tenant"."export_jobs" DROP COLUMN IF EXISTS "holderId"`,
        );
        await client.end();
      },
    });
  },
);

describe("[integration] an export that completes after its server was judged stopped", () => {
  beforeEach(resetDatabase);

  it("reads as completed, without the error of the job it was failed as (fails when the status answers the error the job still stores)", async () => {
    const { userId } = await registerUser({ owner: true });
    const user = defined(await GetModel(UserModel).get(userId));
    const ctx = requestContextFixture();
    const resumed = Promise.withResolvers<void>();
    const { jobId } = await runExportJob({
      ctx,
      user,
      scope: "resumed",
      filename: "rows",
      extension: "csv",
      contentType: "text/csv",
      generate: async ({ localPath }) => {
        await resumed.promise;
        await writeFile(localPath, "name\nAda\n");
      },
    });
    const jobs = GetModel(ExportJobModel, DEFAULT_TENANT_ID);
    await jobs.markAsFailed(jobId, new Error("judged stopped"));
    const statusOf = () => getExportJobStatus(ctx, user, jobId);
    expect(await statusOf()).to.include({
      status: ExportStatus.failed,
      error: "judged stopped",
    });

    resumed.resolve();
    const deadline = Date.now() + JUDGED_WITHIN_MS;
    while (
      (await statusOf()).status === ExportStatus.failed &&
      Date.now() < deadline
    ) {
      await sleep(POLL_MS);
    }

    expect(await statusOf()).to.include({
      status: ExportStatus.completed,
      error: undefined,
    });
  });
});
