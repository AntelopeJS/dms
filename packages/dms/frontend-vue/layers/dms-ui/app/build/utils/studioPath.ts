/** The Studio's list of the project's mockups; every page of the Studio is under it. */
export const STUDIO_PATH = "/studio";

/** Whether `path` is a page of the Studio: the list, the New mockup page or a mockup's viewer. */
export function isStudioPath(path: string): boolean {
  return path === STUDIO_PATH || path.startsWith(`${STUDIO_PATH}/`);
}
