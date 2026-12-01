import assert from "node:assert/strict";
import test from "node:test";
import { RunWithModuleContext } from "@antelopejs/interface-core/modules";
import { registrationOwners } from "../dist/internal/registration-owner.js";
import { internal as categories } from "../dist/page/categories.js";
import { pageExtensionOwnerOf } from "../dist/page/internal/registry.js";
import { RegisterTenantAccessGate } from "../dist/tenant-access.js";

const gate = () => ({ id: "saas", order: 0, gate: () => ({ allowed: true }) });

await test("a tenant access gate names the module that was running when it registered", () => {
  const info = gate();
  RunWithModuleContext({ module: "dms-saas" }, () =>
    RegisterTenantAccessGate(info),
  );
  assert.equal(registrationOwners.ownerOf(info), "dms-saas");
});

await test("a registration made outside any module has no owner", () => {
  const info = gate();
  RegisterTenantAccessGate(info);
  assert.equal(registrationOwners.ownerOf(info), undefined);
});

await test("the owner is not an enumerable key, so a copy of the registration drops it and the record stays plain data", () => {
  const info = gate();
  RunWithModuleContext({ module: "dms-saas" }, () =>
    RegisterTenantAccessGate(info),
  );
  assert.deepEqual(Object.keys(info), ["id", "order", "gate"]);
  assert.equal(registrationOwners.ownerOf({ ...info }), undefined);
});

await test("the owner reads through a view of the registration, as the runtime receives it", () => {
  const info = { fullId: "settings.workspace.billing" };
  RunWithModuleContext({ module: "dms-saas" }, () =>
    categories.RegisterPage.register(info),
  );
  const view = new Proxy(info, {});
  assert.equal(registrationOwners.ownerOf(view), "dms-saas");
});

await test("a page extension names the module that registered it, read after that module's context ended", () => {
  const info = { extensionName: "seats", targetFullId: "x", components: [] };
  RunWithModuleContext({ module: "dms-saas" }, () =>
    categories.RegisterPageExtension.register(info),
  );
  assert.equal(pageExtensionOwnerOf(new Proxy(info, {})), "dms-saas");
});
