import { setTimeout as sleep } from "node:timers/promises";
import { IsHTTPResult, type RequestContext } from "@antelopejs/interface-api";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import {
  getRequestTenantId,
  resolveRequestTenantId,
} from "@antelopejs/interface-dms/request-tenant";
import { UserModel } from "@antelopejs/interface-dms/auth/db";
import { assert, expect } from "chai";
import {
  AUTH_DATABASE_DEADLINE_MS,
  readBeforeDeadline,
} from "../../implementations/dms-auth/services";
import { requestContextFixture } from "../helpers/request-context";
import { sessionAccessToken } from "../helpers/session-token";

const TENANT = "outage-tenant";
const USER_ID = "outage-user";
const AUTH_KEY = "outage-key";
const HTTP_SERVICE_UNAVAILABLE = 503;

function context(token: string): RequestContext {
  return requestContextFixture(undefined, `Bearer ${token}`);
}

/**
 * Arms the auth database cooldown so the next credential read answers 503 at
 * once, as a real transient database failure leaves it: this is the 503 the
 * credential check raises while the data store the route writes to is still up.
 */
async function markCredentialDatabaseUnavailable(): Promise<void> {
  try {
    await readBeforeDeadline(() => Promise.reject(new Error("outage")));
    expect.fail("readBeforeDeadline resolved a failing read");
  } catch (error: unknown) {
    assert.isTrue(
      IsHTTPResult(error) && error.getStatus() === HTTP_SERVICE_UNAVAILABLE,
      "arming did not raise the database-unavailable 503",
    );
  }
}

describe("[unit] the tenant a request resolves to when the credential check cannot reach the database", () => {
  let token: string;

  before(async () => {
    await GetModel(UserModel).insert({
      _id: USER_ID,
      email: "outage@test.local",
      name: "Outage",
      authKey: AUTH_KEY,
      isValidated: true,
      language: "en",
      password: null,
    });
    const user = await GetModel(UserModel).get(USER_ID);
    if (!user) throw new Error("Missing outage test user");
    token = await sessionAccessToken(TENANT, user);
  });

  after(async () => {
    await sleep(AUTH_DATABASE_DEADLINE_MS);
  });

  it("binds the credential's own tenant while the database answers", async () => {
    expect(await resolveRequestTenantId(context(token))).to.equal(TENANT);
  });

  it("refuses with 503 instead of resolving the default tenant when the credential check answers 503 (fails when the bare catch reads the outage as an anonymous request and serves the default workspace)", async () => {
    await markCredentialDatabaseUnavailable();

    const ctx = context(token);
    let resolved: string | undefined;
    try {
      resolved = await resolveRequestTenantId(ctx);
    } catch (error: unknown) {
      assert.isTrue(IsHTTPResult(error), "a non-HTTPResult error escaped");
      if (IsHTTPResult(error)) {
        expect(error.getStatus()).to.equal(HTTP_SERVICE_UNAVAILABLE);
      }
      return;
    }
    expect.fail(
      `resolved ${resolved} instead of refusing with 503: a member of another workspace would be served from ${DEFAULT_TENANT_ID}`,
    );
  });

  it("still reads a request that carries no credential as anonymous while the database is unavailable (fails when every outage answers 503, even for a request that sends no token)", async () => {
    await markCredentialDatabaseUnavailable();
    expect(await resolveRequestTenantId(requestContextFixture())).to.equal(
      DEFAULT_TENANT_ID,
    );
    expect(getRequestTenantId(requestContextFixture())).to.equal(
      DEFAULT_TENANT_ID,
    );
  });
});
