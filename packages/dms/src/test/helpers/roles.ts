import { GetModel } from "@antelopejs/interface-database-decorators";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import { RoleModel } from "@antelopejs/interface-dms/db/models";
import { pageRoutePath } from "@antelopejs/interface-dms/page";
import type { AxiosInstance } from "axios";
import { expect } from "chai";
import { z } from "zod";
import type { CreatedRole } from "../../pages";
import { type BodyResponse, parseBody } from "./parse-body";

const ROLES = pageRoutePath("/settings/workspace/roles");
const HTTP_OK = 200;

const CreatedRoleBody = z.object({
  id: z.string(),
}) satisfies z.ZodType<CreatedRole>;

export function createdRoleId(response: BodyResponse): string {
  return parseBody(CreatedRoleBody, response).id;
}

export async function createRole(
  owner: AxiosInstance,
  name: string,
  permissions?: string[],
): Promise<string> {
  const created = await owner.post(`${ROLES}/create`, { name, permissions });
  expect(created.status, JSON.stringify(created.data)).to.equal(HTTP_OK);
  return createdRoleId(created);
}

export async function storedPermissions(roleId: string): Promise<string[]> {
  const role = await GetModel(RoleModel, DEFAULT_TENANT_ID).get(roleId);
  return role?.permissions ?? [];
}
