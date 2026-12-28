import { AsyncLocalStorage } from "node:async_hooks";
import { GetModel } from "@antelopejs/interface-database-decorators";
import type { AxiosInstance } from "axios";
import { expect } from "chai";
import { AI_ACT_PERMISSION_ID } from "@antelopejs/interface-dms/ai";
import { UserModel } from "@antelopejs/interface-dms/auth/db";
import { DefaultLayout } from "@antelopejs/interface-dms/base/layouts";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import {
  RoleModel,
  type TenantMember,
  TenantMemberModel,
  tenantMembersTableName,
} from "@antelopejs/interface-dms/db";
import {
  type LayoutBannerContext,
  LayoutBannerVariant,
  RegisterLayoutBanner,
} from "@antelopejs/interface-dms/layout-banners";
import { withPermissionAncestors } from "@antelopejs/interface-dms/internal/permission-ids";
import { PageController, pagesCategory } from "@antelopejs/interface-dms/page";
import {
  type PermissionsResolverFn,
  RegisterPermissionsResolver,
  internal as resolverInternal,
} from "@antelopejs/interface-dms/permissions-resolver";
import { changeTenantMembers } from "@antelopejs/interface-dms/tenant-members";
import { applyTenantOwnership } from "@antelopejs/interface-dms/tenant-ownership";
import {
  resolvePermissionPreviewAccess,
  resolvePreviewPermissions,
} from "../../implementations/dms/page";
import {
  authorizedClient,
  type RegisteredUser,
  registerUser,
} from "../helpers/auth";
import { databaseReads, withDatabases } from "../helpers/database-reads";
import { resetDatabase } from "../helpers/db";
import { findUserByEmail } from "../helpers/fixtures";
import { registerTestPage } from "../helpers/page-access";
import { sessionAccessToken } from "../helpers/session-token";

const PAGE = "base-notes";
const SECOND_TENANT = "page-member-second";
const PREVIEWED_PAGE = "page-member-previewed";
const PREVIEWED_ACTION = `pages.${PREVIEWED_PAGE}.export`;
const INVITES_LIST = "settings.workspace.invites.table.list";
const HTTP_OK = 200;

interface Caller {
  userId: string;
  tenantId: string;
}

type ModuleQuestion = (caller: Caller) => Promise<void>;

interface PageBody {
  route: { hasAccess: boolean };
}

function registerResolver(resolver: PermissionsResolverFn): () => void {
  const info = { id: "page-member-resolver", resolver, order: 0 };
  RegisterPermissionsResolver(info);
  return () => resolverInternal.RegisterPermissionsResolver.unregister(info);
}

async function memberReads(
  userId: string,
  work: () => Promise<void>,
): Promise<number> {
  const reads = await databaseReads(work);
  return reads.filter(
    ({ table, commandJson }) =>
      table === tenantMembersTableName && commandJson.includes(userId),
  ).length;
}

async function editFromAnotherProcess(
  userId: string,
  fields: Partial<TenantMember>,
): Promise<void> {
  const edited = await withDatabases(async (all) => {
    let modified = 0;
    for (const db of all) {
      for (const { name } of await db.listCollections().toArray()) {
        if (!name.endsWith(tenantMembersTableName)) continue;
        const members = db.collection(name);
        const result = await members.updateMany({ userId }, { $set: fields });
        modified += result.modifiedCount;
      }
    }
    return modified;
  });
  expect(edited, "edited memberships").to.equal(1);
}

function membership({ userId, tenantId }: Caller) {
  return GetModel(TenantMemberModel, tenantId).getByUser(userId);
}

async function storedMembership(caller: Caller): Promise<TenantMember> {
  const member = await membership(caller);
  if (!member) throw new Error(`${caller.userId} is no member`);
  return member;
}

function openPage(client: AxiosInstance) {
  return client.get<PageBody>("/dms/page", { params: { path: `/${PAGE}` } });
}

async function askDuringPages(
  clients: AxiosInstance[],
  ask: ModuleQuestion,
): Promise<void> {
  const asked: Array<Promise<void>> = [];
  const unregister = RegisterLayoutBanner({
    key: "page-member-module",
    variant: LayoutBannerVariant.INFO,
    resolve: async ({ user, tenantId }: LayoutBannerContext) => {
      const asking = ask({ userId: user?._id ?? "", tenantId });
      asked.push(asking);
      await Promise.allSettled([asking]);
      return undefined;
    },
  });
  try {
    for (const response of await Promise.all(clients.map(openPage))) {
      expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_OK);
    }
  } finally {
    unregister();
  }
  expect(asked, "the module's questions").to.have.lengthOf(clients.length);
  await Promise.all(asked);
}

function meetingOf(count: number): () => Promise<void> {
  let arrived = 0;
  const { promise, resolve } = Promise.withResolvers<void>();
  return () => {
    arrived += 1;
    if (arrived >= count) resolve();
    return promise;
  };
}

async function memberHolding(permissions: string[]): Promise<RegisteredUser> {
  const [role] = await GetModel(RoleModel, DEFAULT_TENANT_ID).insert({
    name: `Holds ${permissions.join(", ")}`,
    permissions,
  });
  return registerUser({ roles_ids: [role] });
}

describe("[integration] the caller's membership in several page requests", () => {
  let member: RegisteredUser;
  let client: AxiosInstance;

  beforeEach(async () => {
    await resetDatabase();
    member = await memberHolding([PAGE]);
    client = authorizedClient(member.accessToken);
  });

  it("is read once per request, module code included (fails when the page, its layout, a badge, a resolver or a module reads it again, or when a request keeps it for the next)", async () => {
    const owner = await registerUser({ owner: true });
    const unregister = registerResolver(async (userId, tenantId, current) => {
      await membership({ userId, tenantId });
      return current;
    });
    const reads: number[] = [];
    try {
      for (const { userId, accessToken } of [member, member, owner, owner]) {
        const open = () =>
          askDuringPages([authorizedClient(accessToken)], async (caller) => {
            expect((await storedMembership(caller)).userId).to.equal(userId);
            expect((await storedMembership(caller)).userId).to.equal(userId);
          });
        reads.push(await memberReads(userId, open));
      }
    } finally {
      unregister();
    }
    expect(reads).to.deep.equal([1, 1, 1, 1]);
  });

  it("stays with its request while three members are served together (fails when one request reads the row of another)", async () => {
    const members = [
      member,
      await memberHolding([PAGE]),
      await memberHolding([PAGE]),
    ];
    const allServed = meetingOf(members.length);
    const seen = new Map<string, string>();

    await askDuringPages(
      members.map(({ accessToken }) => authorizedClient(accessToken)),
      async (caller) => {
        await allServed();
        seen.set(caller.userId, (await storedMembership(caller)).userId);
        for (const { userId } of members) {
          const other = await storedMembership({ ...caller, userId });
          expect(other.userId).to.equal(userId);
        }
      },
    );

    expect([...seen].every(([caller, row]) => caller === row)).to.equal(true);
    expect(seen.size).to.equal(members.length);
  });

  it("stays with its workspace while one member's two are served together (fails when one request or workspace reads the row of the other)", async () => {
    const second = GetModel(TenantMemberModel, SECOND_TENANT);
    await second.insert({
      userId: member.userId,
      roleIds: ["second-role"],
      isTenantOwner: true,
      invitedBy: null,
    });
    const secondToken = await sessionAccessToken(
      SECOND_TENANT,
      await findUserByEmail(member.email),
    );
    const bothServed = meetingOf(2);
    const served: string[] = [];

    await askDuringPages(
      [client, authorizedClient(secondToken)],
      async ({ userId, tenantId }) => {
        served.push(tenantId);
        await bothServed();
        for (const asked of [
          tenantId,
          DEFAULT_TENANT_ID,
          SECOND_TENANT,
          tenantId,
        ]) {
          const row = await storedMembership({ userId, tenantId: asked });
          expect(row.isTenantOwner, asked).to.equal(asked === SECOND_TENANT);
        }
      },
    );

    expect(served).to.have.members([DEFAULT_TENANT_ID, SECOND_TENANT]);
  });

  it("is read again by work that outlives the request (fails when a request's row stays readable once it is served)", async () => {
    let readLater = (): ReturnType<typeof membership> => {
      throw new Error("the page request never asked the module");
    };
    await askDuringPages([client], async (caller) => {
      const inRequest = AsyncLocalStorage.snapshot();
      readLater = () => inRequest(() => membership(caller));
      expect((await readLater())?.isTenantOwner).to.equal(false);
    });

    await editFromAnotherProcess(member.userId, { isTenantOwner: true });

    expect((await readLater())?.isTenantOwner).to.equal(true);
  });

  it("shows a role taken away on the next request (fails when a row is kept between requests)", async () => {
    const hasAccess = async () => (await openPage(client)).data.route.hasAccess;
    expect(await hasAccess()).to.equal(true);
    await editFromAnotherProcess(member.userId, { roleIds: [] });
    expect(await hasAccess()).to.equal(false);
  });
});

describe("[integration] the caller's membership inside one page request", () => {
  let member: RegisteredUser;
  let client: AxiosInstance;

  beforeEach(async () => {
    await resetDatabase();
    member = await memberHolding([PAGE]);
    client = authorizedClient(member.accessToken);
  });

  it("stays apart from a previewed role (fails when a preview answers the member's row, or the member a preview's)", async () => {
    const unregister = await registerTestPage(
      PageController(
        PREVIEWED_PAGE,
        { displayName: "Previewed", category: pagesCategory },
        DefaultLayout({
          headerActions: [
            {
              id: "export",
              label: "Export",
              target: { type: "page", url: `/${PREVIEWED_PAGE}/export` },
              permissionId: PREVIEWED_ACTION,
            },
          ],
        }),
      ),
    );
    const owner = await registerUser({ owner: true });
    const user = await findUserByEmail(owner.email);
    try {
      await askDuringPages(
        [authorizedClient(owner.accessToken)],
        async (caller) => {
          const actionsHiddenFrom = async (permissions: string[]) => {
            const access = await resolvePermissionPreviewAccess({
              path: `/${PREVIEWED_PAGE}`,
              user,
              memberModel: GetModel(TenantMemberModel, caller.tenantId),
              roleModel: GetModel(RoleModel, caller.tenantId),
              tenantId: caller.tenantId,
              previewPermissions: await resolvePreviewPermissions(
                caller.userId,
                caller.tenantId,
                new Set(withPermissionAncestors(permissions)),
              ),
            });
            return access.page?.hiddenHeaderActions;
          };
          const ownRoles = async () => (await storedMembership(caller)).roleIds;

          expect(await ownRoles()).to.deep.equal([]);
          expect(await actionsHiddenFrom([PREVIEWED_ACTION])).to.deep.equal([]);
          expect(await ownRoles()).to.deep.equal([]);
          expect(await actionsHiddenFrom([])).to.deep.equal(["export"]);
        },
      );
    } finally {
      unregister();
    }
  });

  it("shows the request its own writes (fails when a write leaves the row read before it)", async () => {
    await askDuringPages([client], async (caller) => {
      const { userId, tenantId } = caller;
      const model = GetModel(TenantMemberModel, tenantId);
      const roles = async () => (await storedMembership(caller)).roleIds;
      const { _id } = await storedMembership(caller);

      await model.update(_id, { roleIds: ["by-model"] });
      expect(await roles()).to.deep.equal(["by-model"]);

      await model.table
        .getAll(userId, "userId")
        .update({ roleIds: ["by-query"] })
        .run();
      expect(await roles()).to.deep.equal(["by-query"]);

      await model.delete(_id);
      expect(await membership(caller)).to.equal(undefined);

      await applyTenantOwnership(GetModel(UserModel), userId, tenantId, {
        roleIds: ["by-ownership"],
        isTenantOwner: false,
      });
      expect(await roles()).to.deep.equal(["by-ownership"]);
    });
  });

  it("is read again to decide a membership change (fails when the change is planned on the row the page read)", async () => {
    await askDuringPages([client], async (caller) => {
      expect((await storedMembership(caller)).isTenantOwner).to.equal(false);
      await editFromAnotherProcess(member.userId, { isTenantOwner: true });
      const planned = await changeTenantMembers(caller.tenantId, async () => {
        const { isTenantOwner } = await storedMembership(caller);
        return { changes: [], write: async () => isTenantOwner };
      });
      expect(planned).to.equal(true);
    });
  });
});

describe("[integration] the caller's membership in a permission check", () => {
  let member: RegisteredUser;
  let client: AxiosInstance;

  beforeEach(async () => {
    await resetDatabase();
    member = await memberHolding(withPermissionAncestors([INVITES_LIST]));
    client = authorizedClient(member.accessToken);
  });

  async function heldPermissions(): Promise<string[]> {
    const { status, data } = await client.get<string[]>("/dms/permissions");
    expect(status, JSON.stringify(data)).to.equal(HTTP_OK);
    return data;
  }

  it("is read once per check (fails when the owner grant reads again the row the check began with)", async () => {
    const reads: Record<string, number> = {};
    for (const url of [
      "/api/tables/admin-invites/list",
      "/dms/permissions",
      "/dms/sitelayout",
    ]) {
      reads[url] = await memberReads(member.userId, async () => {
        const { status, data } = await client.get<unknown>(url);
        expect(status, JSON.stringify(data)).to.equal(HTTP_OK);
      });
    }
    expect(reads).to.deep.equal({
      "/api/tables/admin-invites/list": 1,
      "/dms/permissions": 1,
      "/dms/sitelayout": 1,
    });
  });

  it("shows the owner grant what a resolver wrote before it (fails when the grant answers from the row read before the write)", async () => {
    let isTenantOwner = false;
    const unregister = registerResolver(async (userId, tenantId, current) => {
      const { _id } = await storedMembership({ userId, tenantId });
      await GetModel(TenantMemberModel, tenantId).update(_id, {
        isTenantOwner,
      });
      return current;
    });
    try {
      for (isTenantOwner of [true, false]) {
        const held = await heldPermissions();
        expect(held.includes(AI_ACT_PERMISSION_ID)).to.equal(isTenantOwner);
      }
    } finally {
      unregister();
    }
  });
});
