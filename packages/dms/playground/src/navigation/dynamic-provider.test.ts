import assert from "node:assert/strict";
import { test } from "node:test";
import type { DynamicMenuProviderInfo } from "@antelopejs/interface-dms/page";
import { internal } from "@antelopejs/interface-dms/page/categories";
import {
  DEMO_PROJECT_IDS,
  rotateDemoProjectStatuses,
} from "./dynamic-provider";

const providers: DynamicMenuProviderInfo[] = [];
internal.RegisterDynamicMenuProvider.onRegister(
  (provider) => providers.push(provider),
  true,
);

/** The statuses of the demo projects in the menu of a workspace. */
async function menuStatuses(tenantId: string) {
  const menus = await Promise.all(
    providers.map(async ({ resolver }) =>
      resolver(undefined, tenantId, new Set()),
    ),
  );
  return menus
    .flat()
    .filter(({ id }) => DEMO_PROJECT_IDS.includes(id))
    .map(({ status }) => status);
}

/** Resolves when every case has run. */
export const settled =
  test("rotating the statuses changes the menu of that workspace alone; fails when the workspaces share one rotation", async () => {
    const before = await menuStatuses("workspace-b");
    const rotated = rotateDemoProjectStatuses("workspace-a");
    assert.equal(before.length, DEMO_PROJECT_IDS.length);
    assert.notDeepEqual(rotated, before);
    assert.deepEqual(await menuStatuses("workspace-a"), rotated);
    assert.deepEqual(await menuStatuses("workspace-b"), before);
  });
