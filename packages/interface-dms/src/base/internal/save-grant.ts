import { HasPermission } from "../../permissions";

/** @internal */
export const BLOCK_EDIT_ACTION = "edit";

function holdsEditAction(
  permissions: Set<string>,
  permissionId: string,
): Promise<boolean> {
  return HasPermission(permissions, `${permissionId}.${BLOCK_EDIT_ACTION}`);
}

/** @internal */
export async function withholdSaveUrlWithoutEdit<
  Served extends { saveUrl?: string },
>(
  permissions: Set<string>,
  served: Served,
  permissionId: string,
): Promise<Served | Omit<Served, "saveUrl">> {
  if (await holdsEditAction(permissions, permissionId)) return served;
  const { saveUrl: _withheld, ...readOnly } = served;
  return readOnly;
}

/**
 * The options of a block that keeps its save route in `source.saveUrl`, served
 * without it to a caller who lacks the block's `edit` action.
 *
 * @internal
 */
export async function withholdNestedSaveUrlWithoutEdit<
  Served extends { source?: { saveUrl?: string } },
>(
  permissions: Set<string>,
  served: Served,
  permissionId: string,
): Promise<Served> {
  if (!served.source || (await holdsEditAction(permissions, permissionId))) {
    return served;
  }
  const { saveUrl: _withheld, ...readOnlySource } = served.source;
  return { ...served, source: readOnlySource };
}
