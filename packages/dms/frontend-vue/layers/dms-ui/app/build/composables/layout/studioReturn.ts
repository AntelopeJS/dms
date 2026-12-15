import { isStudioPath } from "../../utils/mockupLinks";

const STUDIO_RETURN_KEY = "dms:studio-return";
const APP_HOME = "/";

/**
 * Where the Studio's "Back to app" leads: the page of the app the user came
 * from when they entered the Studio, else the app's home. It lives in the DMS
 * state, so every page of the Studio reads what the navigation into it set.
 *
 * @internal
 */
export function useStudioReturn() {
  return useDmsState<string>(STUDIO_RETURN_KEY, () => APP_HOME);
}

/**
 * Records `from` as the page "Back to app" returns to when a navigation enters
 * the Studio, from a page outside it. A navigation between the pages of the
 * Studio, or one that stays outside, leaves what was recorded.
 *
 * @internal
 */
export function recordStudioEntry(
  to: { path: string },
  from: { path: string; fullPath: string },
): void {
  if (isStudioPath(to.path) && !isStudioPath(from.path)) {
    useStudioReturn().value = from.fullPath;
  }
}
