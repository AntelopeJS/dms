import { Controller } from "@antelopejs/interface-api";
import {
  DataController,
  RegisterDataController,
} from "@antelopejs/interface-data-api";
import {
  Access,
  AccessMode,
  Joined,
  Listable,
  ModelReference,
} from "@antelopejs/interface-data-api/metadata";
import {
  BasicDataModel,
  Field,
  RegisterTable,
  Table,
} from "@antelopejs/interface-database-decorators";
import { DefaultDataTypes } from "@antelopejs/interface-dms/base/data-types/default-types";
import {
  Column,
  Select,
  TableViewRoutes,
} from "@antelopejs/interface-dms/base/table-view";
import { TENANT_SCHEMA_NAME } from "@antelopejs/interface-dms/constants";
import { TenantScopedModel } from "@antelopejs/interface-dms/tenant-scoped-model";

const SHOPS_TABLE = "data_tools_test_shops";

@RegisterTable(SHOPS_TABLE, TENANT_SCHEMA_NAME)
export class Shop extends Table {
  @Field("string") declare _id: string;
  @Field("string") declare name: string;
}

export class ShopModel extends BasicDataModel(Shop, SHOPS_TABLE) {}

const RECEIPTS_TABLE = "data_tools_test_receipts";

@RegisterTable(RECEIPTS_TABLE, TENANT_SCHEMA_NAME)
export class Receipt extends Table {
  @Field("string") declare _id: string;
  @Field("string") declare shopId: string;
}

export class ReceiptModel extends BasicDataModel(Receipt, RECEIPTS_TABLE) {}

/** A tenant's receipts, each named by the shop it joins; {@link RefundsDataAPI} relates to them. */
@RegisterDataController()
export class ReceiptsDataAPI extends DataController(
  Receipt,
  TableViewRoutes.All,
  Controller("/api/data-tools-test/receipts"),
) {
  @ModelReference()
  @TenantScopedModel(ReceiptModel)
  declare model: ReceiptModel;

  @Listable()
  @Select()
  @Access(AccessMode.ReadOnly)
  declare _id: string;

  @Listable()
  @Access(AccessMode.ReadWrite)
  declare shopId: string;

  @Listable()
  @Select()
  @Joined({ table: Shop, localKey: "shopId", remoteField: "name" })
  declare shopName: string;
}

const REFUNDS_TABLE = "data_tools_test_refunds";

@RegisterTable(REFUNDS_TABLE, TENANT_SCHEMA_NAME)
export class Refund extends Table {
  @Field("string") declare _id: string;
  @Field("string") declare receiptId: string;
}

export class RefundModel extends BasicDataModel(Refund, REFUNDS_TABLE) {}

/** A tenant's refunds, whose `receiptId` relation resolves each receipt as {@link ReceiptsDataAPI} selects it. */
@RegisterDataController()
export class RefundsDataAPI extends DataController(
  Refund,
  TableViewRoutes.All,
  Controller("/api/data-tools-test/refunds"),
) {
  @ModelReference()
  @TenantScopedModel(RefundModel)
  declare model: RefundModel;

  @Listable()
  @Access(AccessMode.ReadOnly)
  declare _id: string;

  @Listable()
  @Column({
    name: "Receipt",
    type: new DefaultDataTypes.RelationType({
      dataApiController: ReceiptsDataAPI,
      keyMapping: { label: "shopName", value: "_id" },
    }),
  })
  @Access(AccessMode.ReadWrite)
  declare receiptId: string;
}
