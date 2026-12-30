import { ImplementInterface } from "@antelopejs/interface-core";
import { SchemaInstance } from "@antelopejs/interface-database";
import { QueryStage } from "@antelopejs/interface-database/common";
import { type Session, SessionModel } from "@antelopejs/interface-dms/auth/db";
import {
  type Role,
  RoleModel,
  type TenantMember,
  TenantMemberModel,
} from "@antelopejs/interface-dms/db";
import { withPermissionAncestors } from "@antelopejs/interface-dms/internal/permission-ids";
import {
  PageController,
  internal as pageInterfaceInternal,
  pagesCategory,
} from "@antelopejs/interface-dms/page";
import type { PermissionTree } from "@antelopejs/interface-dms/permissions";
import * as permissionsInterface from "@antelopejs/interface-dms/permissions";
import * as permissionsResolverInterface from "@antelopejs/interface-dms/permissions-resolver";
import * as tenantAccessInterface from "@antelopejs/interface-dms/tenant-access";
import { expect } from "chai";
import { type UserNotification, UserNotificationsModel } from "../../db";
import {
  internal as pageImplInternal,
  resolvePermissionPreviewAccess,
} from "../../implementations/dms/page";
import * as permissionsImpl from "../../implementations/dms/permissions";
import * as permissionsResolverImpl from "../../implementations/dms/permissions-resolver";
import * as tenantAccessImpl from "../../implementations/dms/tenant-access";
import {
  buildAccountActivity,
  notificationInboxTable,
} from "../../pages/account";
import { collectGrantablePermissionIds } from "../../pages/members";
import {
  collectPermissionIds,
  mapRoleEditorTree,
} from "../../pages/permissions";
import { registerTestPage } from "../helpers/page-access";
import { sessionFixture } from "../helpers/table-fixtures";
import { plainPasswordUserFixture, userFixture } from "../helpers/user-fixture";

function registered(
  id: string,
  children: Record<string, PermissionTree> = {},
  defaultGranted?: boolean,
): PermissionTree {
  const data: PermissionTree["data"] = { id, title: id };
  if (defaultGranted) data.defaultGranted = true;
  return { data, children };
}

class StubMemberModel extends TenantMemberModel {
  constructor(private readonly member: TenantMember) {
    super(new SchemaInstance(QueryStage("instance", { id: undefined })));
  }

  override async getByUser(): Promise<TenantMember> {
    return this.member;
  }
}

class StubRoleModel extends RoleModel {
  constructor(private readonly roles: Role[]) {
    super(new SchemaInstance(QueryStage("instance", { id: undefined })));
  }

  override async getBy(): Promise<Role[]> {
    return this.roles;
  }
}

interface StubAccessModels {
  memberModel: TenantMemberModel;
  roleModel: RoleModel;
}

function makeStubAccessModels(permissions: string[]): StubAccessModels {
  const member = TenantMemberModel.fromPlainData({ roleIds: ["r1"] });
  const roles = [
    RoleModel.fromPlainData({
      _id: "r1",
      permissions: withPermissionAncestors(permissions),
    }),
  ];
  return {
    memberModel: new StubMemberModel(member),
    roleModel: new StubRoleModel(roles),
  };
}

type FilterValue = string | boolean | Date | null | undefined;

interface ScopedRow {
  userId: string;
  isDismissed?: boolean;
  createdAt?: Date;
}

function fieldValueOf(row: ScopedRow, field: keyof ScopedRow): FilterValue {
  if (field === "userId") return row.userId;
  if (field === "isDismissed") return row.isDismissed;
  return row.createdAt;
}

function createUserScopedTable<T extends ScopedRow>(
  rows: T[],
  indexCalls: Array<[string, string]>,
) {
  const wrap = (current: T[]) => ({
    getAll(value: string, index: keyof ScopedRow) {
      indexCalls.push([index, value]);
      return wrap(current.filter((row) => fieldValueOf(row, index) === value));
    },
    filter(
      predicate: (row: {
        key: (name: keyof ScopedRow) => {
          ne: (v: FilterValue) => boolean;
          eq: (v: FilterValue) => boolean;
        };
      }) => boolean,
    ) {
      return wrap(
        current.filter((row) =>
          predicate({
            key: (name) => ({
              ne: (value) => fieldValueOf(row, name) !== value,
              eq: (value) => fieldValueOf(row, name) === value,
            }),
          }),
        ),
      );
    },
    orderBy(field: keyof ScopedRow, direction = "asc") {
      const sign = direction === "desc" ? -1 : 1;
      return wrap(
        [...current].sort((a, b) => {
          const left = fieldValueOf(a, field);
          const right = fieldValueOf(b, field);
          if (left instanceof Date && right instanceof Date) {
            return sign * (left.getTime() - right.getTime());
          }
          return 0;
        }),
      );
    },
    slice(start: number, end: number) {
      return wrap(current.slice(start, end));
    },
    async run() {
      return current;
    },
  });
  return wrap(rows);
}

class InMemorySessionModel extends SessionModel {
  constructor(rows: Session[], calls: Array<[string, string]>) {
    super(new SchemaInstance(QueryStage("instance", { id: undefined })));
    Object.defineProperty(this, "table", {
      value: createUserScopedTable(rows, calls),
      configurable: true,
    });
  }
}

class InMemoryNotificationsModel extends UserNotificationsModel {
  constructor(rows: UserNotification[], calls: Array<[string, string]>) {
    super(new SchemaInstance(QueryStage("instance", { id: undefined })));
    Object.defineProperty(this, "table", {
      value: createUserScopedTable(rows, calls),
      configurable: true,
    });
  }
}

describe("[unit] verified cleanup — permission tree grantable ids (s03-r009)", () => {
  it("matches mapRoleEditorTree ids across unregistered, defaultGranted, lifted entries and empty categories", () => {
    const tree = {
      media: {
        children: {
          upload: registered("media.upload"),
        },
      },
      pages: registered("pages", {
        login: registered(
          "pages.login",
          { form: registered("pages.login.form") },
          true,
        ),
      }),
      settings: registered(
        "settings",
        {
          workspace: registered("settings.workspace", {
            roles: registered("settings.workspace.roles"),
          }),
          profile: registered("settings.profile", {}, true),
        },
        true,
      ),
      projects: registered("projects"),
    } satisfies Record<string, PermissionTree>;
    const categoryIds = new Set(["pages", "settings.workspace", "projects"]);
    const entryIds = new Set([
      "settings",
      "settings.workspace",
      "settings.workspace.roles",
      "settings.profile",
      "pages.login",
    ]);

    const grantable = collectGrantablePermissionIds(
      tree,
      categoryIds,
      entryIds,
    );
    const editorIds = new Set(
      collectPermissionIds(mapRoleEditorTree(tree, categoryIds, entryIds)),
    );

    expect([...grantable].sort()).to.deep.equal([...editorIds].sort());
    expect([...grantable].sort()).to.deep.equal([
      "media.upload",
      "projects",
      "settings.workspace",
      "settings.workspace.roles",
    ]);
  });
});

describe("[unit] verified cleanup — permission preview loss cache (s06-r005)", () => {
  const cleanups: Array<() => void> = [];
  const PAGE_ID = "pages.vc-cache-page";

  before(async () => {
    ImplementInterface(permissionsInterface, permissionsImpl);
    ImplementInterface(permissionsResolverInterface, permissionsResolverImpl);
    ImplementInterface(tenantAccessInterface, tenantAccessImpl);
    ImplementInterface(pageInterfaceInternal, pageImplInternal);
    cleanups.push(
      await registerTestPage(
        PageController("vc-cache-page", {
          displayName: "Verified Cleanup Cache Page",
          category: pagesCategory,
        }),
      ),
    );
  });

  after(() => {
    for (const cleanup of cleanups.splice(0)) cleanup();
  });

  it("caches pageLoses per tenant/user/permission scope and isolates distinct tenants", async () => {
    let calls = 0;
    const ownerA = userFixture({ _id: "vc-cache-owner-a", owner: true });
    const ownerB = userFixture({ _id: "vc-cache-owner-b", owner: true });
    const models = makeStubAccessModels([]);
    const check = async (page: { fullId: string }) => {
      calls += 1;
      return page.fullId === PAGE_ID;
    };

    const first = await resolvePermissionPreviewAccess({
      user: ownerA,
      ...models,
      tenantId: "vc-cache-tenant-a",
      previewPermissions: new Set(withPermissionAncestors([PAGE_ID])),
      pageLoses: check,
    });
    const callsAfterFirst = calls;
    expect(first.partialEntries).to.include(PAGE_ID);
    expect(callsAfterFirst).to.be.greaterThan(0);

    const second = await resolvePermissionPreviewAccess({
      user: ownerA,
      ...models,
      tenantId: "vc-cache-tenant-a",
      previewPermissions: new Set(withPermissionAncestors([PAGE_ID])),
      pageLoses: check,
    });
    expect(second.partialEntries).to.include(PAGE_ID);
    expect(calls).to.equal(callsAfterFirst);

    await resolvePermissionPreviewAccess({
      user: ownerB,
      ...models,
      tenantId: "vc-cache-tenant-b",
      previewPermissions: new Set(withPermissionAncestors([PAGE_ID])),
      pageLoses: check,
    });
    expect(calls).to.be.greaterThan(callsAfterFirst);
  });
});

describe("[unit] verified cleanup — account activity source scoping (s05-r023)", () => {
  it("queries sessions and notifications by userId index before building activity", async () => {
    const sessionCalls: Array<[string, string]> = [];
    const ownSession = sessionFixture({
      _id: "s-own",
      userId: "u-own",
      createdAt: new Date("2026-09-30T09:00:00Z"),
      lastActiveAt: new Date("2026-09-30T09:00:00Z"),
    });
    const otherSession = sessionFixture({
      _id: "s-other",
      userId: "u-other",
      createdAt: new Date("2026-09-30T10:00:00Z"),
      lastActiveAt: new Date("2026-09-30T10:00:00Z"),
    });
    const sessionModel = new InMemorySessionModel(
      [ownSession, otherSession],
      sessionCalls,
    );

    const sessions = await sessionModel.getByUserId("u-own");
    expect(sessionCalls).to.deep.equal([["userId", "u-own"]]);
    expect(sessions.map((row) => row._id)).to.deep.equal(["s-own"]);

    const notifCalls: Array<[string, string]> = [];
    const notificationRows: UserNotification[] = [
      {
        _id: "n-own",
        userId: "u-own",
        isDismissed: false,
        isRead: false,
        icon: "i-ph-bell",
        title: "$dms.notifications.messages.password_changed.title",
        description: "$dms.notifications.messages.password_changed.description",
        linkTo: null,
        params: null,
        tone: null,
        subjectId: "security",
        categoryId: "system",
        groupId: null,
        createdAt: new Date("2026-09-29T09:00:00Z"),
        updatedAt: new Date("2026-09-29T09:00:00Z"),
      },
      {
        _id: "n-other",
        userId: "u-other",
        isDismissed: false,
        isRead: false,
        icon: "i-ph-bell",
        title: "$dms.notifications.messages.password_changed.title",
        description: "$dms.notifications.messages.password_changed.description",
        linkTo: null,
        params: null,
        tone: null,
        subjectId: "security",
        categoryId: "system",
        groupId: null,
        createdAt: new Date("2026-09-29T10:00:00Z"),
        updatedAt: new Date("2026-09-29T10:00:00Z"),
      },
    ];
    const notifModel = new InMemoryNotificationsModel(
      notificationRows,
      notifCalls,
    );

    const notifications = await notifModel.getByUserId("u-own", 50);
    expect(notifCalls).to.deep.equal([["userId", "u-own"]]);
    expect(notifications.map((row) => row._id)).to.deep.equal(["n-own"]);

    const events = buildAccountActivity({
      user: plainPasswordUserFixture({
        _id: "u-own",
        createdAt: new Date("2025-01-01T00:00:00Z"),
      }),
      sessions,
      notifications,
      memberships: [],
      invites: [],
      currentSessionId: "s-own",
    });
    expect(events.map((event) => event.type)).to.deep.equal([
      "session_started",
      "password_changed",
      "account_created",
    ]);
  });
});

describe("[unit] verified cleanup — notification inbox displays (s02-r032)", () => {
  it("configures dms:inbox as the sole custom display with tabs and actions", async () => {
    const info = await notificationInboxTable().componentInfo;
    expect(info.options?.defaultDisplay).to.equal("dms:inbox");
    expect(info.options?.displays?.map((display) => display.id)).to.deep.equal([
      "dms:inbox",
    ]);
    const inboxDisplay = info.options?.displays?.[0];
    expect(inboxDisplay?.component).to.deep.include({
      componentName: "DmsNotificationInboxDisplay",
    });
    expect(inboxDisplay?.capabilities).to.deep.equal({
      search: false,
      sorting: false,
      filters: false,
    });
    expect(info.options?.tabs?.map((tab) => tab.id)).to.deep.equal([
      "all",
      "unread",
    ]);
  });
});
