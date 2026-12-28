import { setTimeout as sleep } from "node:timers/promises";
import { GetModel } from "@antelopejs/interface-database-decorators";
import {
  SESSIONS_TABLE_NAME,
  UserModel,
} from "@antelopejs/interface-dms/auth/db";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import { RoleModel } from "@antelopejs/interface-dms/db";
import { keepAccessFor } from "@antelopejs/interface-dms/internal/kept-access";
import type { AxiosInstance } from "axios";
import { expect } from "chai";
import {
  authorizedClient,
  type RegisteredUser,
  registerUser,
} from "../helpers/auth";
import { withDatabases } from "../helpers/database-reads";
import { resetDatabase } from "../helpers/db";

const PAGE = "base-notes";
const LONGER_THAN_A_TEST = 600;
const LAST_SEEN_TIMEOUT_MS = 5000;
const LAST_SEEN_POLL_MS = 20;
const HTTP_OK = 200;
const HTTP_UNAUTHORIZED = 401;

interface PageBody {
  route: { hasAccess: boolean };
}

async function signOutFromAnotherServer(userId: string): Promise<void> {
  const deleted = await withDatabases(async (all) => {
    let count = 0;
    for (const db of all) {
      for (const { name } of await db.listCollections().toArray()) {
        if (!name.endsWith(`__${SESSIONS_TABLE_NAME}`)) continue;
        const sessions = db.collection(name);
        count += (await sessions.deleteMany({ userId })).deletedCount;
      }
    }
    return count;
  });
  expect(deleted, "deleted sessions").to.equal(1);
}

async function lastSeen(userId: string): Promise<void> {
  const deadline = Date.now() + LAST_SEEN_TIMEOUT_MS;
  while (!(await GetModel(UserModel).get(userId))?.lastActiveAt) {
    if (Date.now() > deadline) throw new Error(`${userId} was never seen`);
    await sleep(LAST_SEEN_POLL_MS);
  }
}

describe("[integration] access kept between requests", () => {
  let role: string;
  let member: RegisteredUser;
  let client: AxiosInstance;

  const openPage = () =>
    client.get<PageBody>("/dms/page", { params: { path: `/${PAGE}` } });

  beforeEach(async () => {
    await resetDatabase();
    keepAccessFor(LONGER_THAN_A_TEST);
    [role] = await GetModel(RoleModel, DEFAULT_TENANT_ID).insert({
      name: "Reads the page",
      permissions: [PAGE],
    });
    member = await registerUser({ roles_ids: [role] });
    client = authorizedClient(member.accessToken);
    expect((await openPage()).data.route.hasAccess).to.equal(true);
  });

  afterEach(() => keepAccessFor(0));

  it("refuses a session signed out through this server on the next request (fails when a write leaves what was kept)", async () => {
    await client.post("/api/auth/logout", { token: member.refreshToken });
    expect((await openPage()).status).to.equal(HTTP_UNAUTHORIZED);
  });

  it("closes the page to a role that lost it on the next request (fails when a write leaves the permissions kept)", async () => {
    await GetModel(RoleModel, DEFAULT_TENANT_ID).update(role, {
      permissions: [],
    });
    expect((await openPage()).data.route.hasAccess).to.equal(false);
  });

  it("serves a session another server signed out until the time is up (fails when every request reads the session, or when the note of a last visit forgets it)", async () => {
    await lastSeen(member.userId);
    await signOutFromAnotherServer(member.userId);
    expect((await openPage()).status).to.equal(HTTP_OK);
    keepAccessFor(0);
    expect((await openPage()).status).to.equal(HTTP_UNAUTHORIZED);
  });
});
