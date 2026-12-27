import { randomUUID } from "node:crypto";
import axios from "axios";
import { expect } from "chai";
import { type Db, type Document, MongoClient } from "mongodb";
import { z } from "zod";
import { parseBody } from "../helpers/parse-body";
import { LEASE, ReplicaProcess } from "../helpers/replica-process";

const TEST_TIMEOUT_MS = 120_000;
const NO_PROVISIONING_HOLD_MS = 0;
const WORKSPACE = "deleted-after-a-crash";
const MEMBER = `${WORKSPACE}:member`;
/** Longer than a lease, so a writer that does not renew would look stopped. */
const LIVE_WRITE_MS = LEASE.staleAfterMs + 3000;

const Deletion = z.object({ deleted: z.boolean() });

type RawRow = Document & { _id: string };
type LifecycleRow = RawRow & {
  activeAttemptIds: string[];
  closed: boolean;
  barrierId?: string | null;
};

const members = (db: Db) => db.collection<RawRow>("dms-tenant__tenant_members");

const admission = (db: Db) =>
  db
    .collection<LifecycleRow>("dms-tenant__tenant_lifecycle")
    .findOne({ _instance: WORKSPACE });

const openAdmissions = async (db: Db) =>
  (await admission(db))?.activeAttemptIds.length ?? 0;

const isOpen = async (db: Db) => {
  const row = await admission(db);
  return row !== null && !row.closed && !row.barrierId;
};

function leave(replica: ReplicaProcess, holdMs = 0) {
  return axios.post(`${replica.baseUrl}/replica/leave`, undefined, {
    params: { tenantId: WORKSPACE, memberId: MEMBER, holdMs },
  });
}

async function deleteWorkspace(replica: ReplicaProcess): Promise<boolean> {
  const response = await axios.post(
    `${replica.baseUrl}/replica/delete-workspace`,
    undefined,
    { params: { tenantId: WORKSPACE } },
  );
  return parseBody(Deletion, response).deleted;
}

describe("[integration] a workspace after a server was killed", function () {
  this.timeout(TEST_TIMEOUT_MS);

  let database: string;
  let mongo: MongoClient;
  let db: Db;
  let replicas: ReplicaProcess[];

  beforeEach(async () => {
    database = `tenant-deletion-${randomUUID()}`;
    replicas = [];
    mongo = await MongoClient.connect(process.env.TEST_MONGO_URL ?? "");
    db = mongo.db(database);
  });

  afterEach(async () => {
    await Promise.all(replicas.map((replica) => replica.remove()));
    await db.dropDatabase();
    await mongo.close();
  });

  async function startReplica(
    env: Record<string, string> = {},
  ): Promise<ReplicaProcess> {
    const replica = await ReplicaProcess.start(
      database,
      NO_PROVISIONING_HOLD_MS,
      { env },
    );
    replicas.push(replica);
    await replica.started();
    return replica;
  }

  async function joinWorkspace(): Promise<void> {
    await members(db).insertOne({
      _id: MEMBER,
      _instance: WORKSPACE,
      userId: "member",
      roleIds: [],
      isTenantOwner: false,
      joinedAt: new Date(),
    });
  }

  it("deletes it after the server was killed while a member left, with nobody acting (fails when the admission of a dead server stays)", async () => {
    const first = await startReplica({
      REPLICA_HOST_KILL_ON_WRITE: "tenant_members:delete",
    });
    await joinWorkspace();
    await leave(first).catch(() => undefined);
    await first.kill();
    expect(await openAdmissions(db)).to.equal(1);

    const next = await startReplica();
    expect(await deleteWorkspace(next), next.log).to.equal(true);
    expect(await openAdmissions(db)).to.equal(0);
    expect(await members(db).countDocuments()).to.equal(0);
  });

  it("refuses to delete it while another server writes, however long it takes, then deletes it (fails when an old admission counts as a dead one)", async () => {
    const writer = await startReplica();
    const deleter = await startReplica();
    await joinWorkspace();
    const left = leave(writer, LIVE_WRITE_MS);
    await writer.printed("replica-host leaving");

    expect(await deleteWorkspace(deleter)).to.equal(false);
    expect(await openAdmissions(db)).to.equal(1);
    expect(await members(db).countDocuments()).to.equal(1);

    await left;
    expect(await deleteWorkspace(deleter), deleter.log).to.equal(true);
  });

  it("retires the admission of a killed server while another writes, the workspace open throughout (fails when the write that runs keeps it, or is retired too)", async () => {
    const killed = await startReplica({
      REPLICA_HOST_KILL_ON_WRITE: "tenant_members:delete",
    });
    const writer = await startReplica();
    const caller = await startReplica();
    await joinWorkspace();
    await leave(killed).catch(() => undefined);
    await killed.kill();
    const [dead] = (await admission(db))?.activeAttemptIds ?? [];
    const written = leave(writer, LIVE_WRITE_MS).catch(() => undefined);
    await writer.printed("replica-host leaving");
    expect(await openAdmissions(db)).to.equal(2);
    expect(await isOpen(db)).to.equal(true);

    const startedAt = performance.now();
    const retired = axios.post(
      `${caller.baseUrl}/replica/retire-stopped`,
      undefined,
      { params: { tenantId: WORKSPACE } },
    );
    await leave(caller);
    expect(await isOpen(db)).to.equal(true);
    expect(await openAdmissions(db)).to.equal(2);
    await retired;

    expect(performance.now() - startedAt).to.be.at.least(LEASE.staleAfterMs);
    const row = await admission(db);
    expect(row?.activeAttemptIds).to.have.length(1).and.not.include(dead);
    expect(await isOpen(db)).to.equal(true);
    await written;
    expect(await openAdmissions(db)).to.equal(0);
  });
});
