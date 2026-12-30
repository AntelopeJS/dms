import type { OpResult } from "@antelopejs/interface-dms-builder";
import {
  DEFAULT_DESIGN_SYSTEM,
  type DesignSystemName,
} from "../implementations/dms-builder/engine/design-systems";

/**
 * The failed result stopping the listed system `system` from being deleted,
 * checked in this order: it is `default`, it is the platform system, a mockup
 * in `users` names it. Undefined when nothing does.
 */
export function deletionRefusal(
  system: { name: DesignSystemName; platform: boolean },
  users: readonly string[],
): OpResult<never> | undefined {
  if (system.name === DEFAULT_DESIGN_SYSTEM) {
    return { ok: false, error: { code: "unsupported", detail: "default" } };
  }
  if (system.platform) {
    return { ok: false, error: { code: "unsupported", detail: "platform" } };
  }
  if (users.length > 0) {
    return {
      ok: false,
      error: { code: "referential_integrity", blockedBy: [...users] },
    };
  }
  return undefined;
}
