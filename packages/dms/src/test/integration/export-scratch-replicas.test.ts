import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { ExportStatus } from "@antelopejs/interface-dms/base/types/export-status";
import axios from "axios";
import { expect } from "chai";
import { type Document, MongoClient } from "mongodb";
import { z } from "zod";
import { parseBody } from "../helpers/parse-body";
import { itOnPosix } from "../helpers/posix";
import { LEASE, ReplicaProcess } from "../helpers/replica-process";

const TEST_TIMEOUT_MS = 120_000;
const NO_PROVISIONING_HOLD_MS = 0;
const POLL_MS = 50;
const DELETION_DEADLINE_MS = 5 * LEASE.staleAfterMs;
const TWO_DAYS_AGO = new Date(Date.now() - 48 * 60 * 60 * 1000);

const RunningExport = z.object({ jobId: z.string(), localPath: z.string() });

type RunningExport = z.infer<typeof RunningExport>;
type RawExportJob = Document & { _id: string; status: ExportStatus };

async function startExport(replica: ReplicaProcess): Promise<RunningExport> {
  const response = await axios.post(`${replica.baseUrl}/replica/export`);
  const running = parseBody(RunningExport, response);
  expect(existsSync(running.localPath), "no scratch file").to.equal(true);
  return running;
}

async function until(condition: () => Promise<boolean>): Promise<void> {
  const deadline = Date.now() + DELETION_DEADLINE_MS;
  while (!(await condition()) && Date.now() < deadline) await sleep(POLL_MS);
}

describe("[integration] a server stops while it exports", function () {
  this.timeout(TEST_TIMEOUT_MS);

  let mongo: MongoClient;
  let databases: string[];
  let replicas: ReplicaProcess[];

  beforeEach(async () => {
    databases = [];
    replicas = [];
    mongo = await MongoClient.connect(process.env.TEST_MONGO_URL ?? "");
  });

  afterEach(async () => {
    await Promise.all(replicas.map((replica) => replica.remove()));
    await Promise.all(databases.map((name) => mongo.db(name).dropDatabase()));
    await mongo.close();
  });

  function newDatabase(): string {
    const database = `export-scratch-${randomUUID()}`;
    databases.push(database);
    return database;
  }

  async function startReplica(database: string): Promise<ReplicaProcess> {
    const replica = await ReplicaProcess.start(
      database,
      NO_PROVISIONING_HOLD_MS,
    );
    replicas.push(replica);
    await replica.started();
    return replica;
  }

  async function statusOf(database: string, jobId: string) {
    const job = await mongo
      .db(database)
      .collection<RawExportJob>("dms-tenant__export_jobs")
      .findOne({ _id: jobId });
    return job?.status;
  }

  it("deletes the scratch file of a killed server after the next start, and not the one another project still writes (fails when nothing looks for the file, or when one the database does not know counts as left behind)", async () => {
    const database = newDatabase();
    const otherDatabase = newDatabase();
    const killed = await startReplica(database);
    const other = await startReplica(otherDatabase);
    const left = await startExport(killed);
    const running = await startExport(other);
    await killed.kill();

    const next = await startReplica(database);
    await until(async () => !existsSync(left.localPath));

    expect(existsSync(left.localPath), next.log).to.equal(false);
    expect(existsSync(running.localPath), next.log).to.equal(true);
    await axios.post(`${other.baseUrl}/replica/finish-export`);
    const isPending = async () =>
      (await statusOf(otherDatabase, running.jobId)) === ExportStatus.pending;
    await until(async () => !(await isPending()));
    expect(await statusOf(otherDatabase, running.jobId), other.log).to.equal(
      ExportStatus.completed,
    );
    await other.stop();
  });

  it("fails the job of a killed server after the next start, and not the one another server runs (fails when nobody ends the job, or when every job pending at the start ends)", async () => {
    const database = newDatabase();
    const killed = await startReplica(database);
    const left = await startExport(killed);
    const running = await startExport(await startReplica(database));
    await killed.kill();

    const next = await startReplica(database);
    const statusOfLeft = () => statusOf(database, left.jobId);
    await until(async () => (await statusOfLeft()) !== ExportStatus.pending);
    await sleep(LEASE.staleAfterMs);

    expect(await statusOfLeft(), next.log).to.equal(ExportStatus.failed);
    expect(await statusOf(database, running.jobId), next.log).to.equal(
      ExportStatus.pending,
    );
  });

  itOnPosix(
    "leaves no scratch file once a server asked to stop has stopped (fails when only the next start deletes it)",
    async () => {
      const stopped = await startReplica(newDatabase());
      const { localPath } = await startExport(stopped);

      await stopped.stop();

      expect(existsSync(localPath), stopped.log).to.equal(false);
    },
  );

  it("deletes the scratch file an older version left a day ago, and no other file (fails when only the files of this version are looked for, or when one an older version may still write goes)", async () => {
    const fileOf = (name: string) => join(tmpdir(), `${name}.csv`);
    const left = fileOf(`dms-export-${randomUUID()}`);
    const recent = fileOf(`dms-export-${randomUUID()}`);
    const unrelated = fileOf(`dms-export-notes-${randomUUID()}`);
    const files = [left, recent, unrelated];
    await Promise.all(files.map((file) => writeFile(file, "name\nAda\n")));
    await utimes(left, TWO_DAYS_AGO, TWO_DAYS_AGO);
    await utimes(unrelated, TWO_DAYS_AGO, TWO_DAYS_AGO);

    try {
      const next = await startReplica(newDatabase());
      await until(async () => !existsSync(left));

      expect(files.filter(existsSync), next.log).to.deep.equal([
        recent,
        unrelated,
      ]);
    } finally {
      await Promise.all(files.map((file) => rm(file, { force: true })));
    }
  });
});
