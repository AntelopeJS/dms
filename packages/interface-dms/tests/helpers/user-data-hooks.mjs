import { afterEach } from "node:test";
import {
  Hook,
  RegisterHook,
  RegisterTenantDataExportContributor,
  UnregisterHook,
} from "../../dist/hooks.js";

/** @type {Array<() => void>} */
let releases = [];

afterEach(() => {
  for (const release of releases) release();
  releases = [];
});

/**
 * @param {(payload: import("../../dist/hooks.js").UserDeletedHookPayload) => unknown} handler
 */
export function onUserDeleted(handler) {
  RegisterHook(Hook.USER_DELETED, handler);
  releases.push(() => UnregisterHook(Hook.USER_DELETED, handler));
}

/**
 * @param {string} moduleId
 * @param {import("../../dist/hooks.js").HookHandler<Hook.TENANT_DATA_EXPORT>} handler
 */
export function exportsTenant(moduleId, handler) {
  RegisterTenantDataExportContributor(moduleId, handler);
  releases.push(() => UnregisterHook(Hook.TENANT_DATA_EXPORT, handler));
}
