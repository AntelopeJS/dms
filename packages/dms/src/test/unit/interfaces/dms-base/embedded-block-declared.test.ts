import { Controller } from "@antelopejs/interface-api";
import { GetMetadata, ImplementInterface } from "@antelopejs/interface-core";
import {
  DataController,
  RegisterDataController,
} from "@antelopejs/interface-data-api";
import { ModelReference } from "@antelopejs/interface-data-api/metadata";
import {
  BasicDataModel,
  Field,
  Model,
  RegisterTable,
  Table,
} from "@antelopejs/interface-database-decorators";
import { expect } from "chai";
import * as pageImpl from "../../../../implementations/dms/page";
import * as permissionsImpl from "../../../../implementations/dms/permissions";
import * as permissionsResolverImpl from "../../../../implementations/dms/permissions-resolver";
import {
  loadRoleEditorTree,
  type RoleEditorPermissionNode,
} from "../../../../pages/permissions";
import { DefaultDataTypes } from "@antelopejs/interface-dms/base/data-types/default-types";
import { FullAgenda } from "@antelopejs/interface-dms/base/full-agenda";
import {
  TableView,
  TableViewRoutes,
} from "@antelopejs/interface-dms/base/table-view";
import { CORE_SCHEMA_NAME } from "@antelopejs/interface-dms/constants";
import * as pageInterface from "@antelopejs/interface-dms/page";
import {
  PageController,
  PageMetadata,
  pagesCategory,
  RegisterPage,
} from "@antelopejs/interface-dms/page";
import * as permissionsInterface from "@antelopejs/interface-dms/permissions";
import * as permissionsResolverInterface from "@antelopejs/interface-dms/permissions-resolver";

const PAGE_PERMISSION = "pages.embedded-block-declared";
const TABLE = "embedded-block-declared-rows";
const AGENDA_EDIT_LABEL = "$dms.agenda.action_edit";

const SOURCE_OPTIONS = {
  fetchUrl: "/api/embedded-block-declared/rows",
  columns: {
    name: { name: "Name", type: new DefaultDataTypes.StringType() },
  },
};

const agenda = () =>
  FullAgenda({
    fetchUrl: "/api/embedded-block-declared/events",
    saveUrl: "/api/embedded-block-declared/events/save",
  });

@RegisterTable(TABLE, CORE_SCHEMA_NAME)
class Row extends Table {
  @Field("string") declare name: string;
}

class RowModel extends BasicDataModel(Row, TABLE) {}

@RegisterDataController()
class RowAPI extends DataController(
  Row,
  { list: TableViewRoutes.List, delete: TableViewRoutes.Delete },
  Controller("/api/embedded-block-declared/rows"),
) {
  @ModelReference()
  @Model(RowModel)
  declare model: RowModel;
}

const expandedAgenda = agenda();
const emptyStateAgenda = agenda();
const displayAgenda = agenda();
const cardAgenda = agenda();
const confirmAgenda = agenda();
const deleteConfirmAgenda = agenda();
const undrawnCardAgenda = agenda();

class DeclaredPage extends PageController("embedded-block-declared", {
  displayName: "Embedded block declared",
  category: pagesCategory,
}) {
  static expanding = TableView.fromSource({
    ...SOURCE_OPTIONS,
    expandable: { component: expandedAgenda },
  });

  static emptying = TableView.fromSource({
    ...SOURCE_OPTIONS,
    emptyStates: {
      firstRun: { title: "Nothing planned", component: emptyStateAgenda },
    },
  });

  static displaying = TableView.fromSource({
    ...SOURCE_OPTIONS,
    displays: [{ id: "test:agenda", component: displayAgenda }],
  });

  static carding = TableView.fromSource({
    ...SOURCE_OPTIONS,
    displays: [{ id: "cards" }],
    card: { component: cardAgenda },
  });

  static confirming = TableView.fromSource({
    ...SOURCE_OPTIONS,
    customButtons: [
      {
        label: "Run",
        target: {
          type: "api",
          url: "/api/embedded-block-declared/run",
          successMessage: "Done",
        },
        confirm: { title: "Run it?", component: confirmAgenda },
      },
    ],
  });

  static deleting = TableView(RowAPI, {
    realtime: false,
    rowActions: {
      delete: {
        confirm: { title: "Delete it?", component: deleteConfirmAgenda },
      },
    },
  });

  static uncarded = TableView.fromSource({
    ...SOURCE_OPTIONS,
    card: { component: undrawnCardAgenda },
  });
}

/** An agenda a table view draws outside an action's target, and that table. */
const DRAWN = [
  { name: "expandable row", host: "expanding", agenda: expandedAgenda },
  { name: "empty state", host: "emptying", agenda: emptyStateAgenda },
  { name: "display", host: "displaying", agenda: displayAgenda },
  { name: "cards display's card", host: "carding", agenda: cardAgenda },
  {
    name: "custom button's confirmation",
    host: "confirming",
    agenda: confirmAgenda,
  },
  {
    name: "built-in delete's confirmation",
    host: "deleting",
    agenda: deleteConfirmAgenda,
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

describe("[unit] interfaces/dms-base — blocks a table view declares", () => {
  before(async () => {
    ImplementInterface(permissionsInterface, permissionsImpl);
    ImplementInterface(permissionsResolverInterface, permissionsResolverImpl);
    ImplementInterface(pageInterface, pageImpl);
    RegisterPage()(DeclaredPage);
    await new Promise((resolve) => setImmediate(resolve));
  });

  after(() => {
    const { pageInfo } = GetMetadata(DeclaredPage, PageMetadata);
    if (pageInfo) pageInterface.internal.RegisterPage.unregister(pageInfo);
  });

  for (const drawn of DRAWN) {
    it(`lists the edit of a FullAgenda a table's ${drawn.name} draws under the table, where its editAction resolves (fails when the table view does not declare that block)`, async () => {
      const permission = `${PAGE_PERMISSION}.${drawn.host}.edit`;

      expect(findNode(await loadRoleEditorTree(), permission)?.label).to.equal(
        AGENDA_EDIT_LABEL,
      );
      expect(drawn.agenda.editAction.permissionId).to.equal(permission);
    });
  }

  it("gives no position to the card of a table without a cards or kanban display, which nothing draws (fails when the card is claimed whatever the displays)", async () => {
    expect(
      findNode(await loadRoleEditorTree(), `${PAGE_PERMISSION}.uncarded.edit`),
    ).to.equal(undefined);
    expect(undrawnCardAgenda.editAction.permissionId).to.equal(undefined);
  });
});
