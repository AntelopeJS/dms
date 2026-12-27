import type { MockupPageState, MockupState } from "./mockup";
import {
  modulePageStates,
  SETTINGS_ROOT_PAGE_ID,
  settingsPageStates,
} from "./mockupSettings";
import { type ProcessI18n, withDisplayTitles } from "./mockupTitles";
import { SETTINGS_ROOT_ID } from "./settingsGroups";

/** The ids the viewer gives the pages the spec's pages extend: an extension stands for its target, so the target is not drawn beside it. */
function extendedIds(pages: readonly MockupPageState[]): Set<string> {
  return new Set(
    pages.flatMap(({ place }) => {
      if (place.kind !== "extension") return [];
      const { target } = place;
      return [target === SETTINGS_ROOT_ID ? SETTINGS_ROOT_PAGE_ID : target];
    }),
  );
}

/** The pages the installed modules own, without one whose id `drawn` already has or one a page of `drawn` extends. */
function newModulePages(
  state: MockupState | undefined,
  drawn: readonly MockupPageState[],
): MockupPageState[] {
  const taken = new Set(drawn.map((page) => page.id));
  const extended = extendedIds(drawn);
  return modulePageStates(state?.modules, state?.modulePages).filter(
    (page) => !taken.has(page.id) && !extended.has(page.id),
  );
}

/**
 * The pages the viewer draws of `state`, in its order: the spec's pages, then
 * the settings pages and the module pages that none of them extends, each with
 * its title as {@link withDisplayTitles} gives it. The sidebar lists them all.
 */
export function drawnPagesOf(
  state: MockupState | undefined,
  processI18n: ProcessI18n,
): MockupPageState[] {
  const specPages = state?.pages ?? [];
  const extended = extendedIds(specPages);
  const drawn = [
    ...specPages,
    ...settingsPageStates(state?.settings).filter(
      (page) => !extended.has(page.id),
    ),
  ];
  return withDisplayTitles(
    [...drawn, ...newModulePages(state, drawn)],
    processI18n,
  );
}
