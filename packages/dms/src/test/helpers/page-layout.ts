import { assert } from "chai";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import { RoleModel, TenantMemberModel } from "@antelopejs/interface-dms/db";
import {
  GetPageLayoutBySlug,
  pagesCategory,
  type PageLayout,
} from "@antelopejs/interface-dms/page";
import type { User } from "@antelopejs/interface-dms/auth/db";
import { buildSiteLayoutPayload } from "../../implementations/dms/page";
import { ownValue } from "../../utils/own-value";
import { stubPageAccessModels } from "./page-access";
import { userFixture } from "./user-fixture";

export interface LayoutCaller {
  user: User | undefined;
  memberModel: TenantMemberModel;
  roleModel: RoleModel;
}

function refuse(what: string): never {
  throw new Error(`Anonymous layout access queried ${what}`);
}

class UnqueriedMemberModel extends TenantMemberModel {
  override async get(): Promise<never> {
    return refuse("memberships");
  }

  override async getBy(): Promise<never> {
    return refuse("memberships");
  }

  override async getAll(): Promise<never> {
    return refuse("memberships");
  }

  override async getByUser(): Promise<never> {
    return refuse("memberships");
  }

  override async existsByUser(): Promise<never> {
    return refuse("memberships");
  }

  override async listOwners(): Promise<never> {
    return refuse("memberships");
  }

  override async countOwnersExcluding(): Promise<never> {
    return refuse("memberships");
  }
}

class UnqueriedRoleModel extends RoleModel {
  override async get(): Promise<never> {
    return refuse("roles");
  }

  override async getBy(): Promise<never> {
    return refuse("roles");
  }

  override async getAll(): Promise<never> {
    return refuse("roles");
  }

  override async getByName(): Promise<never> {
    return refuse("roles");
  }
}

let cachedAnonymous: LayoutCaller | undefined;

/**
 * A caller with no user. Its real models reject every lookup method of the
 * membership and role models, because anonymous layout access queries
 * neither.
 */
function anonymousCaller(): LayoutCaller {
  cachedAnonymous ??= {
    user: undefined,
    memberModel: new UnqueriedMemberModel(
      GetModel(TenantMemberModel, DEFAULT_TENANT_ID).database,
    ),
    roleModel: new UnqueriedRoleModel(
      GetModel(RoleModel, DEFAULT_TENANT_ID).database,
    ),
  };
  return cachedAnonymous;
}

export function grantedTo(permissions: string[]): LayoutCaller {
  const { memberModel, roleModel } = stubPageAccessModels(permissions);
  return { user: userFixture({ _id: "pe-user" }), memberModel, roleModel };
}

export async function loadLayout(
  fullSlug: string,
  caller = anonymousCaller(),
): Promise<PageLayout> {
  const handler = GetPageLayoutBySlug(fullSlug);
  assert.isDefined(handler, `no layout handler registered for ${fullSlug}`);
  return handler({
    user: caller.user,
    memberModel: caller.memberModel,
    roleModel: caller.roleModel,
    tenantId: "pe-tenant",
  });
}

export async function layoutKeys(
  fullSlug: string,
  caller = anonymousCaller(),
): Promise<string[]> {
  return Object.keys((await loadLayout(fullSlug, caller)).components);
}

export async function layoutChildIds(
  fullSlug: string,
  rootKey: string,
): Promise<string[]> {
  const layout = await loadLayout(fullSlug);
  return (
    ownValue(layout.components, rootKey)?.children?.map((child) => child.id) ??
    []
  );
}

export async function pagesLevelFor(
  user: User,
  tenantId: string,
  permissions: string[],
) {
  const { memberModel, roleModel } = stubPageAccessModels(permissions);
  const payload = await buildSiteLayoutPayload(
    user,
    memberModel,
    roleModel,
    tenantId,
  );
  return (
    ownValue(payload.siteLayoutTree.children, pagesCategory.id)?.children ?? {}
  );
}
