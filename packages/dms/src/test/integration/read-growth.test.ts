import { GetModel } from "@antelopejs/interface-database-decorators";
import { runAsCron } from "@antelopejs/interface-dms/audit-trail";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import { UserModel, USERS_TABLE_NAME } from "@antelopejs/interface-dms/auth/db";
import {
  RoleModel,
  ROLES_TABLE_NAME,
  TenantMemberModel,
  tenantMembersTableName,
  USER_INVITES_TABLE_NAME,
  UserInviteModel,
} from "@antelopejs/interface-dms/db";
import { InviteResolutionsModel } from "@antelopejs/interface-dms/db/internal/inviteResolutions.model";
import { inviteResolutionsTableName } from "@antelopejs/interface-dms/db/internal/table-names";
import { tenantLifecycleTableName } from "@antelopejs/interface-dms/db/internal/tenantLifecycle.table";
import { pageRoutePath } from "@antelopejs/interface-dms/page";
import type { AxiosInstance } from "axios";
import { expect } from "chai";
import {
  CLEANUP_USER_INVITES_CRON_NAME,
  runCleanupUserInvites,
} from "../../crons";
import { UserNotificationsModel } from "../../db/models";
import {
  userNotificationPreferencesTableName,
  userNotificationsTableName,
} from "../../db/tables";
import {
  authorizedClient,
  registerUser,
  type RegisteredUser,
  welcomeStored,
} from "../helpers/auth";
import { databaseReads } from "../helpers/database-reads";
import { resetDatabase } from "../helpers/db";

const HTTP_OK = 200;
const DAY_MS = 24 * 60 * 60 * 1000;
const FEW = 2;
const MANY = 12;
const CLEAN_UP_TABLES = [
  USER_INVITES_TABLE_NAME,
  inviteResolutionsTableName,
  tenantLifecycleTableName,
  tenantMembersTableName,
  userNotificationPreferencesTableName,
  userNotificationsTableName,
];
const OVERVIEW_TABLES = [
  ROLES_TABLE_NAME,
  tenantMembersTableName,
  USER_INVITES_TABLE_NAME,
  USERS_TABLE_NAME,
];

function numbered<T>(count: number, make: (index: number) => T): T[] {
  return Array.from({ length: count }, (_, index) => make(index));
}

type Reads = Map<string, number>;

function expectNoReadPerRow(forFew: Reads, forMany: Reads): void {
  const growth = [...forFew].map(([table, few]) => ({
    table,
    few,
    many: forMany.get(table) ?? 0,
  }));
  expect(
    growth.filter(({ few, many }) => many - few >= MANY - FEW),
  ).to.deep.equal([]);
}

describe("[integration] reads that do not grow with the rows", () => {
  let owner: RegisteredUser;
  let client: AxiosInstance;

  beforeEach(async () => {
    await resetDatabase();
    owner = await registerUser({ owner: true });
    client = authorizedClient(owner.accessToken);
    await welcomeStored(owner.userId);
  });

  async function readsOf(
    tables: string[],
    work: () => Promise<void>,
  ): Promise<Reads> {
    const reads = await databaseReads(work);
    return new Map(
      tables.map((name) => [
        name,
        reads.filter(({ table }) => table === name).length,
      ]),
    );
  }

  async function readsOfRoute(tables: string[], path: string): Promise<Reads> {
    return readsOf(tables, async () => {
      const { status, data } = await client.get<unknown>(path);
      expect(status, JSON.stringify(data)).to.equal(HTTP_OK);
    });
  }

  async function insertExpiredInvites(count: number): Promise<void> {
    await GetModel(UserInviteModel, DEFAULT_TENANT_ID).insert(
      numbered(count, (index) => ({
        email: `late-${count}-${index}@read-growth.test`,
        token: `late-${count}-${index}`,
        language: "en",
        roles_ids: [],
        asTenantOwner: false,
        createdAt: new Date(Date.now() - 2 * DAY_MS),
        expiresAt: new Date(Date.now() - DAY_MS),
        invitedBy: owner.userId,
      })),
    );
  }

  async function cleanUp(): Promise<void> {
    await runAsCron(CLEANUP_USER_INVITES_CRON_NAME, runCleanupUserInvites);
  }

  it("cleans up expired invites in as many reads for many as for a few (fails when each invite reads its own decision, admission or inviter)", async () => {
    await insertExpiredInvites(1);
    await cleanUp();
    await insertExpiredInvites(FEW);
    const forFew = await readsOf(CLEAN_UP_TABLES, cleanUp);
    await insertExpiredInvites(MANY);
    const forMany = await readsOf(CLEAN_UP_TABLES, cleanUp);

    expectNoReadPerRow(forFew, forMany);
    const decisions = await GetModel(
      InviteResolutionsModel,
      DEFAULT_TENANT_ID,
    ).getBy("completed", true);
    expect(
      decisions.filter(({ reason }) => reason === "expired"),
    ).to.have.length(1 + FEW + MANY);
    expect(
      await GetModel(UserInviteModel, DEFAULT_TENANT_ID).getAll(),
    ).to.deep.equal([]);
    const inbox = await GetModel(UserNotificationsModel).getByUserId(
      owner.userId,
    );
    expect(
      inbox.filter(({ title }) => title.includes("invite_expired")),
    ).to.have.length(1 + FEW + MANY);
  });

  it("draws the roles in as many reads for many as for a few (fails when each role reads its own holders)", async () => {
    const insertRoles = async (count: number) => {
      const ids = await GetModel(RoleModel, DEFAULT_TENANT_ID).insert(
        numbered(count, (index) => ({
          name: `Role ${count}-${index}`,
          permissions: [],
        })),
      );
      await GetModel(TenantMemberModel, DEFAULT_TENANT_ID).insert(
        ids.map((roleId) => ({
          userId: `holder-of-${roleId}`,
          roleIds: [roleId],
          isTenantOwner: false,
          joinedAt: new Date(),
          invitedBy: null,
        })),
      );
    };
    const overview = pageRoutePath("/settings/workspace/roles", "/overview");
    await insertRoles(FEW);
    const forFew = await readsOfRoute(OVERVIEW_TABLES, overview);
    await insertRoles(MANY);

    expectNoReadPerRow(forFew, await readsOfRoute(OVERVIEW_TABLES, overview));
  });

  it("lists what the inbox holds in one read, however many categories it has (fails when each category reads the inbox again)", async () => {
    const feed = GetModel(UserNotificationsModel);
    for (const index of numbered(MANY, (at) => at)) {
      await feed.create({
        userId: owner.userId,
        icon: "i-ph-bell",
        title: `$read_growth.title_${index}`,
        description: "$read_growth.description",
        categoryId: `category-${index}`,
        subjectId: "subject",
      });
    }

    expect(
      await readsOfRoute(
        [userNotificationsTableName],
        pageRoutePath("/settings/user/notifications", "/facets"),
      ),
    ).to.deep.equal(new Map([[userNotificationsTableName, 1]]));
  });
});

describe("[integration] the members a request names", () => {
  let client: AxiosInstance;
  let memberIds: string[];

  before(async () => {
    await resetDatabase();
    const owner = await registerUser({ owner: true });
    client = authorizedClient(owner.accessToken);
    await welcomeStored(owner.userId);
    const userIds = await GetModel(UserModel).insert(
      numbered(MANY, (index) => ({
        name: `Member ${index}`,
        email: `member-${index}@read-growth.test`,
        isValidated: true,
      })),
    );
    memberIds = await GetModel(TenantMemberModel, DEFAULT_TENANT_ID).insert(
      userIds.map((userId) => ({
        userId,
        roleIds: [],
        isTenantOwner: false,
        joinedAt: new Date(),
        invitedBy: null,
      })),
    );
  });

  async function namesOf(ids: string, idKey: string): Promise<string[]> {
    const { status, data } = await client.get<{
      results: { name: string }[];
    }>("/api/tables/members/select", { params: { ids, idKey, limit: 1 } });
    expect(status, JSON.stringify(data)).to.equal(HTTP_OK);
    return data.results.map(({ name }) => name);
  }

  it("are found before their users are joined (fails when a request that names one member joins the user of every member)", async () => {
    const reads = await databaseReads(async () => {
      expect(await namesOf(memberIds[MANY - 1], "_id")).to.deep.equal([
        `Member ${MANY - 1}`,
      ]);
    });

    const eachMemberOnce = 2 * (memberIds.length + 1);
    const theNamedUser = 4;
    expect(
      reads
        .filter(({ table }) => table === tenantMembersTableName)
        .map(({ examined }) => examined)
        .filter((examined) => examined > eachMemberOnce + theNamedUser),
    ).to.deep.equal([]);
  });

  it("are found by a joined column (fails when the join always waits for the named rows)", async () => {
    expect(await namesOf("Member 0", "name")).to.deep.equal(["Member 0"]);
  });
});

describe("[integration] the Roles badge of a page visit", () => {
  it("is counted in the database (fails when it loads the roles to count them, counts another workspace's or leaves out the owner's row)", async () => {
    await resetDatabase();
    const { accessToken } = await registerUser({ owner: true });
    const client = authorizedClient(accessToken);
    const insertRoles = (tenantId: string, count: number) =>
      GetModel(RoleModel, tenantId).insert(
        numbered(count, (index) => ({
          name: `Role ${index}`,
          permissions: [],
        })),
      );
    const rolesBadge = async () => {
      const { status, data } = await client.get<{
        navBadges: Record<string, { badge: string }>;
      }>("/dms/page", { params: { path: "/settings", shared: "false" } });
      expect(status, JSON.stringify(data)).to.equal(HTTP_OK);
      return data.navBadges["settings.workspace.roles"]?.badge;
    };

    await insertRoles("read-growth-second", MANY);
    expect(await rolesBadge()).to.equal("1");
    await insertRoles(DEFAULT_TENANT_ID, FEW);
    const reads = await databaseReads(async () => {
      expect(await rolesBadge()).to.equal(String(FEW + 1));
    });

    expect(
      reads
        .filter(({ table }) => table === ROLES_TABLE_NAME)
        .map(({ returned }) => returned),
    ).to.deep.equal([1]);
  });
});
