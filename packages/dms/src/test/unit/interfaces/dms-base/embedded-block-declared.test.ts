import { Controller } from "@antelopejs/interface-api";
import { GetMetadata, ImplementInterface } from "@antelopejs/interface-core";
import {
  DataController,
  RegisterDataController,
} from "@antelopejs/interface-data-api";
import {
  Access,
  AccessMode,
  Listable,
  ModelReference,
} from "@antelopejs/interface-data-api/metadata";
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
import { Calendar } from "@antelopejs/interface-dms/base/calendar";
import { Matrix } from "@antelopejs/interface-dms/base/matrix";
import {
  Column,
  TableView,
  type TableViewOptions,
  TableViewRoutes,
} from "@antelopejs/interface-dms/base/table-view";
import { ReadonlyBehaviorType } from "@antelopejs/interface-dms/base/types/readonly-behavior";
import type { Action, Component } from "@antelopejs/interface-dms/component";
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
import { derivedController } from "../../../helpers/derived-controller";

const PAGE_PERMISSION = "pages.embedded-block-declared";
const TABLE = "embedded-block-declared-rows";
const LOCATION = "/api/embedded-block-declared/rows";

const SOURCE_OPTIONS = {
  fetchUrl: LOCATION,
  columns: {
    name: { name: "Name", type: new DefaultDataTypes.StringType() },
    done: { name: "Done", type: new DefaultDataTypes.BooleanType() },
  },
};

const calendar = () =>
  Calendar({
    source: {
      fetchUrl: "/api/embedded-block-declared/events",
      saveUrl: "/api/embedded-block-declared/events/save",
    },
  });

@RegisterTable(TABLE, CORE_SCHEMA_NAME)
class Row extends Table {
  @Field("string") declare name: string;
  @Field("boolean") declare done: boolean;
}

class RowModel extends BasicDataModel(Row, TABLE) {}

@RegisterDataController()
class RowAPI extends DataController(
  Row,
  { list: TableViewRoutes.List, delete: TableViewRoutes.Delete },
  Controller(LOCATION),
) {
  @ModelReference()
  @Model(RowModel)
  declare model: RowModel;

  @Listable()
  @Column({
    name: "Done",
    type: new DefaultDataTypes.BooleanType(),
    filterable: true,
    readonlyBehavior: ReadonlyBehaviorType.hidden,
  })
  @Access(AccessMode.ReadOnly)
  declare done: boolean;
}

const undrawnCardCalendar = calendar();

class DeclaredPage extends PageController("embedded-block-declared", {
  displayName: "Embedded block declared",
  category: pagesCategory,
}) {
  static uncarded = TableView.fromSource({
    ...SOURCE_OPTIONS,
    card: { component: undrawnCardCalendar },
  });
}

/** A block whose save route guards itself with its `editAction`. */
interface EditableBlock {
  name: string;
  /** The label of its `edit`, which the roles editor lists. */
  label: string;
  build: () => Component & { readonly editAction: Action };
}

const BLOCKS: EditableBlock[] = [
  { name: "Calendar", label: "$dms.calendar.action_edit", build: calendar },
  {
    name: "Matrix",
    label: "$dms.matrix.action_edit",
    build: () =>
      Matrix({
        ...SOURCE_OPTIONS,
        saveUrl: `${LOCATION}/save`,
        rowIdKey: "id",
      }),
  },
];

type Drawn<T extends object> = Pick<
  TableViewOptions<T>,
  | "customButtons"
  | "rowActions"
  | "expandable"
  | "emptyStates"
  | "displays"
  | "kanban"
  | "card"
>;

/** Where a table draws a block outside an action's target. */
interface Draw {
  name: string;
  /** Only a controller's table has built-in row actions. */
  controllerOnly?: true;
  draw: <T extends object>(block: Component) => Drawn<T>;
}

const DRAWS: Draw[] = [
  {
    name: "expandable row",
    draw: (block) => ({ expandable: { component: block } }),
  },
  {
    name: "empty state",
    draw: (block) => ({
      emptyStates: { firstRun: { title: "Nothing planned", component: block } },
    }),
  },
  {
    name: "display",
    draw: (block) => ({ displays: [{ id: "test:block", component: block }] }),
  },
  {
    name: "cards display's card",
    draw: (block) => ({
      displays: [{ id: "cards" }],
      card: { component: block },
    }),
  },
  {
    name: "kanban option's card",
    draw: (block) => ({
      kanban: { groupByField: "done" },
      card: { component: block },
    }),
  },
  {
    name: "custom button's confirmation",
    draw: (block) => ({
      customButtons: [
        {
          label: "Run",
          target: {
            type: "api",
            url: `${LOCATION}/run`,
            successMessage: "Done",
          },
          confirm: { title: "Run it?", component: block },
        },
      ],
    }),
  },
  {
    name: "built-in delete's confirmation",
    controllerOnly: true,
    draw: (block) => ({
      rowActions: {
        delete: { confirm: { title: "Delete it?", component: block } },
      },
    }),
  },
];

/** A table that can draw a block: over a module's route, or a controller. */
interface TableKind {
  name: string;
  controller: boolean;
  table: (key: string, draw: Draw["draw"], block: Component) => Component;
}

const TABLES: TableKind[] = [
  {
    name: "source table",
    controller: false,
    table: (_key, draw, block) =>
      TableView.fromSource({ ...SOURCE_OPTIONS, ...draw(block) }),
  },
  {
    name: "controller table",
    controller: true,
    table: (key, draw, block) => {
      const controller = derivedController(Row, RowAPI, `${LOCATION}-${key}`);
      return TableView(controller, {
        realtime: false,
        ...draw<InstanceType<typeof controller>>(block),
      });
    },
  },
];

interface DrawnCase {
  name: string;
  /** The table's key on the page. */
  host: string;
  block: ReturnType<EditableBlock["build"]>;
  label: string;
}

/** Each block in each place each table draws it, mounted on the page. */
const DRAWN: DrawnCase[] = [];
for (const editable of BLOCKS) {
  for (const table of TABLES) {
    for (const draw of DRAWS) {
      if (draw.controllerOnly && !table.controller) continue;
      const host = `drawn${DRAWN.length}`;
      const block = editable.build();
      Object.defineProperty(DeclaredPage, host, {
        value: table.table(host, draw.draw, block),
      });
      DRAWN.push({
        name: `a ${editable.name} a ${table.name}'s ${draw.name}`,
        host,
        block,
        label: editable.label,
      });
    }
  }
}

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
    it(`lists the edit of ${drawn.name} draws under the table, where its editAction resolves (fails when the table view does not declare that block)`, async () => {
      const permission = `${PAGE_PERMISSION}.${drawn.host}.edit`;

      expect(findNode(await loadRoleEditorTree(), permission)?.label).to.equal(
        drawn.label,
      );
      expect(drawn.block.editAction.permissionId).to.equal(permission);
    });
  }

  it("gives no position to the card of a table without a cards or kanban display, which nothing draws (fails when the card is claimed whatever the displays)", async () => {
    expect(
      findNode(await loadRoleEditorTree(), `${PAGE_PERMISSION}.uncarded.edit`),
    ).to.equal(undefined);
    expect(undrawnCardCalendar.editAction.permissionId).to.equal(undefined);
  });
});
