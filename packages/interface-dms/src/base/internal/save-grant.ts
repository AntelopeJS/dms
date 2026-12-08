import { HasPermission } from "../../permissions";

/**
 * The id of the action that lets a caller edit a block. A block holding it
 * is served its `saveUrl`.
 *
 * @internal
 */
export const BLOCK_EDIT_ACTION = "edit";

/**
 * The one place that decides who is served a block's `saveUrl`: a caller
 * holding `<block>.edit` is served the options as they are, any other caller
 * is served them without `saveUrl`.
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
