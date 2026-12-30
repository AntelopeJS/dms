import assert from "node:assert/strict";
import test from "node:test";
import { RegisterDataType } from "../dist/component-options/data-type.js";
import {
  collectFileRefs,
  hasFileColumns,
  remapRecordFileKeys,
} from "../dist/base/helpers/file-refs.js";
import { validateKanbanOptions } from "../dist/base/table-view/internal/validation.js";
import { PlainDataType } from "./helpers/plain-data-type.mjs";

RegisterDataType("toString")(PlainDataType);

const columns = { photos: { type: new PlainDataType() } };

await test("a data type registered under an Object.prototype name is not a file type", async () => {
  assert.equal(hasFileColumns(columns), false);
  assert.deepEqual(collectFileRefs(columns, { photos: ["a", "b"] }), []);
  const mapped = await remapRecordFileKeys(
    columns,
    { photos: "a" },
    async (key) => `${key}!`,
  );
  assert.deepEqual(mapped, { photos: "a" });
});

await test("a kanban cannot group by a column whose type is registered under an Object.prototype name", () => {
  assert.throws(
    () =>
      validateKanbanOptions(
        "Cards",
        { columns: { photos: { type: new PlainDataType() } } },
        { groupByField: "photos" },
      ),
    /must be a non-multiple SelectType/,
  );
});
