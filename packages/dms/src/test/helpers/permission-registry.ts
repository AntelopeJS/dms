import { ImplementInterface } from "@antelopejs/interface-core";
import * as permissionsInterface from "@antelopejs/interface-dms/permissions";
import * as permissionsImpl from "../../implementations/dms/permissions";

type PermissionEntry = Parameters<
  typeof permissionsInterface.RegisterPermission
>[1] & { id: string };

export function registerPermissionsInSuite(
  permissions: readonly PermissionEntry[],
): void {
  before(() => {
    ImplementInterface(permissionsInterface, permissionsImpl);
    for (const permission of permissions) {
      permissionsInterface.RegisterPermission(permission.id, permission);
    }
  });

  after(() => {
    for (const { id } of permissions) {
      permissionsInterface.UnregisterPermission(id);
    }
  });
}
