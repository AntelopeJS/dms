import type { ComponentInfoSerialized } from "../../component";
import { HasPermission } from "../../permissions";
import {
  isNull,
  isObject,
  isPlainObject,
  isString,
} from "../../utils/internal/type-check";
import type { WatchAction } from "../../watch-actions";

type GatedWatch = Pick<WatchAction, "requirePermission">;

const isList = (value: unknown): value is unknown[] => Array.isArray(value);

const isGatedWatch = (value: unknown): value is GatedWatch =>
  isObject(value) &&
  !isNull(value) &&
  (!("requirePermission" in value) ||
    value.requirePermission === undefined ||
    isString(value.requirePermission));

/** Whether `value` or anything nested in it carries `watchActions`. */
function holdsWatchActions(value: ComponentInfoSerialized["options"]): boolean {
  if (Array.isArray(value)) return value.some(holdsWatchActions);
  return (
    isPlainObject(value) &&
    ("watchActions" in value || Object.values(value).some(holdsWatchActions))
  );
}

/**
 * The watch actions the caller may run: one gated by `requirePermission` is
 * kept only when the caller holds that permission as everywhere else (an
 * owner's `*` and the permission's ancestors included).
 *
 * Checked on the component's own options and on every component embedded in
 * them: a host serializes what it opens (a table view's forms in a drawer or a
 * modal, a dialog's content) into its options with `serializeSync()`, so those
 * are not nodes of the page's tree. `watchActions` is the transport key the
 * builder alone fills (it strips one a caller passes), so any object holding
 * it is a component's options. A value with no gated watch keeps its identity.
 * A watch the walker cannot read (not an object, or a `requirePermission` that
 * is no string) is withheld, since no permission could grant it.
 */
async function filterRequiredPermissionWatches(
  value: ComponentInfoSerialized["options"],
  permissions: Set<string>,
): Promise<ComponentInfoSerialized["options"]> {
  if (Array.isArray(value)) {
    const items = await Promise.all(
      value.map((item) => filterRequiredPermissionWatches(item, permissions)),
    );
    return items.every((item, index) => item === value[index]) ? value : items;
  }
  if (!isPlainObject(value)) return value;
  const entries = await Promise.all(
    Object.entries(value).map(
      async ([key, item]) =>
        [
          key,
          await filterRequiredPermissionWatches(item, permissions),
        ] as const,
    ),
  );
  const changed = entries.some(([key, item]) => item !== value[key]);
  const next = changed ? Object.fromEntries(entries) : value;
  const watches = next.watchActions;
  if (!isList(watches)) return next;
  const granted = await Promise.all(
    watches.map(
      async (watch) =>
        isGatedWatch(watch) &&
        (!watch.requirePermission ||
          (await HasPermission(permissions, watch.requirePermission))),
    ),
  );
  if (granted.every(Boolean)) return next;
  return {
    ...next,
    watchActions: watches.filter((_, index) => granted[index]),
  };
}

/**
 * `value`, a component's options or a whole component, with the watch actions
 * the caller may run: its own and those of the components in it
 * (`filterRequiredPermissionWatches`).
 *
 * @internal
 */
export async function withPermittedWatches(
  value: ComponentInfoSerialized["options"],
  permissions: Set<string>,
): Promise<ComponentInfoSerialized["options"]> {
  return holdsWatchActions(value)
    ? filterRequiredPermissionWatches(value, permissions)
    : value;
}
