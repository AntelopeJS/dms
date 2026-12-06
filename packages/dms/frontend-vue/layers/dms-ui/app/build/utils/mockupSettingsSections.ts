/** The sections of the settings navigation a spec page can name in `settings`, mirroring the backend's table, in the order the navigation lists them. */
export const MOCKUP_SETTINGS_SECTIONS = ["account", "workspace"] as const;

export type MockupSettingsSection = (typeof MOCKUP_SETTINGS_SECTIONS)[number];

/** The real category a section is filed under: its id (also its path segment) and its display name, as the dashboard registers them. */
export interface MockupSettingsSectionCategory {
  id: string;
  displayName: string;
}

export const MOCKUP_SETTINGS_SECTION_CATEGORIES: Readonly<
  Record<MockupSettingsSection, MockupSettingsSectionCategory>
> = {
  account: { id: "user", displayName: "$page.settings.shell.account" },
  workspace: {
    id: "workspace",
    displayName: "$page.settings.shell.workspace",
  },
};

/** Whether `value` names a section of the settings. */
export function isMockupSettingsSection(
  value: unknown,
): value is MockupSettingsSection {
  const sections: readonly unknown[] = MOCKUP_SETTINGS_SECTIONS;
  return sections.includes(value);
}
