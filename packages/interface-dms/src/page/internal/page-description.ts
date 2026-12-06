import { Logging } from "@antelopejs/interface-core/logging";
import type { PageInfo } from "../types";

/**
 * Whether a page listed in the menu has no description: unset or blank. A
 * hidden page (sign-in, onboarding, a detail page) is not listed, so it is
 * exempt.
 *
 * @internal
 */
export function lacksListedDescription(
  pageInfo: Pick<PageInfo, "hidden" | "description">,
): boolean {
  return !pageInfo.hidden && !pageInfo.description?.trim();
}

/**
 * Warns that a page listed in the menu has no description. A warning, never
 * an error: a page without one still registers.
 *
 * @internal
 */
export function warnIfPageLacksDescription(
  pageInfo: Pick<PageInfo, "hidden" | "description" | "fullId" | "displayName">,
): void {
  if (!lacksListedDescription(pageInfo)) return;
  Logging.Warn(
    `[DMS] Page "${pageInfo.fullId}" (${pageInfo.displayName}) has no description: give it one sentence on what it holds`,
  );
}
