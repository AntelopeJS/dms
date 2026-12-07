import { GetMetadata, ImplementInterface } from "@antelopejs/interface-core";
import { assert, expect } from "chai";
import { z } from "zod";
import * as guardsImpl from "../../../../implementations/dms/guards";
import * as pageImpl from "../../../../implementations/dms/page";
import * as permissionsImpl from "../../../../implementations/dms/permissions";
import * as permissionsResolverImpl from "../../../../implementations/dms/permissions-resolver";
import * as dmsAuthImpl from "../../../../implementations/dms-auth";
import type { TenantTokenInput } from "@antelopejs/interface-dms/auth";
import { DefaultDataTypes } from "@antelopejs/interface-dms/base/data-types/default-types";
import { GetBlockType } from "@antelopejs/interface-dms/base/block-types";
import { ValidateBlockOptions } from "@antelopejs/interface-dms/base/block-registry";
import {
  Matrix,
  MatrixBuilder,
  MatrixSaveRequestSchema,
} from "@antelopejs/interface-dms/base/matrix";
import { TableView } from "@antelopejs/interface-dms/base/table-view";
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
import { stubPageAccessModels } from "../../../helpers/page-access";
import { userFixture } from "../../../helpers/user-fixture";

const TENANT = "matrix-tenant";
const PAGE_ID = "matrix-grid";
const PAGE_PERMISSION = `pages.${PAGE_ID}`;
const GRID_PERMISSION = `${PAGE_PERMISSION}.grid`;
const LIST_PERMISSION = `${GRID_PERMISSION}.list`;
const EDIT_PERMISSION = `${GRID_PERMISSION}.edit`;
const HTTP_FORBIDDEN = 403;

const { StringType, NumberType, SelectType } = DefaultDataTypes;

const GRID_OPTIONS = {
  fetchUrl: "/api/matrix-grid",
  saveUrl: "/api/matrix-grid/save",
  rowIdKey: "id",
  labelKey: "store",
  saveMode: "staged",
  review: true,
  undoSeconds: 10,
  conflicts: "detect",
  capabilities: { search: true, sort: true, paginate: true, filter: true },
  columns: {
    store: { name: "Store", type: new StringType(), editable: false },
    size40: { name: "40", type: new NumberType(), sortable: true },
    shift: {
      name: "Shift",
      type: new SelectType({ items: [{ label: "Morning", value: "morning" }] }),
      filterable: true,
    },
  },
} satisfies Parameters<typeof Matrix>[0];

class GridPage extends PageController(PAGE_ID, {
  displayName: "Matrix grid",
  category: pagesCategory,
}) {
  static grid = Matrix(GRID_OPTIONS);
}

const ServedGrid = z.object({
  saveUrl: z.string().optional(),
  saveMode: z.string().optional(),
  review: z.boolean().optional(),
  undoSeconds: z.number().optional(),
  conflicts: z.string().optional(),
  source: z.object({ fetchUrl: z.string() }),
  columns: z.array(
    z.object({
      id: z.string(),
      editable: z.boolean(),
      type: z.object({ id: z.string() }),
    }),
  ),
});

/** What a role holding `permissions` is served for the grid of `GridPage`. */
async function servedGrid(permissions: string[]) {
  const slug = GetMetadata(GridPage, PageMetadata).pageInfo?.fullSlug ?? "";
  const handler = GetPageLayoutBySlug(slug);
  assert.isDefined(handler, `no layout handler registered for ${slug}`);
  const { memberModel, roleModel } = stubPageAccessModels(permissions);
  const layout = await handler({
    user: userFixture({ _id: "matrix-user" }),
    memberModel,
    roleModel,
    tenantId: TENANT,
  });
  return ServedGrid.parse(layout.components.grid?.options);
}

function serializedOptions(
  builder: MatrixBuilder | ReturnType<typeof TableView.fromSource>,
) {
  return z
    .record(z.string(), z.unknown())
    .parse(builder.serializeSync().options);
}

function registerGrantCases(): void {
  it("serves the save route to a role holding the edit action (fails when the filter always withholds it)", async () => {
    const served = await servedGrid([
      PAGE_PERMISSION,
      GRID_PERMISSION,
      LIST_PERMISSION,
      EDIT_PERMISSION,
    ]);

    expect(served.saveUrl).to.equal(GRID_OPTIONS.saveUrl);
  });

  it("serves a role that holds the page and its list but not the edit action a read-only grid (fails when saveUrl is served without checking the grant)", async () => {
    const served = await servedGrid([
      PAGE_PERMISSION,
      GRID_PERMISSION,
      LIST_PERMISSION,
    ]);

    expect(served).to.not.have.property("saveUrl");
    expect(served.source.fetchUrl).to.equal(GRID_OPTIONS.fetchUrl);
    expect(served.columns.map((column) => column.id)).to.deep.equal([
      "store",
      "size40",
      "shift",
    ]);
  });

  it("registers the edit action under the block's permission, behind its list (fails when the action sits elsewhere or needs nothing)", async () => {
    expect(GridPage.grid.editAction.permissionId).to.equal(EDIT_PERMISSION);
    expect(
      (await permissionsInterface.GetPermission(EDIT_PERMISSION))?.dependencies,
    ).to.deep.equal([LIST_PERMISSION]);
  });

  it("guards a route with editAction: a user without the edit permission is refused naming it (fails when the guard targets another permission)", async () => {
    const previousValidator = dmsAuthImpl.internal.AuthUserValidator;
    Object.defineProperty(dmsAuthImpl.internal, "AuthUserValidator", {
      configurable: true,
      value: async () => ({ _id: "matrix-user" }),
    });
    try {
      const token: TenantTokenInput = {
        id: "matrix-user",
        rawToken: "matrix-token",
        tenantId: "",
      };
      const error = await httpRejectionOf(
        guardsImpl.internal.AuthUserWithPermissionValidator(
          GridPage.grid.editAction,
          token,
        ),
      );

      expect(error.getStatus()).to.equal(HTTP_FORBIDDEN);
      expect(JSON.parse(String(error.getBody()))).to.deep.equal({
        message: "$dms.refusals.permissions.missing_permission",
        params: { permissionId: EDIT_PERMISSION },
      });
    } finally {
      Object.defineProperty(dmsAuthImpl.internal, "AuthUserValidator", {
        configurable: true,
        value: previousValidator,
      });
    }
  });
}

function registerServedCases(): void {
  it("serves the columns with their data type and whether the user can edit them (fails when editable is dropped or a column loses its type)", async () => {
    const served = await servedGrid([
      PAGE_PERMISSION,
      GRID_PERMISSION,
      LIST_PERMISSION,
      EDIT_PERMISSION,
    ]);

    expect(
      served.columns.map(({ id, editable, type }) => [id, editable, type.id]),
    ).to.deep.equal([
      ["store", false, "string"],
      ["size40", true, "number"],
      ["shift", true, "select"],
    ]);
  });

  it("serves the save options as written, and none that were not set (fails when a default is served in place of an absent option)", async () => {
    const written = serializedOptions(Matrix(GRID_OPTIONS));
    expect(written).to.include({
      saveUrl: "/api/matrix-grid/save",
      saveMode: "staged",
      review: true,
      undoSeconds: 10,
      conflicts: "detect",
    });

    const bare = serializedOptions(
      Matrix({ fetchUrl: "/api/bare", columns: {} }),
    );
    for (const key of [
      "saveUrl",
      "saveMode",
      "review",
      "undoSeconds",
      "conflicts",
    ]) {
      expect(bare, key).to.not.have.property(key);
    }
  });

  it("serves what TableView.fromSource serves for the same list options, besides its save options and the editable flag (fails when the grid builds its own table)", () => {
    const listOptions = {
      fetchUrl: "/api/orders",
      rowIdKey: "id",
      labelKey: "reference",
      pageSize: 20,
      defaultSort: { field: "reference" },
      realtimeTopic: "orders-changed",
      capabilities: { search: true, sort: true, paginate: true, filter: true },
      tabs: [
        { id: "all", label: "All" },
        {
          id: "paid",
          label: "Paid",
          filter: { accessorKey: "status", value: "paid", mode: "is" },
        },
      ],
    };
    const columns = {
      reference: { name: "Reference", type: new StringType() },
      status: {
        name: "Status",
        type: new SelectType({ items: [{ label: "Paid", value: "paid" }] }),
        filterable: true,
      },
    };
    const grid = serializedOptions(
      Matrix({ ...listOptions, columns, saveUrl: "/api/orders/save" }),
    );
    const table = serializedOptions(
      TableView.fromSource({ ...listOptions, columns }),
    );

    const { saveUrl, columns: gridColumns, ...gridRest } = grid;
    const { columns: tableColumns, ...tableRest } = table;
    expect(saveUrl).to.equal("/api/orders/save");
    expect(gridRest).to.deep.equal(tableRest);
    expect(
      z.array(z.object({ id: z.string() })).parse(gridColumns),
    ).to.have.length(z.array(z.unknown()).parse(tableColumns).length);
  });

  it("names its component dms-matrix-block", () => {
    expect(Matrix(GRID_OPTIONS).serializeSync().componentName).to.equal(
      "dms-matrix-block",
    );
  });
}

function registerRefusalCases(): void {
  it("refuses a label key that names no column", () => {
    expect(() => Matrix({ ...GRID_OPTIONS, labelKey: "nowhere" })).to.throw(
      'references unknown column "nowhere"',
    );
  });

  it("refuses a tab filtering on a column that does not exist", () => {
    expect(() =>
      Matrix({
        ...GRID_OPTIONS,
        tabs: [
          {
            id: "gone",
            label: "Gone",
            filter: { accessorKey: "nowhere", value: "x", mode: "is" },
          },
        ],
      }),
    ).to.throw('references unknown column "nowhere"');
  });

  it("refuses tabs that filter when the route does not read filters", () => {
    expect(() =>
      Matrix({
        fetchUrl: "/api/matrix-grid",
        columns: GRID_OPTIONS.columns,
        tabs: [
          {
            id: "morning",
            label: "Morning",
            filter: { accessorKey: "shift", value: "morning", mode: "is" },
          },
        ],
      }),
    ).to.throw("needs capabilities.filter");
  });
}

function registerBlockTypeCases(): void {
  it("is declared in the data group, and refuses a save mode it does not offer", () => {
    expect(GetBlockType("Matrix")?.meta.group).to.equal("data");
    const options = { fetchUrl: "/api/matrix-grid", columns: {} };

    expect(
      ValidateBlockOptions("Matrix", { ...options, saveMode: "staged" }).valid,
    ).to.equal(true);
    expect(
      ValidateBlockOptions("Matrix", { ...options, saveMode: "weekly" }).valid,
    ).to.equal(false);
  });
}

function registerSaveRequestCases(): void {
  it("parses a save request and refuses a body that is none (fails when a change without its cell or with a value JSON cannot carry passes)", () => {
    const change = { rowId: "r1", columnId: "qty", value: 3, previous: null };
    const request = { changes: [change], overwrite: true, conflicts: "detect" };

    expect(MatrixSaveRequestSchema.parse(request)).to.deep.equal(request);
    for (const body of [
      {},
      { changes: [{ rowId: "r1", value: 3, previous: 2 }] },
      { changes: [{ ...change, value: () => 3 }] },
      { changes: [change], conflicts: "merge" },
    ])
      expect(MatrixSaveRequestSchema.safeParse(body).success).to.equal(false);
  });
}

describe("[unit] interfaces/dms-base — Matrix", () => {
  before(async () => {
    ImplementInterface(permissionsInterface, permissionsImpl);
    ImplementInterface(permissionsResolverInterface, permissionsResolverImpl);
    ImplementInterface(pageInterface, pageImpl);
    RegisterPage()(GridPage);
    await new Promise((resolve) => setImmediate(resolve));
  });

  after(() => {
    const { pageInfo } = GetMetadata(GridPage, PageMetadata);
    if (pageInfo) pageInterface.internal.RegisterPage.unregister(pageInfo);
  });

  registerGrantCases();
  registerServedCases();
  registerRefusalCases();
  registerBlockTypeCases();
  registerSaveRequestCases();
});
