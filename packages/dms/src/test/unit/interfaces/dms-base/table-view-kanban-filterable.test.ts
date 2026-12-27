import { Controller } from "@antelopejs/interface-api";
import { GetMetadata } from "@antelopejs/interface-core";
import { DataController } from "@antelopejs/interface-data-api";
import {
  Field,
  RegisterTable,
  Table,
} from "@antelopejs/interface-database-decorators";
import { expect } from "chai";
import { CORE_SCHEMA_NAME } from "@antelopejs/interface-dms/constants";
import {
  PageMetadata,
  RootPageController,
} from "@antelopejs/interface-dms/page";
import { DefaultDataTypes } from "@antelopejs/interface-dms/base/data-types/default-types";
import { Column, TableView } from "@antelopejs/interface-dms/base/table-view";
import { captureWarnings } from "../../../helpers/logging";

@RegisterTable("kanban-filterable-rows", CORE_SCHEMA_NAME)
class Row extends Table {
  @Field("boolean") declare done: boolean;
  @Field("boolean") declare archived: boolean;
}

class KanbanFilterableAPI extends DataController(
  Row,
  {},
  Controller("/api/kanban-filterable"),
) {
  @Column({
    name: "Done",
    type: new DefaultDataTypes.BooleanType(),
    filterable: true,
  })
  declare done: boolean;

  @Column({ name: "Archived", type: new DefaultDataTypes.BooleanType() })
  declare archived: boolean;
}

const PAGE = "kanban-filterable";

async function warningsOfRegistering(groupByField: string): Promise<string[]> {
  class BoardPage extends RootPageController(PAGE, {
    displayName: "Board",
    publicAccess: true,
  }) {}
  const meta = GetMetadata(BoardPage, PageMetadata);
  const captured = captureWarnings();
  try {
    meta.SetComponent(
      "board",
      TableView(KanbanFilterableAPI, {
        kanban: { groupByField },
        realtime: false,
      }),
    );
    await meta.Register();
    await meta.Register();
  } finally {
    captured.restore();
  }
  return captured.messages.filter((message) =>
    message.includes("not filterable"),
  );
}

describe("[unit] interfaces/dms-base/table-view — kanban column", () => {
  it("warns once, naming the page, the table and the column, for a board on an unfilterable column (fails when nothing is said, or on every registration)", async () => {
    const warnings = await warningsOfRegistering("archived");
    expect(warnings).to.have.length(1);
    expect(warnings[0]).to.include(`Page "${PAGE}"`);
    expect(warnings[0]).to.include("KanbanFilterableAPI");
    expect(warnings[0]).to.include('"archived"');
  });

  it("stays silent for a board on a filterable column (fails when every board warns)", async () => {
    expect(await warningsOfRegistering("done")).to.deep.equal([]);
  });
});
