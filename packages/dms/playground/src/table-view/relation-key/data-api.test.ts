import assert from "node:assert/strict";
import { test } from "node:test";
import { GetMetadata } from "@antelopejs/interface-core";
import { TableViewMeta } from "@antelopejs/interface-dms/base/table-view";
import { z } from "zod";
import { ownEntry } from "../../own-entry";
import { relAssignDataAPI } from "./data-api";

const PickerOptions = z.object({
  addForm: z
    .object({
      options: z.object({
        fields: z.array(
          z.object({
            id: z.string(),
            disabled: z.boolean(),
            required: z.boolean(),
          }),
        ),
      }),
    })
    .optional(),
});

/** The fields of the form the relation picker of a column adds a row with. */
function addFormFields(column: string) {
  const { columns } = GetMetadata(relAssignDataAPI, TableViewMeta);
  const { addForm } = PickerOptions.parse(
    ownEntry(columns, column)?.type.inputComponent()?.options,
  );
  return addForm?.options.fields;
}

/** Resolves when every case has run. */
export const settled = Promise.all([
  test("a department is added with the code and the name its relations read; fails on a form that locks the code or lets either be left out", () => {
    for (const column of ["deptById", "deptByCode"]) {
      assert.deepEqual(addFormFields(column), [
        { id: "code", disabled: false, required: true },
        { id: "name", disabled: false, required: true },
      ]);
    }
  }),
  test("a member picker offers no form to add one; fails on a form with no field to fill in", () => {
    assert.equal(addFormFields("memberById"), undefined);
    assert.equal(addFormFields("memberByUserId"), undefined);
  }),
]);
