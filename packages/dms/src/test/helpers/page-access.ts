import type { ControllerClass } from "@antelopejs/interface-api";
import { GetMetadata, ImplementInterface } from "@antelopejs/interface-core";
import { GetModel } from "@antelopejs/interface-database-decorators";
import type { ComponentBuilder } from "@antelopejs/interface-dms/component";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import {
  type Role,
  RoleModel,
  type TenantMember,
  TenantMemberModel,
} from "@antelopejs/interface-dms/db";
import {
  Category,
  type CategoryInfo,
  type MenuOptions,
  PageMetadata,
  RegisterPage,
  internal as pageInterfaceInternal,
} from "@antelopejs/interface-dms/page";
import * as permissionsInterface from "@antelopejs/interface-dms/permissions";
import * as permissionsResolverInterface from "@antelopejs/interface-dms/permissions-resolver";
import * as tenantAccessInterface from "@antelopejs/interface-dms/tenant-access";
import type { TenantAccessGateInfo } from "@antelopejs/interface-dms/tenant-access";
import { permissionGuards } from "@antelopejs/interface-dms/internal/permission-guards";
import { withPermissionAncestors } from "@antelopejs/interface-dms/internal/permission-ids";
import { internal as pageImplInternal } from "../../implementations/dms/page";
import * as permissionsImpl from "../../implementations/dms/permissions";
import * as permissionsResolverImpl from "../../implementations/dms/permissions-resolver";
import * as tenantAccessImpl from "../../implementations/dms/tenant-access";

export function implementPageInterfaces(): void {
  ImplementInterface(permissionsInterface, permissionsImpl);
  ImplementInterface(permissionsResolverInterface, permissionsResolverImpl);
  ImplementInterface(tenantAccessInterface, tenantAccessImpl);
  ImplementInterface(pageInterfaceInternal, pageImplInternal);
}

export interface PageAccessModels {
  memberModel: TenantMemberModel;
  roleModel: RoleModel;
}

/**
 * Minimal member/role models for the page-visibility unit tests: the member
 * always belongs to one role, and that role grants `grantedPermissions` as the
 * role routes store them, with every id they sit under.
 */
export function stubPageAccessModels(
  grantedPermissions: string[],
): PageAccessModels {
  return stubExactPermissionModels(withPermissionAncestors(grantedPermissions));
}

/**
 * Like {@link stubPageAccessModels}, but the role grants exactly `permissions`:
 * a role saved before the role routes completed its permissions.
 */
export function stubExactPermissionModels(
  permissions: string[],
): PageAccessModels {
  const { database } = GetModel(TenantMemberModel, DEFAULT_TENANT_ID);
  const member = TenantMemberModel.fromPlainData({ roleIds: ["role-1"] });
  const roles = [RoleModel.fromPlainData({ _id: "role-1", permissions })];
  class StubMemberModel extends TenantMemberModel {
    override async getByUser(): Promise<TenantMember> {
      return member;
    }
  }
  class StubRoleModel extends RoleModel {
    override async getBy(): Promise<Role[]> {
      return roles;
    }
  }
  return {
    memberModel: new StubMemberModel(database),
    roleModel: new StubRoleModel(database),
  };
}

/**
 * Register a page controller and return the callback removing it and its
 * permission guard again, for the tests that must not leave their fixture in
 * the shared registries. The DMS refuses to start on a guard without its page.
 */
export async function registerTestPage(
  controller: ControllerClass,
): Promise<() => void> {
  const meta = GetMetadata(controller, PageMetadata);
  await meta.Register();
  const { pageInfo } = meta;
  if (!pageInfo) {
    throw new Error("PageMetadata was not initialized");
  }
  return () => {
    pageInterfaceInternal.RegisterPage.unregister(pageInfo);
    permissionGuards.remove(({ target }) => target === controller);
  };
}

export interface TestCategory {
  category: CategoryInfo;
  cleanup: () => void;
}

/**
 * Register a category and return it with the callback removing it again. The
 * page registry is shared by every suite of the run, so a fixture that outlives
 * its suite would leak into the next one.
 */
export function registerTestCategory(
  id: string,
  options: MenuOptions,
): TestCategory {
  const category = Category(id, options);
  return {
    category,
    cleanup: () => pageInterfaceInternal.RegisterCategory.unregister(category),
  };
}

/**
 * A tenant access gate denying one tenant, for the tests around
 * `bypassTenantAccessGate`. Register and unregister it with the same object.
 */
export function denyingTenantGate(
  id: string,
  deniedTenantId: string,
  code = `${id}.denied`,
): TenantAccessGateInfo {
  return {
    id,
    order: 0,
    gate: (_userId, tenantId) =>
      tenantId === deniedTenantId
        ? { allowed: false, code }
        : { allowed: true },
  };
}

export function releaseTenantGate(
  gate: TenantAccessGateInfo,
  cleanups: Array<() => void>,
): void {
  tenantAccessInterface.internal.RegisterTenantAccessGate.unregister(gate);
  for (const cleanup of cleanups.splice(0)) {
    cleanup();
  }
}

export async function registerPageWithComponents(
  page: ControllerClass,
  components: Record<string, ComponentBuilder<unknown>>,
): Promise<() => void> {
  const meta = GetMetadata(page, PageMetadata);
  for (const [key, component] of Object.entries(components)) {
    meta.SetComponent(key, component);
  }
  return registerTestPage(page);
}

export function registerDecoratedPage(page: ControllerClass): () => void {
  RegisterPage()(page);
  return () => {
    const { pageInfo } = GetMetadata(page, PageMetadata);
    if (pageInfo) pageInterfaceInternal.RegisterPage.unregister(pageInfo);
  };
}
