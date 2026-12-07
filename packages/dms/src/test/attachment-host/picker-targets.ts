import { Controller } from "@antelopejs/interface-api";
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
import { CORE_SCHEMA_NAME } from "@antelopejs/interface-dms/constants";
import {
  RegisterPage,
  RootPageController,
} from "@antelopejs/interface-dms/page";
import { DefaultDataTypes } from "@antelopejs/interface-dms/base/data-types/default-types";
import {
  Column,
  Select,
  TableView,
  TableViewRoutes,
} from "@antelopejs/interface-dms/base/table-view";

const TARGET_TABLE = "picker-targets";
const HOST_TABLE = "picker-hosts";
const LONER_TABLE = "picker-loners";

@RegisterTable(TARGET_TABLE, CORE_SCHEMA_NAME)
export class PickerTarget extends Table {
  @Field("string") declare title: string;
}

export class PickerTargetModel extends BasicDataModel(
  PickerTarget,
  TARGET_TABLE,
) {}

@RegisterDataController()
export class PickerTargetController extends DataController(
  PickerTarget,
  TableViewRoutes.All,
  Controller("/api/picker/targets"),
) {
  @ModelReference()
  @Model(PickerTargetModel)
  declare model: PickerTargetModel;

  @Listable()
  @Select()
  @Access(AccessMode.ReadOnly)
  declare _id: string;

  @Listable()
  @Select()
  @Column({ name: "Title", type: new DefaultDataTypes.StringType() })
  @Access(AccessMode.ReadWrite)
  declare title: string;
}

@RegisterTable(HOST_TABLE, CORE_SCHEMA_NAME)
export class PickerHost extends Table {
  @Field("string") declare targetId: string;
}

export class PickerHostModel extends BasicDataModel(PickerHost, HOST_TABLE) {}

@RegisterDataController()
export class PickerHostController extends DataController(
  PickerHost,
  TableViewRoutes.All,
  Controller("/api/picker/hosts"),
) {
  @ModelReference()
  @Model(PickerHostModel)
  declare model: PickerHostModel;

  @Listable()
  @Select()
  @Access(AccessMode.ReadOnly)
  declare _id: string;

  @Listable()
  @Select()
  @Column({
    name: "Target",
    type: new DefaultDataTypes.RelationType({
      dataApiController: PickerTargetController,
      keyMapping: { label: "title", value: "_id" },
    }),
  })
  @Access(AccessMode.ReadWrite)
  declare targetId: string;
}

@RegisterTable(LONER_TABLE, CORE_SCHEMA_NAME)
export class PickerLoner extends Table {
  @Field("string") declare title: string;
}

export class PickerLonerModel extends BasicDataModel(
  PickerLoner,
  LONER_TABLE,
) {}

@RegisterDataController()
export class PickerLonerController extends DataController(
  PickerLoner,
  TableViewRoutes.All,
  Controller("/api/picker/loners"),
) {
  @ModelReference()
  @Model(PickerLonerModel)
  declare model: PickerLonerModel;

  @Listable()
  @Select()
  @Access(AccessMode.ReadOnly)
  declare _id: string;

  @Listable()
  @Select()
  @Column({ name: "Title", type: new DefaultDataTypes.StringType() })
  @Access(AccessMode.ReadWrite)
  declare title: string;
}

@RegisterPage()
export class PickerTargetsPage extends RootPageController("picker-targets", {
  displayName: "Picker targets",
}) {
  static content = TableView(PickerTargetController, {
    realtime: false,
    rowActions: { add: true },
  });
}

@RegisterPage()
export class PickerHostsPage extends RootPageController("picker-hosts", {
  displayName: "Picker hosts",
}) {
  static content = TableView(PickerHostController, {
    realtime: false,
    rowActions: { add: true },
  });
}

@RegisterPage()
export class PickerLonersPage extends RootPageController("picker-loners", {
  displayName: "Picker loners",
}) {
  static content = TableView(PickerLonerController, {
    realtime: false,
    rowActions: { add: true },
  });
}
