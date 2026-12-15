import type { OpResult } from "@antelopejs/interface-dms-builder";
import {
  DEFAULT_DESIGN_SYSTEM,
  type DesignSystemName,
} from "../implementations/dms-builder/engine/design-systems";

/** Why a listed design system cannot be deleted. */
export type DesignSystemRefusal =
  | { reason: "default" }
  | { reason: "platform" }
  | { reason: "used"; mockups: string[] };

/**
 * What stops the listed system `system` from being deleted, checked in this
 * order: it is `default`, it is the platform system, a mockup in `users`
 * names it. Undefined when nothing does.
 */
export function deletionRefusal(
  system: { name: DesignSystemName; platform: boolean },
  users: readonly string[],
): DesignSystemRefusal | undefined {
  if (system.name === DEFAULT_DESIGN_SYSTEM) return { reason: "default" };
  if (system.platform) return { reason: "platform" };
  if (users.length > 0) return { reason: "used", mockups: [...users] };
  return undefined;
}

/** The failed result a route answers for `refusal`. */
export function refusalResult(refusal: DesignSystemRefusal): OpResult<never> {
  return refusal.reason === "used"
    ? {
        ok: false,
        error: { code: "referential_integrity", blockedBy: refusal.mockups },
      }
    : {
        ok: false,
        error: { code: "unsupported", detail: refusal.reason },
      };
}
