import assert from "node:assert/strict";
import test from "node:test";
import { assertRowScopedFormSlugs } from "../dist/base/table-view/internal/validation.js";

await test("an edit or details form page needs the row's :id in its address (fails when a parameter whose name only starts with id counts)", () => {
  for (const kind of ["edit", "details"]) {
    for (const urlSlug of ["orders/:id/edit", "orders/:id", "orders/:id-edit"])
      assert.doesNotThrow(() =>
        assertRowScopedFormSlugs({ [kind]: { urlSlug } }),
      );
    for (const urlSlug of [
      "orders/:idOrder/edit",
      "orders/:id_order",
      "orders",
    ])
      assert.throws(
        () => assertRowScopedFormSlugs({ [kind]: { urlSlug } }),
        /must contain :id placeholder/,
      );
  }
});
