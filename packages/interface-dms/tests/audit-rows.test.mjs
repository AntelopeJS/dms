import assert from "node:assert/strict";
import test from "node:test";
import { GetMetadata, ImplementInterface } from "@antelopejs/interface-core";
import { DataAPIMeta } from "@antelopejs/interface-data-api/metadata";
import { fetchRowForGuard } from "../dist/base/table-view/data-functions.js";
import {
  auditedRowOf,
  changedFieldsOf,
} from "../dist/base/table-view/internal/audit-rows.js";
import {
  beginAuditedRowWrite,
  CREATED_ROW,
} from "../dist/base/table-view/internal/audit.js";
import { isRecordedByTableView } from "../dist/internal/table-view-recording.js";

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

await test("an edit whose row could not be read is left to the write observer (fails when the table view claims an edit it records no event for)", async () => {
  class Deals {}
  GetMetadata(Deals, DataAPIMeta).tableName = "deals";
  /** @param {() => Promise<object>} read */
  const claimsEdit = async (read) => {
    ImplementInterface({ fetchRowForGuard }, { fetchRowForGuard: read });
    const write = await beginAuditedRowWrite(new Deals(), {}, "update", "d1");
    return write.run(() => isRecordedByTableView("deals"));
  };

  assert.equal(await claimsEdit(async () => ({ _id: "d1" })), true);
  assert.equal(
    await claimsEdit(() => Promise.reject(new Error("connection lost"))),
    false,
  );
});
