import { Controller } from "@antelopejs/interface-api";
import { GetMetadata, ImplementInterface } from "@antelopejs/interface-core";
import {
  DataController,
  RegisterDataController,
} from "@antelopejs/interface-data-api";
import {
  Access,
  AccessMode,
  ModelReference,
} from "@antelopejs/interface-data-api/metadata";
import {
  BasicDataModel,
  Field,
  GetModel,
  Model,
  RegisterTable,
  Table,
} from "@antelopejs/interface-database-decorators";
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
import { DefaultLayout } from "@antelopejs/interface-dms/base/layouts";
import { Matrix } from "@antelopejs/interface-dms/base/matrix";
import {
  Column,
  TableView,
  TableViewRoutes,
} from "@antelopejs/interface-dms/base/table-view";
import {
  type Action,
  ComponentBuilder,
} from "@antelopejs/interface-dms/component";
import { CORE_SCHEMA_NAME } from "@antelopejs/interface-dms/constants";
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
import { defined } from "../../../helpers/defined";
import { derivedController } from "../../../helpers/derived-controller";
import { httpRejectionOf } from "../../../helpers/http-rejection";
import { userFixture } from "../../../helpers/user-fixture";

const TENANT = "embedded-block-grant-tenant";
const OWNER = { tenantId: TENANT, permissions: new Set(["*"]) };
const HTTP_FORBIDDEN = 403;
const PAGE_ID = "embedded-block-grant";
const PAGE_PERMISSION = `pages.${PAGE_ID}`;
const ROOMS_TABLE = "embedded-block-grant-rooms";
const ROOMS_LOCATION = "/api/embedded-block-grant/rooms";

const MATRIX_OPTIONS = {
  fetchUrl: "/api/embedded-block-grant/stock",
  saveUrl: "/api/embedded-block-grant/stock/save",
  rowIdKey: "id",
  columns: {
    store: {
      name: "Store",
      type: new DefaultDataTypes.StringType(),
      editable: false,
    },
  },
} satisfies Parameters<typeof Matrix>[0];

const SOURCE_OPTIONS = {
  fetchUrl: MATRIX_OPTIONS.fetchUrl,
  columns: MATRIX_OPTIONS.columns,
};

@RegisterTable(ROOMS_TABLE, CORE_SCHEMA_NAME)
class Room extends Table {
  @Field("string") declare name: string;
}

class RoomModel extends BasicDataModel(Room, ROOMS_TABLE) {}

@RegisterDataController()
class RoomAPI extends DataController(
  Room,
  {
    list: TableViewRoutes.List,
    new: TableViewRoutes.New,
    edit: TableViewRoutes.Edit,
  },
  Controller(ROOMS_LOCATION),
) {
  @ModelReference()
  @Model(RoomModel)
  declare model: RoomModel;
  @Column({ name: "Name", type: new DefaultDataTypes.StringType() })
  @Access(AccessMode.ReadWrite)
  declare name: string;
}

@RegisterDataController()
class RoomListAPI extends DataController(
  Room,
  { list: TableViewRoutes.List },
  Controller(`${ROOMS_LOCATION}-list`),
) {}

const roomTable = (suffix: string) =>
  TableView(derivedController(Room, RoomAPI, `${ROOMS_LOCATION}-${suffix}`), {
    realtime: false,
  });

const buttonRooms = roomTable("button");
const rowRooms = roomTable("row");
const headerMatrix = Matrix(MATRIX_OPTIONS);
const tableMatrix = Matrix(MATRIX_OPTIONS);
const sheetMatrix = Matrix(MATRIX_OPTIONS);
const rowsMatrix = Matrix(MATRIX_OPTIONS);
const disposedMatrix = Matrix(MATRIX_OPTIONS);
const reviewPanel = new ComponentBuilder("test-panel")
  .options({})
  .action("review", { title: "Review the rooms" })
  .action("edit", { title: "Edit the review", dependencies: ["review"] });

class HostsPage extends PageController(
  PAGE_ID,
  { displayName: "Embedded block grant", category: pagesCategory },
  DefaultLayout({
    headerActions: [
      {
        id: "open",
        label: "Open",
        target: {
          type: "drawer",
          component: TableView.fromSource({
            ...SOURCE_OPTIONS,
            rowActions: {
              custom: [
                {
                  label: "Plan",
                  target: { type: "drawer", component: headerMatrix },
                },
              ],
            },
          }),
        },
      },
    ],
  }),
) {
  static buildings = TableView.fromSource({
    ...SOURCE_OPTIONS,
    customButtons: [
      {
        id: "rooms",
        label: "Rooms",
        target: { type: "drawer", component: buttonRooms },
      },
    ],
  });

  static floors = TableView.fromSource({
    ...SOURCE_OPTIONS,
    rowActions: {
      custom: [
        { label: "Rooms", target: { type: "drawer", component: rowRooms } },
      ],
    },
  });

  static desk = TableView(
    derivedController(Room, RoomAPI, `${ROOMS_LOCATION}-desk`),
    {
      realtime: false,
      customButtons: [
        {
          id: "review",
          label: "Review",
          target: { type: "drawer", component: reviewPanel },
        },
      ],
    },
  );

  static table = TableView.fromSource({
    ...SOURCE_OPTIONS,
    rowActions: {
      custom: [
        { label: "Plan", target: { type: "drawer", component: tableMatrix } },
      ],
    },
  });

  static sheet = TableView.fromSource({
    ...SOURCE_OPTIONS,
    customButtons: [
      {
        id: "stock",
        label: "Stock",
        target: { type: "drawer", component: sheetMatrix },
      },
    ],
  });

  static rows = TableView(RoomListAPI, {
    realtime: false,
    rowActions: {
      custom: [
        { label: "Plan", target: { type: "drawer", component: rowsMatrix } },
      ],
    },
  });
}

class DisposedPage extends PageController("embedded-block-disposed", {
  displayName: "Embedded block disposed",
  category: pagesCategory,
}) {
  static table = TableView.fromSource({
    ...SOURCE_OPTIONS,
    customButtons: [
      {
        id: "plan",
        label: "Plan",
        target: { type: "modal", component: disposedMatrix },
      },
    ],
  });
}

const BlockOptions = z.record(z.string(), z.unknown());

const Opening = z.object({
  target: z.object({ component: z.object({ options: BlockOptions }) }),
});

const ServedLayout = z.object({
  layout: z.object({
    options: z.object({ headerActions: z.array(Opening) }),
  }),
  components: z
    .record(z.string(), z.object({ options: z.unknown() }))
    .transform((components) => new Map(Object.entries(components))),
});

type Layout = z.infer<typeof ServedLayout>;
type Options = z.infer<typeof BlockOptions>;

const OpeningRowAction = z.object({
  rowActions: z.object({ custom: z.array(Opening) }),
});
const OpeningButton = z.object({ customButtons: z.array(Opening) });
const Adding = z.object({ rowActions: z.object({ add: z.unknown() }) });

function opened(openings: z.infer<typeof Opening>[]): Options {
  return defined(openings[0]).target.component.options;
}

function component<Schema extends z.ZodType>(
  layout: Layout,
  key: string,
  schema: Schema,
): z.infer<Schema> {
  const served = defined(layout.components.get(key));
  return schema.parse(served.options);
}

const saves = (options: Options) => options.saveUrl !== undefined;
const adds = (options: Options) =>
  Adding.parse(options).rowActions.add === true;

interface EmbeddedCase {
  name: string;
  /** The position of the block hosting the action that opens it. */
  host: string;
  /** The opened block's action, which takes the host's position. */
  action: Action;
  label: string;
  /** The opened block's options, as the layout serves them. */
  served: (layout: Layout) => Options;
  /** Whether those options offer what the action grants. */
  offers: (options: Options) => boolean;
}

const CASES: EmbeddedCase[] = [
  {
    name: "a TableView a source table's custom button opens",
    host: `${PAGE_PERMISSION}.buildings`,
    action: defined(buttonRooms.getAction("add")),
    label: "$dms.table.action_add",
    served: (layout) =>
      opened(component(layout, "buildings", OpeningButton).customButtons),
    offers: adds,
  },
  {
    name: "a TableView a source table's row action opens",
    host: `${PAGE_PERMISSION}.floors`,
    action: defined(rowRooms.getAction("add")),
    label: "$dms.table.action_add",
    served: (layout) =>
      opened(component(layout, "floors", OpeningRowAction).rowActions.custom),
    offers: adds,
  },
  {
    name: "a Matrix a source table's row action opens",
    host: `${PAGE_PERMISSION}.table`,
    action: tableMatrix.editAction,
    label: "$dms.matrix.action_edit",
    served: (layout) =>
      opened(component(layout, "table", OpeningRowAction).rowActions.custom),
    offers: saves,
  },
  {
    name: "a Matrix a source table's custom button opens",
    host: `${PAGE_PERMISSION}.sheet`,
    action: sheetMatrix.editAction,
    label: "$dms.matrix.action_edit",
    served: (layout) =>
      opened(component(layout, "sheet", OpeningButton).customButtons),
    offers: saves,
  },
  {
    name: "a Matrix a controller table's row action opens",
    host: `${PAGE_PERMISSION}.rows`,
    action: rowsMatrix.editAction,
    label: "$dms.matrix.action_edit",
    served: (layout) =>
      opened(component(layout, "rows", OpeningRowAction).rowActions.custom),
    offers: saves,
  },
  {
    name: "a Matrix a row action opens, of the TableView a header drawer opens",
    host: PAGE_PERMISSION,
    action: headerMatrix.editAction,
    label: "$dms.matrix.action_edit",
    served: (layout) =>
      opened(
        OpeningRowAction.parse(opened(layout.layout.options.headerActions))
          .rowActions.custom,
      ),
    offers: saves,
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

async function servedLayout(userId: string): Promise<Layout> {
  const slug = GetMetadata(HostsPage, PageMetadata).pageInfo?.fullSlug ?? "";
  const handler = defined(GetPageLayoutBySlug(slug));
  return ServedLayout.parse(
    await handler({
      user: userFixture({ _id: userId }),
      memberModel: GetModel(TenantMemberModel, TENANT),
      roleModel: GetModel(RoleModel, TENANT),
      tenantId: TENANT,
    }),
  );
}

async function guarded(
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

describe("[unit] interfaces/dms-base — embedded block grant", () => {
  const pages = [HostsPage, DisposedPage];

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
    const permission = `${testCase.host}.${testCase.action.id}`;

    it(`lists the ${testCase.action.id} action of ${testCase.name} under its host in the roles editor (fails when a block an action opens registers no permission)`, async () => {
      const host = findNode(await loadRoleEditorTree(), testCase.host);

      assert.isDefined(host, "the roles editor does not list the host");
      const listed = host.children?.find((node) => node.id === permission);
      expect(listed?.label).to.equal(testCase.label);
    });

    it(`serves ${testCase.name} its ${testCase.action.id} to a role given it in the roles editor, and the action's guard admits it (fails when the action resolves to no permission, or to another than the editor lists)`, async () => {
      const userId = `${permission}-granted`;
      await memberWithRole(userId, [permission]);

      expect(
        testCase.offers(testCase.served(await servedLayout(userId))),
      ).to.equal(true);
      expect(await guarded(testCase.action, userId)).to.deep.equal({
        _id: userId,
      });
    });

    it(`serves ${testCase.name} no ${testCase.action.id} to a role given only its host, and the action's guard refuses it naming that permission (fails when the guard resolves to no permission or to another)`, async () => {
      const userId = `${permission}-host`;
      await memberWithRole(userId, [testCase.host]);

      expect(
        testCase.offers(testCase.served(await servedLayout(userId))),
      ).to.equal(false);
      const error = await httpRejectionOf(guarded(testCase.action, userId));
      expect(error.getStatus()).to.equal(HTTP_FORBIDDEN);
      expect(error.getBody()).to.equal(
        JSON.stringify({
          message: "$dms.refusals.permissions.missing_permission",
          params: { permissionId: permission },
        }),
      );
    });
  }

  it("keeps the label of a table's edit that the block its custom button opens shares, with that block's dependencies (fails when the opened block's registration overwrites the host's action, or drops what it needs)", async () => {
    const tree = await loadRoleEditorTree();
    const edit = findNode(tree, `${PAGE_PERMISSION}.desk.edit`);

    expect(edit?.label).to.equal("$dms.table.action_edit");
    expect(edit?.dependencies).to.include.members([
      `${PAGE_PERMISSION}.desk.review`,
    ]);
  });

  it("releases the position and the grants of a block a component's action opens when its page goes away (fails when the page's teardown leaves either behind)", async () => {
    const permission = "pages.embedded-block-disposed.table.edit";
    expect(disposedMatrix.editAction.permissionId).to.equal(permission);

    GetMetadata(DisposedPage, PageMetadata).Dispose();

    expect(disposedMatrix.editAction.permissionId).to.equal(undefined);
    expect(await permissionsInterface.GetPermission(permission)).to.equal(
      undefined,
    );
  });
});
