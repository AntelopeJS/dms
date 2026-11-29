import assert from "node:assert/strict";
import test from "node:test";
import { IsHTTPResult } from "@antelopejs/interface-api";
import { ImplementInterface } from "@antelopejs/interface-core";
import * as auth from "../dist/auth/index.js";
import { DEFAULT_TENANT_ID } from "../dist/constants.js";
import {
  getRequestTenantId,
  resolveRequestTenantId,
} from "../dist/request-tenant.js";

const { bindVerifiedRequestIdentity } = auth;

const UNAUTHORIZED = 401;
const TENANT = "workspace-a";
const OTHER_TENANT = "workspace-b";
const ENVIRONMENT = "environment:preview-1";
const TOKEN = "Bearer env.preview-1.secret";

ImplementInterface(
  { IfAuthUserAuthenticator: auth.internal.IfAuthUserAuthenticator },
  { IfAuthUserAuthenticator: async () => undefined },
);

/**
 * A request context as a parameter provider receives it, reduced to what the
 * binding reads.
 *
 * @param {string} [authorization]
 */
function request(authorization = TOKEN) {
  return { rawRequest: { headers: { authorization } } };
}

/**
 * @param {() => unknown} action
 * @returns {number | undefined} The status of the HTTPResult `action` throws
 */
function refusal(action) {
  try {
    action();
  } catch (error) {
    if (IsHTTPResult(error)) return error.getStatus();
    throw error;
  }
  return undefined;
}

await test("a bound identity gives the request its tenant", () => {
  const ctx = request();
  assert.equal(getRequestTenantId(ctx), DEFAULT_TENANT_ID);
  bindVerifiedRequestIdentity(ctx, { id: ENVIRONMENT, tenantId: TENANT });
  assert.equal(getRequestTenantId(ctx), TENANT);
  assert.equal(getRequestTenantId(request()), DEFAULT_TENANT_ID);
});

await test("the same identity binds again, another caller or tenant is refused and the first stays", () => {
  const ctx = request();
  const identity = { id: ENVIRONMENT, tenantId: TENANT };
  bindVerifiedRequestIdentity(ctx, identity);
  assert.equal(
    refusal(() => bindVerifiedRequestIdentity(ctx, { ...identity })),
    undefined,
  );
  for (const other of [
    { id: ENVIRONMENT, tenantId: OTHER_TENANT },
    { id: "environment:preview-2", tenantId: TENANT },
  ]) {
    assert.equal(
      refusal(() => bindVerifiedRequestIdentity(ctx, other)),
      UNAUTHORIZED,
    );
  }
  assert.equal(getRequestTenantId(ctx), TENANT);
});

await test("a caller changing the object it passed changes nothing bound", () => {
  const ctx = request();
  const identity = { id: ENVIRONMENT, tenantId: TENANT };
  bindVerifiedRequestIdentity(ctx, identity);
  identity.tenantId = OTHER_TENANT;
  assert.equal(getRequestTenantId(ctx), TENANT);
});

await test("an identity without a caller or a tenant is refused and binds nothing", () => {
  for (const identity of [
    { id: ENVIRONMENT, tenantId: "" },
    { id: "", tenantId: TENANT },
    { id: ENVIRONMENT },
    { tenantId: TENANT },
  ]) {
    const ctx = request();
    assert.equal(
      refusal(() => bindVerifiedRequestIdentity(ctx, identity)),
      UNAUTHORIZED,
    );
    assert.equal(getRequestTenantId(ctx), DEFAULT_TENANT_ID);
  }
});

await test("a request whose Authorization header changed after the binding is refused", () => {
  const ctx = request();
  const identity = { id: ENVIRONMENT, tenantId: TENANT };
  bindVerifiedRequestIdentity(ctx, identity);
  ctx.rawRequest.headers.authorization = "Bearer env.preview-2.secret";
  assert.equal(
    refusal(() => getRequestTenantId(ctx)),
    UNAUTHORIZED,
  );
  assert.equal(
    refusal(() => bindVerifiedRequestIdentity(ctx, identity)),
    UNAUTHORIZED,
  );
});

await test("a request a tenant-scoped provider already read as anonymous refuses the identity", async () => {
  const ctx = request();
  assert.equal(await resolveRequestTenantId(ctx), DEFAULT_TENANT_ID);
  assert.equal(
    refusal(() =>
      bindVerifiedRequestIdentity(ctx, { id: ENVIRONMENT, tenantId: TENANT }),
    ),
    UNAUTHORIZED,
  );
  assert.equal(getRequestTenantId(ctx), DEFAULT_TENANT_ID);
});
