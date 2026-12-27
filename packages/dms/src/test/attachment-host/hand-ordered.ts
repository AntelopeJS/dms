import { Controller } from "@antelopejs/interface-api";
import {
  DataController,
  DefaultRoutes,
  RegisterDataController,
} from "@antelopejs/interface-data-api";
import {
  Access,
  AccessMode,
  Listable,
  ModelReference,
  Optional,
  Sortable,
} from "@antelopejs/interface-data-api/metadata";
import {
  BasicDataModel,
  Field,
  Model,
  RegisterTable,
  Table,
} from "@antelopejs/interface-database-decorators";
import { DefaultDataTypes } from "@antelopejs/interface-dms/base/data-types/default-types";
import {
  Column,
  TableView,
  TableViewRoutes,
} from "@antelopejs/interface-dms/base/table-view";
import { CORE_SCHEMA_NAME } from "@antelopejs/interface-dms/constants";
import {
  RegisterPage,
  RootPageController,
} from "@antelopejs/interface-dms/page";

export const HAND_ORDERED_TABLE = "hand-ordered-tasks";
/** The table view of the tasks ordered by hand, whose list route leaves the hidden ones out. */
export const HAND_ORDERED_LOCATION = "/api/hand-ordered/tasks";
/** The status of a task the row rules refuse to edit. */
export const FROZEN_STATUS = "frozen";
/** The status of a task the list route leaves out. */
export const HIDDEN_STATUS = "hidden";

@RegisterTable(HAND_ORDERED_TABLE, CORE_SCHEMA_NAME)
export class HandOrderedTask extends Table {
  @Field("string") declare project: string;
  @Field("string") declare status: string;
  @Field("number") declare position?: number;
}

export class HandOrderedTaskModel extends BasicDataModel(
  HandOrderedTask,
  HAND_ORDERED_TABLE,
) {}

@RegisterDataController()
export class HandOrderedTaskController extends DataController(
  HandOrderedTask,
  {
    ...TableViewRoutes.All,
    list: DefaultRoutes.WithOptions(TableViewRoutes.List, {
      filters: { status: [HIDDEN_STATUS, "is_not"] },
    }),
  },
  Controller(HAND_ORDERED_LOCATION),
) {
  @ModelReference()
  @Model(HandOrderedTaskModel)
  declare model: HandOrderedTaskModel;

  @Listable()
  @Access(AccessMode.ReadOnly)
  declare _id: string;

  @Listable()
  @Column({
    name: "Project",
    type: new DefaultDataTypes.StringType(),
    filterable: true,
  })
  @Access(AccessMode.ReadWrite)
  declare project: string;

  @Listable()
  @Column({
    name: "Status",
    type: new DefaultDataTypes.StringType(),
    filterable: true,
  })
  @Access(AccessMode.ReadWrite)
  declare status: string;

  @Listable()
  @Sortable()
  @Optional()
  @Column({ name: "Position", type: new DefaultDataTypes.NumberType() })
  @Access(AccessMode.ReadWrite)
  declare position: number;
}

@RegisterPage()
export class HandOrderedTasksPage extends RootPageController("hand-ordered", {
  displayName: "Tasks",
}) {
  static content = TableView(HandOrderedTaskController, {
    realtime: false,
    reorder: { field: "position" },
    rowActions: {
      edit: { rule: { field: "status", notEquals: FROZEN_STATUS } },
    },
  });
}
