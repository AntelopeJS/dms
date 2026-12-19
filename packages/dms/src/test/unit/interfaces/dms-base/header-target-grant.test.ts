import type { ControllerClass } from "@antelopejs/interface-api";
import { GetMetadata, ImplementInterface } from "@antelopejs/interface-core";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { assert, expect } from "chai";
import { z } from "zod";
import * as guardsImpl from "../../../../implementations/dms/guards";
import * as pageImpl from "../../../../implementations/dms/page";
import * as permissionsImpl from "../../../../implementations/dms/permissions";
import * as permissionsResolverImpl from "../../../../implementations/dms/permissions-resolver";
import * as dmsAuthImpl from "../../../../implementations/dms-auth";
import {
  createRole,
  loadRoleEditorTree,
  type RoleEditorPermissionNode,
} from "../../../../pages/permissions";
import type { TenantTokenInput } from "@antelopejs/interface-dms/auth";
import { DefaultDataTypes } from "@antelopejs/interface-dms/base/data-types/default-types";
import { Calendar } from "@antelopejs/interface-dms/base/calendar";
import { DefaultLayout } from "@antelopejs/interface-dms/base/layouts";
import { Matrix } from "@antelopejs/interface-dms/base/matrix";
import { TableView } from "@antelopejs/interface-dms/base/table-view";
import {
  type Action,
  ComponentBuilder,
} from "@antelopejs/interface-dms/component";
import { RoleModel, TenantMemberModel } from "@antelopejs/interface-dms/db";
import * as pageInterface from "@antelopejs/interface-dms/page";
import {
  GetPageLayoutBySlug,
  PageController,
  PageMetadata,
  pagesCategory,
  RegisterPage,
} from "@antelopejs/interface-dms/page";
import * as permissionsInterface from "@antelopejs/interface-dms/permissions";
import * as permissionsResolverInterface from "@antelopejs/interface-dms/permissions-resolver";
import { httpRejectionOf } from "../../../helpers/http-rejection";
import { userFixture } from "../../../helpers/user-fixture";

const TENANT = "header-target-grant-tenant";
const OWNER = { tenantId: TENANT, permissions: new Set(["*"]) };
const HTTP_FORBIDDEN = 403;
const LISTED_PAGE_TITLE = "Header target beside a list";

const CALENDAR_OPTIONS = {
  source: {
    fetchUrl: "/api/header-target-grant/events",
    saveUrl: "/api/header-target-grant/events/save",
  },
};

const MATRIX_OPTIONS = {
  fetchUrl: "/api/header-target-grant/stock",
  saveUrl: "/api/header-target-grant/stock/save",
  rowIdKey: "id",
  columns: {
    store: {
      name: "Store",
      type: new DefaultDataTypes.StringType(),
      editable: false,
    },
  },
} satisfies Parameters<typeof Matrix>[0];

const scheduleCalendar = Calendar(CALENDAR_OPTIONS);
const stockMatrix = Matrix(MATRIX_OPTIONS);
const listedMatrix = Matrix(MATRIX_OPTIONS);
const disposedCalendar = Calendar(CALENDAR_OPTIONS);

class CalendarHeaderPage extends PageController(
  "header-target-calendar",
  { displayName: "Header target calendar", category: pagesCategory },
  DefaultLayout({
    headerActions: [
      {
        id: "open",
        label: "Schedule",
        target: { type: "modal", component: scheduleCalendar },
      },
    ],
  }),
) {}

class MatrixHeaderPage extends PageController(
  "header-target-matrix",
  { displayName: "Header target matrix", category: pagesCategory },
  DefaultLayout({
    headerActions: [
      {
        id: "open",
        label: "Stock",
        target: {
          type: "drawer",
          component: new ComponentBuilder("test-panel")
            .options({})
            .child("grid", stockMatrix),
        },
      },
    ],
  }),
) {}

class ListedPage extends PageController(
  "header-target-listed",
  { displayName: LISTED_PAGE_TITLE, category: pagesCategory },
  DefaultLayout({
    headerActions: [
      {
        id: "open",
        label: "Stock",
        target: { type: "drawer", component: listedMatrix },
      },
    ],
  }),
) {
  static list = TableView.fromSource({
    fetchUrl: MATRIX_OPTIONS.fetchUrl,
    columns: MATRIX_OPTIONS.columns,
  });
}

class DisposedPage extends PageController(
  "header-target-disposed",
  { displayName: "Header target disposed", category: pagesCategory },
  DefaultLayout({
    headerActions: [
      {
        id: "open",
        label: "Schedule",
        target: { type: "modal", component: disposedCalendar },
      },
    ],
  }),
) {}

class SharedEditPage extends PageController(
  "header-target-shared",
  { displayName: "Header target shared edit", category: pagesCategory },
  DefaultLayout({
    headerActions: [
      {
        id: "schedule",
        label: "Schedule",
        target: { type: "modal", component: Calendar(CALENDAR_OPTIONS) },
      },
      {
        id: "stock",
        label: "Stock",
        target: { type: "drawer", component: Matrix(MATRIX_OPTIONS) },
      },
    ],
  }),
) {}

const Saving = z.object({
  saveUrl: z.string().optional(),
  source: z.object({ saveUrl: z.string().optional() }).optional(),
});

const OpenedBlock = z.object({
  options: Saving,
  children: z
    .array(
      z.object({ id: z.string(), component: z.object({ options: Saving }) }),
    )
    .optional(),
});

const ServedLayout = z.object({
  layout: z.object({
    options: z.object({
      headerActions: z.array(
        z.object({
          id: z.string(),
          target: z.object({ component: OpenedBlock }),
        }),
      ),
    }),
  }),
});

interface HeaderTargetCase {
  name: string;
  page: ControllerClass;
  pagePermission: string;
  editAction: Action;
  editLabel: string;
  saveUrl: string;
  saving: (opened: z.infer<typeof OpenedBlock>) => z.infer<typeof Saving>;
}

const CASES: HeaderTargetCase[] = [
  {
    name: "a Calendar a header modal opens",
    page: CalendarHeaderPage,
    pagePermission: "pages.header-target-calendar",
    editAction: scheduleCalendar.editAction,
    editLabel: "$dms.calendar.action_edit",
    saveUrl: CALENDAR_OPTIONS.source.saveUrl,
    saving: (opened) => opened.options.source ?? {},
  },
  {
    name: "a Matrix nested in the block a header drawer opens",
    page: MatrixHeaderPage,
    pagePermission: "pages.header-target-matrix",
    editAction: stockMatrix.editAction,
    editLabel: "$dms.matrix.action_edit",
    saveUrl: MATRIX_OPTIONS.saveUrl,
    saving: (opened) => {
      const grid = opened.children?.find((child) => child.id === "grid");
      assert.isDefined(grid, "the drawer's block lost its Matrix child");
      return grid.component.options;
    },
  },
];

function findNode(
  nodes: RoleEditorPermissionNode[],
  id: string,
): RoleEditorPermissionNode | undefined {
  for (const node of nodes) {
    if (node.id === id) return node;
    const found = findNode(node.children ?? [], id);
    if (found) return found;
  }
  return undefined;
}

async function memberWithRole(
  userId: string,
  permissions: string[],
): Promise<void> {
  const roleId = await createRole(OWNER, {
    name: userId,
    description: "",
    permissions,
  });
  await GetModel(TenantMemberModel, TENANT).insert({
    _id: userId,
    userId,
    roleIds: [roleId],
    isTenantOwner: false,
    joinedAt: new Date(),
    invitedBy: null,
  });
}

async function servedSaving(
  testCase: HeaderTargetCase,
  userId: string,
): Promise<z.infer<typeof Saving>> {
  const slug =
    GetMetadata(testCase.page, PageMetadata).pageInfo?.fullSlug ?? "";
  const handler = GetPageLayoutBySlug(slug);
  assert.isDefined(handler, `no layout handler registered for ${slug}`);
  const layout = ServedLayout.parse(
    await handler({
      user: userFixture({ _id: userId }),
      memberModel: GetModel(TenantMemberModel, TENANT),
      roleModel: GetModel(RoleModel, TENANT),
      tenantId: TENANT,
    }),
  );
  const button = layout.layout.options.headerActions.find(
    (action) => action.id === "open",
  );
  assert.isDefined(button, "the header button was not served");
  return testCase.saving(button.target.component);
}

async function guardedSave(
  action: Action,
  userId: string,
): ReturnType<typeof guardsImpl.internal.AuthUserWithPermissionValidator> {
  const previousValidator = dmsAuthImpl.internal.AuthUserValidator;
  Object.defineProperty(dmsAuthImpl.internal, "AuthUserValidator", {
    configurable: true,
    value: async () => ({ _id: userId }),
  });
  try {
    const token: TenantTokenInput = {
      id: userId,
      rawToken: `${userId}-token`,
      tenantId: TENANT,
    };
    return await guardsImpl.internal.AuthUserWithPermissionValidator(
      action,
      token,
      { bypassTenantAccessGate: true },
    );
  } finally {
    Object.defineProperty(dmsAuthImpl.internal, "AuthUserValidator", {
      configurable: true,
      value: previousValidator,
    });
  }
}

describe("[unit] interfaces/dms-base — header target grant", () => {
  const pages = [
    CalendarHeaderPage,
    MatrixHeaderPage,
    ListedPage,
    DisposedPage,
    SharedEditPage,
  ];

  before(async () => {
    ImplementInterface(permissionsInterface, permissionsImpl);
    ImplementInterface(permissionsResolverInterface, permissionsResolverImpl);
    ImplementInterface(pageInterface, pageImpl);
    for (const page of pages) RegisterPage()(page);
    await new Promise((resolve) => setImmediate(resolve));
  });

  after(() => {
    for (const page of pages) {
      const { pageInfo } = GetMetadata(page, PageMetadata);
      if (pageInfo) pageInterface.internal.RegisterPage.unregister(pageInfo);
    }
  });

  for (const testCase of CASES) {
    const editPermission = `${testCase.pagePermission}.edit`;

    it(`lists the edit action of ${testCase.name} under its page in the roles editor (fails when the block a header button opens registers no permission)`, async () => {
      const page = findNode(
        await loadRoleEditorTree(),
        testCase.pagePermission,
      );

      assert.isDefined(page, "the roles editor does not list the page");
      const edit = page.children?.find((node) => node.id === editPermission);
      expect(edit?.label).to.equal(testCase.editLabel);
    });

    it(`serves ${testCase.name} its save route to a role given that edit in the roles editor, and the route's editAction guard admits it (fails when that editAction resolves to no permission, or to another than the editor lists)`, async () => {
      const userId = `${testCase.pagePermission}-editor`;
      await memberWithRole(userId, [editPermission]);

      expect((await servedSaving(testCase, userId)).saveUrl).to.equal(
        testCase.saveUrl,
      );
      expect(await guardedSave(testCase.editAction, userId)).to.deep.equal({
        _id: userId,
      });
    });

    it(`serves ${testCase.name} no save route to a role given only its page, and the route's editAction guard refuses it naming that edit (fails when the guard resolves to no permission or to another)`, async () => {
      const userId = `${testCase.pagePermission}-reader`;
      await memberWithRole(userId, [testCase.pagePermission]);

      expect(await servedSaving(testCase, userId)).to.not.have.property(
        "saveUrl",
      );
      const error = await httpRejectionOf(
        guardedSave(testCase.editAction, userId),
      );
      expect(error.getStatus()).to.equal(HTTP_FORBIDDEN);
      expect(error.getBody()).to.equal(
        JSON.stringify({
          message: "$dms.refusals.permissions.missing_permission",
          params: { permissionId: editPermission },
        }),
      );
    });
  }

  it("gives no position to a header block whose action shares its id with a component of the page, so it takes none of that component's grant (fails when the block's actions register over the component or resolve to its id)", async () => {
    const tree = await loadRoleEditorTree();

    expect(findNode(tree, "pages.header-target-listed.list")?.label).to.equal(
      LISTED_PAGE_TITLE,
    );
    expect(findNode(tree, "pages.header-target-listed.edit")).to.equal(
      undefined,
    );
    expect(listedMatrix.editAction.permissionId).to.equal(undefined);
  });

  it("lists the edit that a header Calendar and a header Matrix share with the Matrix's list as its dependency (fails when the shared grant keeps only the first block's dependencies)", async () => {
    const edit = findNode(
      await loadRoleEditorTree(),
      "pages.header-target-shared.edit",
    );

    expect(edit?.dependencies).to.deep.equal([
      "pages.header-target-shared.list",
    ]);
  });

  it("releases the position and the grants of a header block when its page goes away (fails when the page's teardown leaves either behind)", async () => {
    const editPermission = "pages.header-target-disposed.edit";
    expect(disposedCalendar.editAction.permissionId).to.equal(editPermission);

    GetMetadata(DisposedPage, PageMetadata).Dispose();

    expect(disposedCalendar.editAction.permissionId).to.equal(undefined);
    expect(await permissionsInterface.GetPermission(editPermission)).to.equal(
      undefined,
    );
  });
});
