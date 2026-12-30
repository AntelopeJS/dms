import assert from "node:assert/strict";
import test from "node:test";
import { Field, Table } from "@antelopejs/interface-database-decorators";
import { hiddenFieldsOf } from "../dist/base/table-view/internal/hidden-fields.js";

await test("hiddenFieldsOf returns an empty set for undefined or tables without hidden fields", () => {
  class PlainTable extends Table {}
  Field(String)(PlainTable.prototype, "name");

  assert.deepEqual([...hiddenFieldsOf(undefined)], []);
  assert.deepEqual([...hiddenFieldsOf(PlainTable)], []);
});

await test("hiddenFieldsOf returns every field declared hiddenFromAi", () => {
  class SecretTable extends Table {}
  Field(String)(SecretTable.prototype, "name");
  Field(String, { hiddenFromAi: true })(SecretTable.prototype, "apiKey");
  Field(String, { hiddenFromAi: true })(SecretTable.prototype, "webhookSecret");

  assert.deepEqual([...hiddenFieldsOf(SecretTable)].toSorted(), [
    "apiKey",
    "webhookSecret",
  ]);
});
