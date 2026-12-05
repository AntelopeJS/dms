import assert from "node:assert/strict";
import test from "node:test";
import {
  auditedRowOf,
  changedFieldsOf,
} from "../dist/base/table-view/internal/audit-rows.js";
import { CREATED_ROW } from "../dist/base/table-view/internal/audit.js";

const NO_SECRETS = { secrets: new Set(), encrypted: [] };

await test("a created row's primary key reads as text, a number included", () => {
  assert.equal(CREATED_ROW.safeParse({ _id: 42 }).data?._id, "42");
  assert.equal(CREATED_ROW.safeParse({ _id: "c1" }).data?._id, "c1");
});

await test("a field a modifier stores under _internal.data is compared by its own name", () => {
  /** @param {{ en: string }} title */
  const stored = (title) => ({
    _id: "n1",
    status: "open",
    _internal: { meta: {}, data: { title } },
  });

  const before = auditedRowOf(stored({ en: "Draft" }), NO_SECRETS);
  const after = auditedRowOf(stored({ en: "Final" }), NO_SECRETS);

  assert.deepEqual(changedFieldsOf(before, after), ["title"]);
  assert.deepEqual(after.get("title"), { en: "Final" });
});

await test("a created row names every field it sets but its id", () => {
  const created = auditedRowOf(
    {
      _id: "n2",
      status: "open",
      note: null,
      _internal: { data: { title: { en: "A" } } },
    },
    NO_SECRETS,
  );

  assert.deepEqual(changedFieldsOf(undefined, created).sort(), [
    "status",
    "title",
  ]);
});
