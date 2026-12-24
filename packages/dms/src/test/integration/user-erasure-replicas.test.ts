import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import { pageRoutePath } from "@antelopejs/interface-dms/page";
import axios, { type AxiosInstance } from "axios";
import { expect } from "chai";
import { type Db, type Document, MongoClient } from "mongodb";
import { z } from "zod";
import { parseAuthBody } from "../helpers/auth";
import { parseBody } from "../helpers/parse-body";
import { ERASURE, ReplicaProcess } from "../helpers/replica-process";

const TEST_TIMEOUT_MS = 240_000;
const NO_PROVISIONING_HOLD_MS = 0;
const POLL_MS = 50;
const ERASURE_DEADLINE_MS = 60_000;
const HTTP_OK = 200;
const SETUP_TOKEN = "user-erasure-setup-token-0123456789abcdef";
const OWNER = { email: "owner@erasure.test", password: "OwnerPassw0rd!" };
const MEMBER = { email: "member@erasure.test", password: "MemberPassw0rd!" };
const MEMBERS = pageRoutePath("/settings/workspace/members");
const INVITES = pageRoutePath("/settings/workspace/invites");
const ROLES = pageRoutePath("/settings/workspace/roles");
const ACCOUNT_DELETION = "/dms/pages/settings/user/profile/account-deletion";
/** Longer than a hold, so a holder that does not renew loses the row mid-run. */
const LONG_TRY_MS = ERASURE.holdMs + 1000;
/** Holds a stop back until after the third try, which comes due twice as long after the second as that one after the first. */
const LONG_AUDIT_MS = 2 * ERASURE.firstRetryMs + 3000;

const CreatedBody = z.object({ id: z.string() });
const InvitesBody = z.object({
  results: z.array(z.object({ _id: z.string(), email: z.string() })),
});
const LinkBody = z.object({ url: z.string() });

const SECOND_WORKSPACE = "erasure-second-workspace";

/** The writes the server is killed at, and what a wrong resume would miss there. */
const CUTS: [write: string, when: string, missed: string][] = [
  [
    "user_erasures:upsert",
    "before anything is deleted",
    "the row is dropped because the account exists",
  ],
  [
    "tenant_members:delete",
    "once the member left the first of two workspaces",
    "MEMBER_REMOVED runs after the membership is deleted, or the workspaces are read again from the memberships",
  ],
  [
    "users:delete",
    "right after the account",
    "the deletion is stored only once a handler failed",
  ],
];

type RawRow = Document & { _id: string };

interface ErasureTry {
  pid: number;
  tenantIds: string[];
  startedAt: Date;
  endedAt?: Date;
}

interface LeavingMember {
  userId: string;
  accessToken: string;
}

function clientOf(replica: ReplicaProcess, token?: string): AxiosInstance {
  const client = axios.create({
    baseURL: replica.baseUrl,
    validateStatus: () => true,
    headers: { "x-antelopejs-namespace": "default" },
  });
  if (token) client.defaults.headers.common.Authorization = `Bearer ${token}`;
  return client;
}

/** Onboards the owner of an empty replica, and a member who joins by invitation. */
async function joinedMember(replica: ReplicaProcess): Promise<LeavingMember> {
  const visitor = clientOf(replica);
  const registered = await visitor.post("/api/onboarding/register", {
    ...OWNER,
    firstName: "Erasure",
    lastName: "Owner",
    setupToken: SETUP_TOKEN,
  });
  expect(registered.status, JSON.stringify(registered.data)).to.equal(HTTP_OK);
  const session = parseAuthBody(await visitor.post("/api/auth/login", OWNER));
  const owner = clientOf(replica, session.access_token);
  const role = parseBody(
    CreatedBody,
    await owner.post(`${ROLES}/create`, { name: "Leaving" }),
  );
  const invited = await owner.post(`${MEMBERS}/invite`, {
    emails: [MEMBER.email],
    roles: [role.id],
    language: "en",
    asTenantOwner: false,
  });
  expect(invited.status, JSON.stringify(invited.data)).to.equal(HTTP_OK);
  const { results } = parseBody(
    InvitesBody,
    await owner.get("/api/tables/admin-invites/list"),
  );
  const { url } = parseBody(
    LinkBody,
    await owner.post(`${INVITES}/${results[0]._id}/link`),
  );
  const joined = parseAuthBody(
    await visitor.post("/api/auth/signup", {
      name: "Leaving Member",
      ...MEMBER,
      lang: "en",
      token: new URL(url).searchParams.get("token"),
    }),
  );
  if (!joined.user?._id) throw new Error("Signup response carries no user id");
  return { userId: joined.user._id, accessToken: joined.access_token };
}

function leave(replica: ReplicaProcess, { accessToken }: LeavingMember) {
  return clientOf(replica, accessToken).post(ACCOUNT_DELETION, {
    password: MEMBER.password,
    confirmation: MEMBER.email,
  });
}

/** Whether the server died before it answered the deletion. */
const leaveCutOff = (replica: ReplicaProcess, member: LeavingMember) =>
  leave(replica, member).then(
    () => false,
    () => true,
  );

const erasuresLeft = (db: Db) =>
  db.collection("dms-core__user_erasures").countDocuments();

const accountsOf = (db: Db, { userId }: LeavingMember) =>
  db
    .collection<{ _id: string }>("dms-core__users")
    .countDocuments({ _id: userId });

/** Makes the member join a second workspace too. */
async function joinSecondWorkspace(
  db: Db,
  { userId }: LeavingMember,
): Promise<void> {
  const joinedAt = new Date();
  await db
    .collection<RawRow>("dms-core__tenants")
    .insertOne({ _id: SECOND_WORKSPACE, name: "Second", createdAt: joinedAt });
  await db.collection<RawRow>("dms-tenant__tenant_members").insertOne({
    _id: `${SECOND_WORKSPACE}:${userId}`,
    _instance: SECOND_WORKSPACE,
    userId,
    roleIds: [],
    isTenantOwner: false,
    joinedAt,
  });
}

const membershipsOf = (db: Db, { userId }: LeavingMember) =>
  db.collection("dms-tenant__tenant_members").countDocuments({ userId });

const removalsRun = (db: Db) =>
  db.collection("dms-core__replica-removals").distinct("tenantId");

const keepNoteAbout = (db: Db, { userId }: LeavingMember) =>
  db.collection("dms-core__replica-notes").insertOne({ memberId: userId });

/** Records that someone else wrote the member's name, which only their account tells is theirs. */
const writeMemberName = (db: Db) =>
  db.collection<RawRow>("dms-tenant__audit_events").insertOne({
    _id: "written-about-the-member",
    _instance: DEFAULT_TENANT_ID,
    table: "replica-assignments",
    recordId: "assignment-1",
    action: "update",
    changedFields: ["assignee"],
    before: { assignee: "Leaving Member" },
    actorId: "replica-host",
    actor: { kind: "system", id: "replica-host", name: "Replica host" },
    origin: { surface: "cron" },
    at: new Date(),
  });

const assigneeWritten = async (db: Db) => {
  const event = await db
    .collection<RawRow & { before: Record<string, string> }>(
      "dms-tenant__audit_events",
    )
    .findOne({ _id: "written-about-the-member" });
  return event?.before;
};

const notesAbout = (db: Db, { userId }: LeavingMember) =>
  db.collection("dms-core__replica-notes").countDocuments({ memberId: userId });

const triesRun = (db: Db) =>
  db
    .collection<ErasureTry>("dms-core__replica-erasure-tries")
    .find()
    .sort({ startedAt: 1 })
    .toArray();

/** Resolves once `count` tries of the stored erasure failed, and the next one is due later. */
async function failedTries(db: Db, count: number): Promise<void> {
  const erasures = db.collection("dms-core__user_erasures");
  while ((await erasures.countDocuments({ tries: count })) === 0) {
    await sleep(POLL_MS);
  }
}

/** Resolves once the process of `replica` ended. */
async function exited(replica: ReplicaProcess): Promise<void> {
  while (replica.running) await sleep(POLL_MS);
}

/** Resolves once no erasure is stored, whichever way it ended. */
async function erasureEnded(db: Db, replicas: ReplicaProcess[]): Promise<void> {
  const deadline = Date.now() + ERASURE_DEADLINE_MS;
  while ((await erasuresLeft(db)) > 0) {
    if (Date.now() > deadline) {
      const logs = replicas.map((replica) => replica.log).join("\n");
      throw new Error(
        `The erasure did not end within ${ERASURE_DEADLINE_MS} ms:\n${logs}`,
      );
    }
    await sleep(POLL_MS);
  }
}

/** Kills a server while it rewrites the audit values, and lets a new one finish. */
async function cutDuringRewrite(
  startReplica: (env?: Record<string, string>) => Promise<ReplicaProcess>,
  db: Db,
  replicas: ReplicaProcess[],
): Promise<Record<string, string> | undefined> {
  const killed = { REPLICA_HOST_KILL_ON_WRITE: "audit_events:update" };
  const first = await startReplica(killed);
  const member = await joinedMember(first);
  await writeMemberName(db);

  const response = await leave(first, member);
  expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_OK);
  await exited(first);
  expect(await accountsOf(db, member)).to.equal(0);
  expect(await erasuresLeft(db)).to.equal(1);

  await startReplica();
  await erasureEnded(db, replicas);
  return assigneeWritten(db);
}

describe("[integration] a deleted member is erased whatever happens to the server", function () {
  this.timeout(TEST_TIMEOUT_MS);

  let database: string;
  let mongo: MongoClient;
  let db: Db;
  let replicas: ReplicaProcess[];

  beforeEach(async () => {
    database = `user-erasure-${randomUUID()}`;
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
      { env: { DMS_SETUP_TOKEN: SETUP_TOKEN, ...env } },
    );
    replicas.push(replica);
    await replica.started();
    return replica;
  }

  it("finishes after the server is killed between two tries (fails when the tries left are kept in memory)", async () => {
    const env = { REPLICA_HOST_ERASURE_FAILURES: "2" };
    const first = await startReplica(env);
    const member = await joinedMember(first);
    await keepNoteAbout(db, member);

    const response = await leave(first, member);
    await first.kill();
    expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_OK);
    expect(await notesAbout(db, member)).to.equal(1);

    await startReplica(env);
    await erasureEnded(db, replicas);

    expect(await notesAbout(db, member)).to.equal(0);
    const tries = await triesRun(db);
    expect(tries).to.have.length(3);
    expect(new Set(tries.map(({ pid }) => pid)).size).to.equal(2);
  });

  it("runs each try on one of two instances, never on both at once, however long a try takes (fails when the instances do not claim the row, or do not renew the claim)", async () => {
    const env = {
      REPLICA_HOST_ERASURE_FAILURES: "2",
      REPLICA_HOST_ERASURE_MS: String(LONG_TRY_MS),
    };
    const first = await startReplica(env);
    await startReplica(env);
    const member = await joinedMember(first);
    await keepNoteAbout(db, member);

    const response = await leave(first, member);
    expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_OK);
    await erasureEnded(db, replicas);

    expect(await notesAbout(db, member)).to.equal(0);
    const tries = await triesRun(db);
    expect(tries).to.have.length(3);
    for (const [index, { startedAt }] of tries.slice(1).entries()) {
      expect(
        startedAt.getTime(),
        `try ${index + 2} started before try ${index + 1} ended`,
      ).to.be.at.least(tries[index].endedAt?.getTime() ?? Infinity);
    }
  });

  it("starts no try once the server is asked to stop, and leaves them to the next start (fails when the stop waits for the audit trail first)", async () => {
    const env = {
      REPLICA_HOST_ERASURE_FAILURES: "2",
      REPLICA_HOST_AUDIT_MS: String(LONG_AUDIT_MS),
    };
    const first = await startReplica(env);
    const member = await joinedMember(first);
    await keepNoteAbout(db, member);

    const response = await leave(first, member);
    expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_OK);
    await failedTries(db, 2);
    await first.stop();

    expect(await triesRun(db), first.log).to.have.length(2);
    expect(await notesAbout(db, member)).to.equal(1);

    await startReplica();
    await erasureEnded(db, replicas);
    expect(await notesAbout(db, member)).to.equal(0);
  });

  it("finishes on the next start when the server is killed while the values of the audit trail are rewritten (fails when the name is not stored with the deletion)", async () => {
    const written = await cutDuringRewrite(startReplica, db, replicas);
    expect(written).to.deep.equal({ assignee: "erased-member" });
  });

  for (const [write, when, missed] of CUTS) {
    it(`finishes on the other instance when the server is killed ${when} (fails when ${missed})`, async () => {
      const first = await startReplica({ REPLICA_HOST_KILL_ON_WRITE: write });
      await startReplica();
      const member = await joinedMember(first);
      await joinSecondWorkspace(db, member);
      await keepNoteAbout(db, member);
      await writeMemberName(db);

      expect(await leaveCutOff(first, member)).to.equal(true);
      await first.kill();
      expect(await erasuresLeft(db)).to.equal(1);
      await erasureEnded(db, replicas);

      expect(await accountsOf(db, member)).to.equal(0);
      expect(await membershipsOf(db, member)).to.equal(0);
      expect(await notesAbout(db, member)).to.equal(0);
      expect(await assigneeWritten(db)).to.deep.equal({
        assignee: "erased-member",
      });
      const workspaces = [DEFAULT_TENANT_ID, SECOND_WORKSPACE];
      expect(await removalsRun(db)).to.have.members(workspaces);
      const tries = await triesRun(db);
      expect(tries).to.have.length(1);
      expect(tries[0].tenantIds).to.have.members(workspaces);
    });
  }
});
