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
const LOOK_SLACK_MS = 1500;
const FAILED_WITHIN_MS =
  LEASE.staleAfterMs + 2 * LEASE.pollEveryMs + LOOK_SLACK_MS;
const MARKED_LINE = "stopped, which fails its 1 pending export(s)";

interface JobLock {
  waitingWrites: () => Promise<number>;
  release: () => Promise<void>;
}

async function until(
  done: () => Promise<boolean>,
  withinMs: number,
): Promise<void> {
  const deadline = Date.now() + withinMs;
  while (!(await done()) && Date.now() < deadline) await sleep(POLL_MS);
}

interface JobDatabase {
  options: () => ReplicaOptions;
  /** Leaves the stored jobs as a DMS from before `holderId` stored them. */
  forgetHolders: (database: string) => Promise<void>;
  /**
   * Holds a write lock on the row of a job, so that every server that marks it
   * meanwhile does so at the same moment, once released.
   */
  lockJob: (database: string, jobId: string) => Promise<JobLock>;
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

  it("fails the job of a server killed while another runs, with no new start, and leaves pending the one a live server runs and the one stored before jobs named their server (fails when servers look for left jobs only at their start, when a running server's job ends, or when a job without a holder ends or cannot be read)", async () => {
    const storedBefore = await exportOfKilledServer();
    await jobs.forgetHolders(database);
    const watcher = await startReplica();
    const running = await startExport(await startReplica());
    const left = await exportOfKilledServer();
    const killedAt = Date.now();

    await until(
      async () =>
        (await exportStatusOf(watcher, left)) !== ExportStatus.pending,
      JUDGED_WITHIN_MS,
    );
    const failedAfterMs = Date.now() - killedAt;
    await sleep(2 * LEASE.staleAfterMs);

    expect(
      {
        left: await exportStatusOf(watcher, left),
        running: await exportStatusOf(watcher, running),
        storedBefore: await exportStatusOf(watcher, storedBefore),
      },
      watcher.log,
    ).to.deep.equal({
      left: ExportStatus.failed,
      running: ExportStatus.pending,
      storedBefore: ExportStatus.pending,
    });
    expect(failedAfterMs).to.be.at.most(FAILED_WITHIN_MS);
  });

  it("marks the job of a killed server once when two servers mark it at the same moment (fails when a server marks a job another one already failed)", async () => {
    const lookers = [await startReplica(), await startReplica()];
    const left = await exportOfKilledServer();
    const lock = await jobs.lockJob(database, left.jobId);
    let waiting = 0;
    try {
      await until(async () => {
        waiting = await lock.waitingWrites();
        return waiting >= lookers.length;
      }, JUDGED_WITHIN_MS);
    } finally {
      await lock.release();
    }
    await until(
      async () =>
        (await exportStatusOf(lookers[0], left)) !== ExportStatus.pending,
      JUDGED_WITHIN_MS,
    );
    await sleep(LEASE.staleAfterMs);

    expect(
      {
        waiting,
        status: await exportStatusOf(lookers[0], left),
        marks: lookers.reduce(
          (marks, looker) => marks + looker.count(MARKED_LINE),
          0,
        ),
      },
      lookers.map((looker) => looker.log).join("\n"),
    ).to.deep.equal({
      waiting: lookers.length,
      status: ExportStatus.failed,
      marks: 1,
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
    lockJob: async (database, jobId) => {
      const session = mongo.startSession();
      session.startTransaction();
      await mongo
        .db(database)
        .collection<{ _id: string }>("dms-tenant__export_jobs")
        .updateOne({ _id: jobId }, { $set: { progress: 1 } }, { session });
      return {
        waitingWrites: async () => {
          const writes = await mongo
            .db("admin")
            .aggregate([
              { $currentOp: { allUsers: true } },
              {
                $match: {
                  op: "update",
                  ns: `${database}.dms-tenant__export_jobs`,
                },
              },
            ])
            .toArray();
          return writes.length;
        },
        release: async () => {
          await session.abortTransaction();
          await session.endSession();
        },
      };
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
      drop: async () => {
        const client = new Client({ connectionString: postgres() });
        await client.connect();
        await client.query(`DELETE FROM "dms-tenant"."export_jobs"`);
        await client.end();
      },
      lockJob: async (_database, jobId) => {
        const holder = new Client({ connectionString: postgres() });
        await holder.connect();
        await holder.query("BEGIN");
        await holder.query(
          `SELECT 1 FROM "dms-tenant"."export_jobs" WHERE "_id" = $1 FOR UPDATE`,
          [jobId],
        );
        const observer = new Client({ connectionString: postgres() });
        await observer.connect();
        return {
          waitingWrites: async () => {
            const { rows } = await observer.query<{ waiting: number }>(
              `SELECT count(*)::int AS waiting FROM pg_stat_activity
               WHERE wait_event_type = 'Lock' AND query ILIKE 'UPDATE%export_jobs%'`,
            );
            return rows[0].waiting;
          },
          release: async () => {
            await holder.query("ROLLBACK");
            await Promise.all([holder.end(), observer.end()]);
          },
        };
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
