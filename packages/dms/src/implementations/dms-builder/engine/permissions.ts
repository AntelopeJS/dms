import { GetPermissions, type PermissionTree } from "@antelopejs/interface-dms";

/** How long the DMS is waited on before the tree is answered undefined. */
const WAIT_MS = 3000;

/**
 * The permission tree the DMS has registered, or undefined when it does not
 * answer in time: an interface nobody implements queues the call for good.
 */
export async function readPermissionTree(): Promise<
  Record<string, PermissionTree> | undefined
> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<undefined>((resolve) => {
    timer = setTimeout(() => resolve(undefined), WAIT_MS);
    timer.unref?.();
  });
  try {
    return await Promise.race([GetPermissions(), late]);
  } finally {
    clearTimeout(timer);
  }
}
