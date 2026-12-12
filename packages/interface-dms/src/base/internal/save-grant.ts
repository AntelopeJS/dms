import { HasPermission } from "../../permissions";

/** @internal */
export const BLOCK_EDIT_ACTION = "edit";

/** @internal */
export async function withholdSaveUrlWithoutEdit<
  Served extends { saveUrl?: string },
>(
  permissions: Set<string>,
  served: Served,
  permissionId: string,
): Promise<Served | Omit<Served, "saveUrl">> {
  const mayEdit = await HasPermission(
    permissions,
    `${permissionId}.${BLOCK_EDIT_ACTION}`,
  );
  if (mayEdit) return served;
  const { saveUrl: _withheld, ...readOnly } = served;
  return readOnly;
}
