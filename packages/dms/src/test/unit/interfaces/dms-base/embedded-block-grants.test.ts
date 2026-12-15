import { Controller } from "@antelopejs/interface-api";
import { GetMetadata, ImplementInterface } from "@antelopejs/interface-core";
import {
  DataController,
  RegisterDataController,
} from "@antelopejs/interface-data-api";
import {
  RegisterTable,
  Table,
} from "@antelopejs/interface-database-decorators";
import { assert, expect } from "chai";
import { z } from "zod";
import * as pageImpl from "../../../../implementations/dms/page";
import * as permissionsImpl from "../../../../implementations/dms/permissions";
import * as permissionsResolverImpl from "../../../../implementations/dms/permissions-resolver";
import { DefaultDataTypes } from "@antelopejs/interface-dms/base/data-types/default-types";
import { DefaultLayout } from "@antelopejs/interface-dms/base/layouts";
import { Matrix } from "@antelopejs/interface-dms/base/matrix";
import {
  TableView,
  TableViewRoutes,
} from "@antelopejs/interface-dms/base/table-view";
import { CORE_SCHEMA_NAME } from "@antelopejs/interface-dms/constants";
import { withPermissionAncestors } from "@antelopejs/interface-dms/internal/permission-ids";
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
import { stubPageAccessModels } from "../../../helpers/page-access";
import { userFixture } from "../../../helpers/user-fixture";

const TENANT = "embedded-block-grants-tenant";
const PAGE_ID = "embedded-block-grants";
const PAGE_PERMISSION = `pages.${PAGE_ID}`;
const PAGE_EDIT_PERMISSION = `${PAGE_PERMISSION}.edit`;
const TABLE_PERMISSION = `${PAGE_PERMISSION}.table`;
const GRID_PERMISSION = `${PAGE_PERMISSION}.grid`;
const EDIT = "edit";
const LIST = "list";
const DELETE = "delete";
const MODULE_DISPLAY = "acme:stock";

const MATRIX_OPTIONS = {
  fetchUrl: "/api/embedded-block-grants/stock",
  saveUrl: "/api/embedded-block-grants/stock/save",
  rowIdKey: "id",
  columns: {
    store: {
      name: "Store",
      type: new DefaultDataTypes.StringType(),
      editable: false,
    },
  },
} satisfies Parameters<typeof Matrix>[0];

const RESTOCK = {
  type: "api",
  url: "/api/embedded-block-grants/restock",
  method: "POST",
  successMessage: "Restocked",
} as const;

function confirmingMatrix() {
  return { title: "Restock?", component: Matrix(MATRIX_OPTIONS) };
}

const headerConfirmation = confirmingMatrix();

class EmbedsPage extends PageController(
  PAGE_ID,
  { displayName: "Embedded block grants", category: pagesCategory },
  DefaultLayout({
    headerActions: [
      {
        id: "restock",
        label: "Restock",
        target: RESTOCK,
        confirm: headerConfirmation,
      },
    ],
  }),
) {
  static table = TableView.fromSource({
    fetchUrl: MATRIX_OPTIONS.fetchUrl,
    columns: MATRIX_OPTIONS.columns,
    customButtons: [
      {
        id: "restock",
        label: "Restock",
        target: RESTOCK,
        confirm: confirmingMatrix(),
      },
    ],
    rowActions: {
      custom: [
        {
          id: "restock",
          label: "Restock",
          target: RESTOCK,
          confirm: confirmingMatrix(),
        },
      ],
    },
    displays: [
      { id: "table" },
      { id: "cards" },
      { id: MODULE_DISPLAY, component: Matrix(MATRIX_OPTIONS) },
    ],
    card: { component: Matrix(MATRIX_OPTIONS) },
    expandable: { component: Matrix(MATRIX_OPTIONS) },
    emptyStates: {
      firstRun: { title: "No stock", component: Matrix(MATRIX_OPTIONS) },
    },
  });

  static grid = Matrix({
    ...MATRIX_OPTIONS,
    rowActions: {
      custom: [
        {
          id: "restock",
          label: "Restock",
          target: RESTOCK,
          confirm: confirmingMatrix(),
        },
      ],
    },
  });
}

const Saving = z.object({ saveUrl: z.string().optional() });

const Drawn = z.object({ options: Saving });

const Confirming = z.object({ confirm: z.object({ component: Drawn }) });

const ServedLayout = z.object({
  layout: z.object({
    options: z.object({
      headerActions: z.array(Confirming.extend({ id: z.string() })),
    }),
  }),
  components: z
    .record(z.string(), z.object({ options: z.unknown() }))
    .transform((components) => new Map(Object.entries(components))),
});

const EmbeddingTable = z.object({
  customButtons: z.array(Confirming),
  rowActions: z.object({ custom: z.array(Confirming) }),
  displays: z.array(
    z.object({
      id: z.string(),
      component: Drawn.optional(),
      options: z.object({ card: z.object({ component: Drawn }) }).optional(),
    }),
  ),
  expandable: z.object({ component: Drawn }),
  emptyStates: z.object({ firstRun: z.object({ component: Drawn }) }),
});

const ConfirmingGrid = z.object({
  rowActions: z.object({ custom: z.array(Confirming) }),
});

async function servedLayout(permissions: string[]) {
  const slug = GetMetadata(EmbedsPage, PageMetadata).pageInfo?.fullSlug ?? "";
  const handler = GetPageLayoutBySlug(slug);
  assert.isDefined(handler, `no layout handler registered for ${slug}`);
  const { memberModel, roleModel } = stubPageAccessModels(permissions);
  return ServedLayout.parse(
    await handler({
      user: userFixture({ _id: "embedded-block-grants-user" }),
      memberModel,
      roleModel,
      tenantId: TENANT,
    }),
  );
}

function headerConfirm(
  layout: z.infer<typeof ServedLayout>,
  id: string,
): z.infer<typeof Saving> {
  const button = layout.layout.options.headerActions.find(
    (action) => action.id === id,
  );
  assert.isDefined(button, `no header button "${id}" served`);
  return button.confirm.component.options;
}

function componentOptions<Schema extends z.ZodType>(
  layout: z.infer<typeof ServedLayout>,
  key: string,
  schema: Schema,
): z.infer<Schema> {
  const component = layout.components.get(key);
  assert.isDefined(component, `no component "${key}" served`);
  return schema.parse(component.options);
}

async function readOnlyTable() {
  return componentOptions(
    await servedLayout([TABLE_PERMISSION, `${TABLE_PERMISSION}.${LIST}`]),
    "table",
    EmbeddingTable,
  );
}

function servedDisplay(
  table: z.infer<typeof EmbeddingTable>,
  id: string,
): z.infer<typeof EmbeddingTable>["displays"][number] {
  const display = table.displays.find((entry) => entry.id === id);
  assert.isDefined(display, `no display "${id}" served`);
  return display;
}

const ROWS_TABLE = "embedded-block-grants-rows";

@RegisterTable(ROWS_TABLE, CORE_SCHEMA_NAME)
class Row extends Table {}

@RegisterDataController()
class RowsAPI extends DataController(
  Row,
  { list: TableViewRoutes.List, delete: TableViewRoutes.Delete },
  Controller("/api/embedded-block-grants/rows"),
) {}

const ConfirmingDelete = z.object({
  rowActions: z.object({ delete: Confirming }),
});

async function servedDelete(permissions: string[]) {
  const builder = TableView(RowsAPI, {
    realtime: false,
    rowActions: { delete: { confirm: confirmingMatrix() } },
  });
  const { options } = builder.serializeSync();
  const filter = builder.onFilterCallback;
  if (!filter || !options) throw new Error("table view without a filter");
  const served = ConfirmingDelete.parse(
    await filter(
      new Set(withPermissionAncestors(permissions)),
      options,
      TABLE_PERMISSION,
      { tenantId: TENANT, user: undefined },
    ),
  );
  return served.rowActions.delete.confirm.component.options;
}

describe("[unit] interfaces/dms-base — embedded block grants", () => {
  before(async () => {
    ImplementInterface(permissionsInterface, permissionsImpl);
    ImplementInterface(permissionsResolverInterface, permissionsResolverImpl);
    ImplementInterface(pageInterface, pageImpl);
    RegisterPage()(EmbedsPage);
    await new Promise((resolve) => setImmediate(resolve));
  });

  after(() => {
    const { pageInfo } = GetMetadata(EmbedsPage, PageMetadata);
    if (pageInfo) pageInterface.internal.RegisterPage.unregister(pageInfo);
  });

  it("serves a role that holds only the page the Matrix of a header button's confirmation without saveUrl, and one holding the page's edit with it (fails when a header confirmation's block is served as declared)", async () => {
    const readOnly = await servedLayout([PAGE_PERMISSION]);
    const editor = await servedLayout([
      PAGE_PERMISSION,
      `${PAGE_PERMISSION}.${LIST}`,
      PAGE_EDIT_PERMISSION,
    ]);

    expect(headerConfirm(readOnly, "restock")).to.not.have.property("saveUrl");
    expect(headerConfirm(editor, "restock").saveUrl).to.equal(
      MATRIX_OPTIONS.saveUrl,
    );
  });

  it("registers the edit of the Matrix a header button's confirmation draws under the page (fails when the page does not claim the block its confirmation draws)", async () => {
    expect(headerConfirmation.component.editAction.permissionId).to.equal(
      PAGE_EDIT_PERMISSION,
    );
    expect(
      (await permissionsInterface.GetPermission(PAGE_EDIT_PERMISSION))?.title,
    ).to.equal("$dms.matrix.action_edit");
  });

  it("serves a role holding a source table but no edit the Matrix of a custom button's confirmation without saveUrl (fails when a custom button's confirmation is served as declared)", async () => {
    const table = await readOnlyTable();

    expect(
      table.customButtons[0]?.confirm.component.options,
    ).to.not.have.property("saveUrl");
  });

  it("serves a role holding a source table but no edit the Matrix of a custom row action's confirmation without saveUrl (fails when a custom row action's confirmation is served as declared)", async () => {
    const table = await readOnlyTable();

    expect(
      table.rowActions.custom[0]?.confirm.component.options,
    ).to.not.have.property("saveUrl");
  });

  it("serves a role without the Matrix's edit action the Matrix of its row action's confirmation without saveUrl, and one holding it with saveUrl (fails when the confirmation is granted anywhere but at the Matrix's position)", async () => {
    const readOnly = componentOptions(
      await servedLayout([GRID_PERMISSION, `${GRID_PERMISSION}.${LIST}`]),
      "grid",
      ConfirmingGrid,
    );
    const editor = componentOptions(
      await servedLayout([
        GRID_PERMISSION,
        `${GRID_PERMISSION}.${LIST}`,
        `${GRID_PERMISSION}.${EDIT}`,
      ]),
      "grid",
      ConfirmingGrid,
    );

    expect(
      readOnly.rowActions.custom[0]?.confirm.component.options,
    ).to.not.have.property("saveUrl");
    expect(
      editor.rowActions.custom[0]?.confirm.component.options.saveUrl,
    ).to.equal(MATRIX_OPTIONS.saveUrl);
  });

  it("serves a role holding a source table but no edit the Matrix drawing its cards without saveUrl (fails when the card's block is served as declared)", async () => {
    const cards = servedDisplay(await readOnlyTable(), "cards");

    assert.isDefined(cards.options, "the cards display lost its card");
    expect(cards.options.card.component.options).to.not.have.property(
      "saveUrl",
    );
  });

  it("serves a role holding a source table but no edit the Matrix of its expandable rows without saveUrl (fails when the expandable block is served as declared)", async () => {
    const table = await readOnlyTable();

    expect(table.expandable.component.options).to.not.have.property("saveUrl");
  });

  it("serves a role holding a source table but no edit the Matrix of a module's display without saveUrl (fails when a display's block is served as declared)", async () => {
    const display = servedDisplay(await readOnlyTable(), MODULE_DISPLAY);

    assert.isDefined(display.component, "the display lost its block");
    expect(display.component.options).to.not.have.property("saveUrl");
  });

  it("serves a role holding a source table but no edit the Matrix of its empty state without saveUrl (fails when an empty state's block is served as declared)", async () => {
    const table = await readOnlyTable();

    expect(table.emptyStates.firstRun.component.options).to.not.have.property(
      "saveUrl",
    );
  });

  it("serves a role holding a table view's delete but no edit the Matrix of its delete confirmation without saveUrl, and one holding its edit with it (fails when a built-in row action's confirmation is served as declared)", async () => {
    const deleter = await servedDelete([
      `${TABLE_PERMISSION}.${LIST}`,
      `${TABLE_PERMISSION}.${DELETE}`,
    ]);
    const editor = await servedDelete([
      `${TABLE_PERMISSION}.${LIST}`,
      `${TABLE_PERMISSION}.${DELETE}`,
      `${TABLE_PERMISSION}.${EDIT}`,
    ]);

    expect(deleter).to.not.have.property("saveUrl");
    expect(editor.saveUrl).to.equal(MATRIX_OPTIONS.saveUrl);
  });
});
