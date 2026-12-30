import { vi } from "vitest";
import { isFunction } from "../../layers/dms-core/app/utils/type-check";

const DESKTOP_QUERY = "(min-width: 1024px)";

/**
 * Stubs `matchMedia` for the side-panel desktop breakpoint (`(min-width: 1024px)`).
 * Accepts a boolean or getter so a test may flip between desktop and mobile viewports.
 */
export function stubDesktop(isDesktop: boolean | (() => boolean) = true): void {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches:
      query === DESKTOP_QUERY &&
      (isFunction(isDesktop) ? isDesktop() : isDesktop),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

/** A media query that matches, or not, for good. */
export class FixedMediaQuery extends EventTarget implements MediaQueryList {
  onchange = null;

  constructor(
    readonly media: string,
    readonly matches: boolean,
  ) {
    super();
  }

  addListener = () => undefined;
  removeListener = () => undefined;
}
