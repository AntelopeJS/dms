import { GetModel } from "@antelopejs/interface-database-decorators";
import type { AxiosInstance } from "axios";
import { expect } from "chai";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import { RoleModel } from "@antelopejs/interface-dms/db";
import { pageRoutePath } from "@antelopejs/interface-dms/page";
import { authorizedClient, registerUser } from "../helpers/auth";
import { createClient } from "../helpers/http";
import { resetDatabase } from "../helpers/db";

const PAGE = "custom-route-tools";
const BLOCK = `${PAGE}.notes`;
const PING = pageRoutePath(PAGE, "/ping");
const HTTP_OK = 200;
const HTTP_UNAUTHORIZED = 401;
const HTTP_FORBIDDEN = 403;

async function memberHolding(permissions: string[]): Promise<AxiosInstance> {
  const [role] = await GetModel(RoleModel, DEFAULT_TENANT_ID).insert({
    name: `Holds ${permissions.join(", ") || "nothing"}`,
    permissions,
  });
  const member = await registerUser({ roles_ids: [role] });
  return authorizedClient(member.accessToken);
}

describe("[integration] a custom route declared under a page controller", () => {
  beforeEach(resetDatabase);

  it("refuses a caller without a session", async () => {
    const response = await createClient().get(PING);
    expect(response.status, JSON.stringify(response.data)).to.equal(
      HTTP_UNAUTHORIZED,
    );
  });

  it("refuses a member who lacks the page permission", async () => {
    const response = await (await memberHolding([])).get(PING);
    expect(response.status, JSON.stringify(response.data)).to.equal(
      HTTP_FORBIDDEN,
    );
  });

  it("refuses a member who holds only a block of the page", async () => {
    const response = await (await memberHolding([BLOCK])).get(PING);
    expect(response.status, JSON.stringify(response.data)).to.equal(
      HTTP_FORBIDDEN,
    );
  });

  it("serves a member who holds the page permission", async () => {
    const response = await (await memberHolding([PAGE])).get(PING);
    expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_OK);
    expect(response.data).to.deep.equal({ ok: true });
  });
});
