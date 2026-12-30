import assert from "node:assert/strict";
import test from "node:test";
import { applyArchiveModeDefaultRules } from "../dist/base/helpers/archive-mode-helpers.js";

const ARCHIVE_FIELD = "isArchived";
const LIVE_RULE = { field: ARCHIVE_FIELD, notEquals: true };
const ARCHIVED_RULE = { field: ARCHIVE_FIELD, equals: true };

await test("undefined and true enable every archive-managed action with its default rule", () => {
  const fromUndefined = applyArchiveModeDefaultRules(undefined, ARCHIVE_FIELD);
  const fromTrue = applyArchiveModeDefaultRules(
    {
      edit: true,
      duplicate: true,
      archive: true,
      restore: true,
      delete: true,
    },
    ARCHIVE_FIELD,
  );

  const expected = {
    edit: { isEnabled: true, rule: LIVE_RULE },
    duplicate: { isEnabled: true, rule: LIVE_RULE },
    archive: { isEnabled: true, rule: LIVE_RULE },
    restore: { isEnabled: true, rule: ARCHIVED_RULE },
    delete: { isEnabled: true, rule: ARCHIVED_RULE },
  };
  assert.deepEqual(fromUndefined, expected);
  assert.deepEqual(fromTrue, expected);
});

await test("false and { isEnabled: false } stay disabled unchanged", () => {
  const result = applyArchiveModeDefaultRules(
    { edit: false, delete: { isEnabled: false, label: "Remove" } },
    ARCHIVE_FIELD,
  );

  assert.equal(result?.edit, false);
  assert.deepEqual(result?.delete, { isEnabled: false, label: "Remove" });
});

await test("object configs keep extra fields and combine a custom rule with the archive rule", () => {
  const customRule = { field: "locked", equals: false };
  const input = {
    edit: { isEnabled: true, label: "Change", rule: customRule },
    archive: { label: "Archive now" },
    add: true,
  };
  const snapshot = structuredClone(input);

  const result = applyArchiveModeDefaultRules(input, ARCHIVE_FIELD);

  assert.deepEqual(input, snapshot);
  assert.deepEqual(result?.edit, {
    isEnabled: true,
    label: "Change",
    rule: { and: [LIVE_RULE, customRule] },
  });
  assert.deepEqual(result?.archive, {
    label: "Archive now",
    rule: LIVE_RULE,
  });
  assert.equal(result?.add, true);
});
