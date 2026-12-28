import assert from "node:assert/strict";
import { test } from "node:test";
import { declaredOptionalRange } from "./helpers/optional-dependencies.mjs";

await test("interface-database-catalog accepts 0.2.0, the copy @antelopejs/postgres shares", () => {
  assert.equal(
    declaredOptionalRange("@antelopejs/interface-database-catalog"),
    "~0.2.0",
  );
});
