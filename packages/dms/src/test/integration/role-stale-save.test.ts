import { GetModel } from "@antelopejs/interface-database-decorators";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import { type Role, RoleModel } from "@antelopejs/interface-dms/db";
import { pageRoutePath } from "@antelopejs/interface-dms/page";
import type { AxiosInstance } from "axios";
import { expect } from "chai";
import { z } from "zod";
import { authorizedClient, registerUser } from "../helpers/auth";
import { resetDatabase } from "../helpers/db";
import { defined } from "../helpers/defined";
import { parseBody } from "../helpers/parse-body";

const ROLES = pageRoutePath("/settings/workspace/roles");
const GRANTED = "settings.workspace.roles.table.list";
const HTTP_OK = 200;
const HTTP_CONFLICT = 409;

const OverviewBody = z.object({
  roles: z.array(
    z.object({ _id: z.string(), updatedAt: z.string().nullish() }),
  ),
});

function rolesTable(): RoleModel {
  return GetModel(RoleModel, DEFAULT_TENANT_ID);
}

describe("[integration] saving a role someone else changed", () => {
  let owner: AxiosInstance;
  let roleId: string;

  async function loadedVersion(): Promise<string | null | undefined> {
    const { roles } = parseBody(
      OverviewBody,
      await owner.get(`${ROLES}/overview`),
    );
    return defined(roles.find(({ _id }) => _id === roleId)).updatedAt;
  }

  async function save(
    name: string,
    body: { permissions?: string[]; updatedAt?: string | null },
  ): Promise<number> {
    const { status } = await owner.put(`${ROLES}/${roleId}`, {
      name,
      permissions: [],
      ...body,
    });
    return status;
  }

  async function stored(): Promise<Role> {
    return defined(await rolesTable().get(roleId));
  }

  beforeEach(async () => {
    await resetDatabase();
    owner = authorizedClient((await registerUser({ owner: true })).accessToken);
    [roleId] = await rolesTable().insert({
      name: "Support",
      permissions: [GRANTED],
    });
  });

  it("refuses the second of two saves made from the same version, and keeps the first (fails on a permission revoked meanwhile being granted back)", async () => {
    const updatedAt = await loadedVersion();
    expect(await save("Support", { updatedAt })).to.be.lessThan(300);

    const second = await save("Helpdesk", {
      permissions: [GRANTED],
      updatedAt,
    });

    expect(second).to.equal(HTTP_CONFLICT);
    expect((await stored()).name).to.equal("Support");
    expect((await stored()).permissions).to.deep.equal([]);
  });

  it("takes a save made from the version the last one left", async () => {
    expect(
      await save("Support 2", { updatedAt: await loadedVersion() }),
    ).to.be.lessThan(300);
    expect(
      await save("Support 3", { updatedAt: await loadedVersion() }),
    ).to.be.lessThan(300);
    expect((await stored()).name).to.equal("Support 3");
  });

  it("lets one of two saves sent at once through (fails on a version read, then written over)", async () => {
    const updatedAt = await loadedVersion();
    const statuses = await Promise.all(
      ["One", "Two", "Three", "Four"].map((name) => save(name, { updatedAt })),
    );
    expect(statuses.filter((status) => status < 300)).to.have.length(1);
    expect(
      statuses.filter((status) => status === HTTP_CONFLICT),
    ).to.have.length(3);
  });

  it("checks a role stored before it had a version (fails on a null version read as none sent)", async () => {
    await rolesTable()
      .table.get(roleId)
      .replace({ _id: roleId, name: "Support", permissions: [GRANTED] })
      .run();
    const updatedAt = await loadedVersion();
    expect(updatedAt).to.equal(null);
    expect(await save("Support", { updatedAt })).to.be.lessThan(300);
    expect(await save("Helpdesk", { updatedAt })).to.equal(HTTP_CONFLICT);
  });

  it("still saves for a client that sends no version", async () => {
    await save("Support 2", { updatedAt: await loadedVersion() });
    expect(await save("Support 3", {})).to.be.within(HTTP_OK, 299);
    expect((await stored()).name).to.equal("Support 3");
  });
});
