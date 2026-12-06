import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveWorkspaceSpecs, workspaceRange } from "./pack-manifests.mjs";

const versions = new Map([["@antelopejs/dms-design", "0.3.1"]]);

await test("each workspace: form resolves the way pnpm pack writes the root manifest; a rewrite that keeps the prefix or drops the operator ships a range npm cannot install or a looser one", () => {
  assert.equal(workspaceRange("workspace:~", "0.3.1"), "~0.3.1");
  assert.equal(workspaceRange("workspace:^", "0.3.1"), "^0.3.1");
  assert.equal(workspaceRange("workspace:*", "0.3.1"), "0.3.1");
  assert.equal(workspaceRange("workspace:>=0.3.0", "0.3.1"), ">=0.3.0");
});

await test("a nested spec takes the root's preview pin when the release wrote one; a rewrite from the workspace version ships a layer range the preview does not satisfy", () => {
  assert.deepEqual(
    resolveWorkspaceSpecs(
      {
        dependencies: {
          "@antelopejs/dms-design": "workspace:~",
          vue: "^3.5.0",
        },
      },
      { dependencies: { "@antelopejs/dms-design": "0.3.2-next.4" } },
      versions,
    ),
    {
      dependencies: { "@antelopejs/dms-design": "0.3.2-next.4", vue: "^3.5.0" },
    },
  );
});

await test("a nested spec resolves from the workspace version while the root still names workspace:; a rewrite that copies the root spec ships workspace: again", () => {
  assert.deepEqual(
    resolveWorkspaceSpecs(
      { devDependencies: { "@antelopejs/dms-design": "workspace:^" } },
      { dependencies: { "@antelopejs/dms-design": "workspace:~" } },
      versions,
    ),
    { devDependencies: { "@antelopejs/dms-design": "^0.3.1" } },
  );
});

await test("a workspace: spec for a name outside the workspace fails the pack; a rewrite that leaves it ships a manifest no project installs", () => {
  assert.throws(
    () =>
      resolveWorkspaceSpecs(
        { dependencies: { unknown: "workspace:~" } },
        {},
        versions,
      ),
    /unknown workspace:~ names no workspace package/,
  );
});
