import assert from "node:assert/strict";
import test from "node:test";
import {
  dmsInterfaceSpecifier,
  interfaceAfterBumpHooks,
} from "./helpers/release-hooks.mjs";

await test("dms depends on @antelopejs/interface-dms through a workspace specifier", () => {
  const spec = dmsInterfaceSpecifier();
  assert.ok(
    spec.startsWith("workspace:"),
    `expected workspace: specifier, got ${spec}`,
  );
});

await test("interface-dms release hooks keep changelog staging and lockfile refresh in order", () => {
  const afterBump = interfaceAfterBumpHooks();
  const changelogIndex = afterBump.indexOf("git add CHANGELOG.md");
  const refreshIndex = afterBump.indexOf(
    "pnpm --dir ../.. install --lockfile-only --no-frozen-lockfile",
  );
  const stageIndex = afterBump.indexOf(
    "git add ../dms/package.json ../../pnpm-lock.yaml",
  );
  assert.ok(changelogIndex >= 0);
  assert.ok(refreshIndex > changelogIndex);
  assert.ok(stageIndex > refreshIndex);
  assert.equal(
    afterBump.some((cmd) => cmd.includes("raise-dms-range")),
    false,
  );
});
