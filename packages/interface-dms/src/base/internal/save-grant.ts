import { HasPermission } from "../../permissions";

/**
 * The id of the action that lets a caller edit a block that writes through
 * its `saveUrl`.
 *
 * @internal
 */
export const BLOCK_EDIT_ACTION = "edit";

/**
 * Serves a block's options as they are to a caller holding `<block>.edit`,
 * and without `saveUrl` to any other caller, which makes the block read-only
 * for it.
 *
 * @internal
 */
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
