/**
 * The sections of the settings navigation a spec page can name in `settings`,
 * in the order the navigation lists them. `settings: true` names none: the
 * page is filed directly under `settingsCategory`.
 */
export const SETTINGS_SECTIONS = ["account", "workspace"] as const;

export type MockupSettingsSection = (typeof SETTINGS_SECTIONS)[number];

/**
 * The id of the real category each section is filed under: `account` is
 * `accountSettingsCategory`, `workspace` is `workspaceSettingsCategory`.
 */
export const SETTINGS_SECTION_CATEGORIES: Readonly<
  Record<MockupSettingsSection, string>
> = {
  account: "user",
  workspace: "workspace",
};

/** The id the settings root carries in every full id. */
const SETTINGS_ROOT_ID = "settings";

/** The value of a spec page's `settings`: `true`, or the section it is filed in. */
export type MockupSettingsValue = true | MockupSettingsSection;

/** The section a `settings` value names; none for `true`. */
export function settingsSectionOf(
  settings: MockupSettingsValue,
): MockupSettingsSection | undefined {
  return settings === true ? undefined : settings;
}

/** The section a settings page's full id files it in, `settings.<category>.<page>`; none directly under the root. */
export function settingsSectionOfId(
  fullId: string,
): MockupSettingsSection | undefined {
  return SETTINGS_SECTIONS.find((section) =>
    fullId.startsWith(settingsFullId(section, "")),
  );
}

/** The full id the build gives the settings page `id` of a `settings` value: `settings.<id>`, or `settings.<category>.<id>` under a section. */
export function settingsFullId(
  settings: MockupSettingsValue,
  id: string,
): string {
  const section = settingsSectionOf(settings);
  return section === undefined
    ? `${SETTINGS_ROOT_ID}.${id}`
    : `${SETTINGS_ROOT_ID}.${SETTINGS_SECTION_CATEGORIES[section]}.${id}`;
}
