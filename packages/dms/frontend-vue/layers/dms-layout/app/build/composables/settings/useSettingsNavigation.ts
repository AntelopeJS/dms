import type { PreviewNavigation } from "#dms-ui/app/entries/utils/blockPreview";
import { mockupPageHref } from "#dms-ui/app/entries/utils/mockupLinks";
import {
  buildSettingsGroups,
  DEFAULT_SETTINGS_ICON,
  SETTINGS_ROOT_ID,
  type SettingsNavGroup,
  type SettingsNavPage,
} from "#dms-ui/app/entries/utils/settingsGroups";

export {
  buildSettingsGroups,
  SETTINGS_ROOT_ID,
  type SettingsNavGroup,
  type SettingsNavPage,
};

/** The settings navigation a mockup preview draws: the groups, and the `fullId` of the page that is open. */
export interface PreviewSettingsNav {
  groups: SettingsNavGroup[];
  active?: string;
}

/**
 * The settings navigation of a mockup's `navigation`, in place of the host
 * app's: each group an entry the navigation carries, a page under its id,
 * which is the one marked as the current page, and a link to that page of the
 * viewer, which the preview hands to the viewer to open. None without a
 * navigation, so a preview that has none draws the host's. A navigation with
 * no group has an empty one, so the host's pages are never drawn for a mockup.
 */
export function previewSettingsNav(
  navigation: PreviewNavigation | undefined,
): PreviewSettingsNav | undefined {
  if (!navigation) return undefined;
  const groups = (navigation.settingsNav ?? []).map(
    (group, index): SettingsNavGroup => ({
      id: `preview-${index}`,
      label: group.label,
      pages: group.items.map((item) => ({
        fullId: item.id,
        label: item.label,
        description: "",
        icon: item.icon ?? DEFAULT_SETTINGS_ICON,
        to: mockupPageHref(item.id),
      })),
    }),
  );
  return { groups, active: navigation.active };
}

/**
 * The settings pages the current user can open, grouped the way the settings
 * navigation shows them.
 */
export const useSettingsNavigation = () => {
  const siteLayout = useSiteLayout();

  const groups = computed<SettingsNavGroup[]>(() => {
    const root = siteLayout.siteLayoutTree.value?.children[SETTINGS_ROOT_ID];
    return root ? buildSettingsGroups(root) : [];
  });

  return { groups };
};

/**
 * The nav path the current route stands under: the longest one it equals or
 * lies below, so a page nested under another (pending invitations under
 * Members) is the only one marked active there.
 */
export function findActiveSettingsPath(
  path: string,
  paths: readonly string[],
): string | undefined {
  let active: string | undefined;
  for (const candidate of paths) {
    const matches = path === candidate || path.startsWith(`${candidate}/`);
    if (matches && candidate.length > (active?.length ?? -1)) {
      active = candidate;
    }
  }
  return active;
}
