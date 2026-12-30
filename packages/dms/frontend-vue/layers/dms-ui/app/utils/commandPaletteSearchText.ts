import type {
  CommandPaletteGroup,
  CommandPaletteItem,
  DashboardSearchProps,
} from "@nuxt/ui";

/**
 * Item field the palette search indexes but never renders. Sources set it to
 * make an entry reachable through text that has no place on the item itself —
 * a page description, alternate wordings — while `label` and `suffix` keep
 * driving what the user sees.
 */
export const COMMAND_PALETTE_SEARCH_TEXT_KEY = "searchText";

const SEARCH_TEXT_WEIGHT = 0.3;

/**
 * Fuse configuration handed to `UDashboardSearch`, merged by `defu` into the
 * component's own defaults. That merge concatenates `keys`, so listing the
 * built-in `label` and `suffix` here would index them twice: only the extra key
 * belongs in this list. Its low weight keeps a page matched on its search text
 * alone behind pages whose title or breadcrumb matches.
 */
export const COMMAND_PALETTE_FUSE_OPTIONS: DashboardSearchProps["fuse"] = {
  fuseOptions: {
    keys: [
      { name: COMMAND_PALETTE_SEARCH_TEXT_KEY, weight: SEARCH_TEXT_WEIGHT },
    ],
  },
};

interface CommandPaletteSearchMatch {
  key?: string;
}

function isSearchTextMatch(match: CommandPaletteSearchMatch): boolean {
  return match.key === COMMAND_PALETTE_SEARCH_TEXT_KEY;
}

function withoutSearchTextMatches(
  item: CommandPaletteItem,
): CommandPaletteItem {
  if (!Array.isArray(item.matches)) return item;
  if (!item.matches.some(isSearchTextMatch)) {
    return item;
  }

  return {
    ...item,
    matches: item.matches.filter(
      (match: CommandPaletteSearchMatch) => !isSearchTextMatch(match),
    ),
  };
}

/**
 * Drops {@link COMMAND_PALETTE_SEARCH_TEXT_KEY} matches from a group's items
 * before the palette renders them. Nuxt UI displays the first match whose key
 * is not the label as the item suffix, so a hit on the hidden search text would
 * replace the breadcrumb with an excerpt of that text.
 */
export function hideSearchTextMatches(
  group: CommandPaletteGroup,
): CommandPaletteGroup {
  const { postFilter } = group;

  return {
    ...group,
    postFilter: (searchTerm, items) =>
      (postFilter?.(searchTerm, items) ?? items).map(withoutSearchTextMatches),
  };
}
