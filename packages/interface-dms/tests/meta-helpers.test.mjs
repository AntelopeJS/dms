import assert from "node:assert/strict";
import test from "node:test";
import { ControllerMeta } from "@antelopejs/interface-api";
import { GetMetadata } from "@antelopejs/interface-core";
import { DataAPIMeta } from "@antelopejs/interface-data-api/metadata";
import {
  Field,
  LocalizationModifier,
  Localized,
  Table,
} from "@antelopejs/interface-database-decorators";
import { z } from "zod";
import { StringType } from "../dist/base/data-types/default/numbers.js";
import { serializeType } from "../dist/base/data-types/index.js";
import {
  buildTableConfig,
  decorateColumn,
} from "../dist/base/table-view/internal/meta-helpers.js";
import { TableViewMeta } from "../dist/base/table-view/meta.js";

await test("decorateColumn throws when a data type lacks getValidation", () => {
  class ItemTable extends Table {}
  class ItemController {}
  GetMetadata(ItemController, DataAPIMeta).tableClass = ItemTable;
  const viewMeta = GetMetadata(ItemController, TableViewMeta);
  const brokenType = new StringType();
  Object.defineProperty(brokenType, "getValidation", { value: undefined });

  assert.throws(
    () =>
      decorateColumn(
        ItemController.prototype,
        "broken",
        undefined,
        { type: brokenType },
        viewMeta,
      ),
    Error,
  );
});

await test("decorateColumn registers localized and plain validators and preserves $ error keys", async () => {
  class LocalizedTable extends Table.with(LocalizationModifier) {}
  Field(String)(LocalizedTable.prototype, "title");
  Localized()(LocalizedTable.prototype, "title");
  Field(String)(LocalizedTable.prototype, "code");

  class LocalizedController {}
  const dataMeta = GetMetadata(LocalizedController, DataAPIMeta);
  dataMeta.tableClass = LocalizedTable;
  dataMeta.field("title");
  dataMeta.field("code");
  GetMetadata(LocalizedController, ControllerMeta).location = "/items";

  const viewMeta = GetMetadata(LocalizedController, TableViewMeta);

  const codeType = new StringType();
  codeType.getValidation = () =>
    z.string().min(3, "$dms.field_errors.too_short");

  decorateColumn(
    LocalizedController.prototype,
    "title",
    undefined,
    { name: "Title", type: new StringType() },
    viewMeta,
  );
  decorateColumn(
    LocalizedController.prototype,
    "code",
    undefined,
    { name: "Code", type: codeType },
    viewMeta,
  );

  const titleValidator = dataMeta.fields.title.validator;
  const codeValidator = dataMeta.fields.code.validator;
  assert.ok(titleValidator);
  assert.ok(codeValidator);

  assert.deepEqual(await titleValidator({ en: "Hello" }), {
    success: true,
    data: { en: "Hello" },
  });
  assert.equal((await titleValidator("not-a-locale-map")).success, false);

  assert.deepEqual(await codeValidator("abc"), {
    success: true,
    data: "abc",
  });
  assert.deepEqual(await codeValidator("x"), {
    success: false,
    message: "$dms.field_errors.too_short",
  });

  const config = buildTableConfig(viewMeta, serializeType);
  const titleCol = config.columns.find((col) => col.id === "title");
  const codeCol = config.columns.find((col) => col.id === "code");
  assert.equal(titleCol?.localized, true);
  assert.equal(codeCol?.localized, undefined);
});
