import { describe, expect, it, vi } from "vitest";
import type { JsonValue } from "../layers/dms-core/app/types/json";
import {
  MOCKUP_SETTINGS_SLOT,
  mockupMenu,
} from "../layers/dms-layout/app/entries/components/layout/mockupMenu";
import {
  parsePreviewMessage,
  PREVIEW_CHANNEL,
} from "../layers/dms-ui/app/entries/utils/blockPreview";
import {
  parseMockupState,
  type MockupModule,
  type MockupPageState,
} from "../layers/dms-ui/app/entries/utils/mockup";
import { mockupNavigation } from "../layers/dms-ui/app/entries/utils/mockupFrame";
import {
  isAppPage,
  isSettingsPage,
  settingsNavigation,
} from "../layers/dms-ui/app/entries/utils/mockupModuleNavigation";
import { overviewSections } from "../layers/dms-ui/app/entries/utils/mockupOverviewSections";
import {
  customModule,
  installedModule,
} from "./helpers/mockup-module-fixtures";

const SAAS: MockupModule = installedModule({
  id: "saas",
  title: "SaaS",
  icon: "i-ph-buildings",
  package: "@antelopejs/dms-saas",
  settings: [
    {
      id: "settings.workspace.general",
      title: "General",
      icon: "i-ph-gear",
      kind: "page",
      category: "settings.workspace",
    },
    {
      id: "settings.workspace.billing",
      title: "Billing",
      icon: "i-ph-credit-card",
      kind: "page",
      category: "settings.workspace",
    },
  ],
});
const MAILING: MockupModule = installedModule({
  id: "mailing",
  title: "Mailing",
  icon: "i-ph-envelope",
  package: "@antelopejs/dms-mailing",
  settings: [
    {
      id: "settings.mailing.senders",
      title: "Senders",
      icon: "i-ph-at",
      kind: "page",
    },
  ],
});
const FLEET: MockupModule = customModule({
  id: "fleet",
  title: "Fleet",
  icon: "i-ph-truck",
});

type NavigationPage = Pick<
  MockupPageState,
  "id" | "title" | "icon" | "category" | "menu" | "parent" | "place"
>;

const HOME: NavigationPage = {
  id: "home",
  title: "Home",
  place: { kind: "app" },
};
const NOTIFICATIONS: NavigationPage = {
  id: "notifications",
  title: "Notifications",
  icon: "i-ph-bell",
  place: { kind: "settings" },
};
const BILLING_NOTES: NavigationPage = {
  id: "billing-notes",
  title: "Invoice notes",
  place: {
    kind: "extension",
    target: "settings.workspace.billing",
    menu: "settings",
  },
};
const MEMBERS_EXTRA: NavigationPage = {
  id: "members-extra",
  title: "Seat quota",
  place: {
    kind: "extension",
    target: "settings.workspace.members",
    menu: "settings",
  },
};
const WEBHOOK: NavigationPage = {
  id: "webhook",
  title: "Webhook",
  menu: false,
  parent: "notifications",
  place: { kind: "settings" },
};

const PAGES = [HOME, NOTIFICATIONS, BILLING_NOTES, MEMBERS_EXTRA, WEBHOOK];

describe("where the viewer lists a settings page", () => {
  it("is under Settings, and in no section of the app (fails when a settings page is listed among the app's pages, or an extension of Settings stops being listed)", () => {
    expect(isSettingsPage(NOTIFICATIONS)).toBe(true);
    expect(isSettingsPage(MEMBERS_EXTRA)).toBe(true);
    expect(isSettingsPage(HOME)).toBe(false);
    expect(isSettingsPage({ place: { kind: "module", module: "fleet" } })).toBe(
      false,
    );
    expect(isAppPage(NOTIFICATIONS)).toBe(false);
  });

  it("fills the sidebar's Settings group with the spec's settings pages and the pages extending a Settings page, in the spec's order, leaving a hidden page out (fails when the group lists the extensions alone)", () => {
    const navigation = mockupNavigation({
      title: "Shop",
      categories: [],
      pages: PAGES,
      active: "home",
      modules: [SAAS],
    });

    expect(navigation.settings).toEqual([
      { id: "notifications", label: "Notifications", icon: "i-ph-bell" },
      { id: "billing-notes", label: "Invoice notes", icon: undefined },
      { id: "members-extra", label: "Seat quota", icon: undefined },
    ]);
    expect(navigation.sections.flatMap((section) => section.items)).toEqual([
      { id: "home", label: "Home", icon: "i-ph-house-light" },
    ]);
  });

  it("lights the entry of the settings page on a sub-page it opens (fails when a detail page of a settings page lights nothing)", () => {
    const navigation = mockupNavigation({
      title: "Shop",
      categories: [],
      pages: PAGES,
      active: "webhook",
    });

    expect(navigation.active).toBe("notifications");
  });

  it("is a row of the menu's Settings group, active while its page is open, after the app's sections (fails when the menu draws the group from the extensions alone)", () => {
    const select = vi.fn<(id: string) => void>();
    const navigation = mockupNavigation({
      title: "Shop",
      categories: [],
      pages: PAGES,
      active: "notifications",
    });
    const { groups } = mockupMenu(navigation, {
      defaultSection: "Pages",
      settingsSection: "Settings",
      select,
    });

    const group = groups.at(-1);
    expect(group?.[0]).toMatchObject({
      label: "Settings",
      slot: MOCKUP_SETTINGS_SLOT,
    });
    expect(
      group
        ?.slice(1)
        .map((row) => [String(row["data-dms-preview-page"]), row.active]),
    ).toEqual([
      ["notifications", true],
      ["billing-notes", false],
      ["members-extra", false],
    ]);
    group?.[1]?.onSelect?.(new Event("select"));
    expect(select).toHaveBeenCalledWith("notifications");
  });

  it("is a row of the Overview's Settings section, after the modules' (fails when the Overview drops a settings page that extends nothing)", () => {
    const states = PAGES.map((page): MockupPageState => ({
      ...page,
      options: {},
      tree: [],
      paths: {},
    }));
    const sections = overviewSections([], [SAAS], states);

    expect(sections.at(-1)?.title).toEqual({ isSettings: true });
    expect(sections.at(-1)?.pages.map((page) => page.id)).toEqual([
      "notifications",
      "billing-notes",
      "members-extra",
      "webhook",
    ]);
  });
});

describe("the settings navigation beside a page in the settings layout", () => {
  const labels = (groups: ReturnType<typeof settingsNavigation>) =>
    groups.map((group) => [group.label, group.items.map((item) => item.id)]);

  it("has a group for each module that brings settings pages, then the Settings group of the spec's own, labelled with the dashboard's title key (fails when the host app's pages or the modules' are missing, or the group's label is a literal)", () => {
    const groups = settingsNavigation([SAAS, MAILING, FLEET], PAGES);

    expect(labels(groups)).toEqual([
      ["SaaS", ["settings.workspace.general", "billing-notes"]],
      ["Mailing", ["settings.mailing.senders"]],
      ["$page.settings.title", ["notifications", "members-extra"]],
    ]);
  });

  it("lets an extension stand in for the module entry it extends, under the page's id and the entry's own title and icon (fails when the entry is listed twice, or loses its title to the extension's)", () => {
    const [saas] = settingsNavigation([SAAS], PAGES);

    expect(saas?.items[1]).toEqual({
      id: "billing-notes",
      label: "Billing",
      icon: "i-ph-credit-card",
    });
    expect(
      settingsNavigation([SAAS], PAGES)
        .flatMap((group) => group.items)
        .filter((item) => item.label === "Invoice notes"),
    ).toEqual([]);
  });

  it("holds the settings extensions no module entry matches in the Settings group, with the spec's settings pages, in the spec's order (fails when an extension of a page the modules lack is dropped)", () => {
    const groups = settingsNavigation([], PAGES);

    expect(labels(groups)).toEqual([
      [
        "$page.settings.title",
        ["notifications", "billing-notes", "members-extra"],
      ],
    ]);
  });

  it("leaves out a group with no entry, so a mockup with no settings page and no module that brings some has none (fails when an empty group is drawn)", () => {
    expect(settingsNavigation([FLEET], [HOME])).toEqual([]);
    expect(settingsNavigation([], [HOME, WEBHOOK])).toEqual([]);
  });

  it("is carried by the navigation when it has an entry, and absent otherwise (fails when every render carries an empty navigation)", () => {
    const source = { title: "Shop", categories: [], active: "home" };

    expect(
      mockupNavigation({ ...source, pages: PAGES, modules: [SAAS] })
        .settingsNav,
    ).toHaveLength(2);
    expect(mockupNavigation({ ...source, pages: [HOME] })).not.toHaveProperty(
      "settingsNav",
    );
  });
});

describe("the settings navigation a render carries", () => {
  const render = (settingsNav: JsonValue) =>
    parsePreviewMessage({
      channel: PREVIEW_CHANNEL,
      type: "render",
      tree: [],
      navigation: { sections: [], settingsNav },
    });

  it("is read when each group has a label and entries (fails when the guard refuses what the viewer sends)", () => {
    expect(
      render([
        { label: "SaaS", items: [{ id: "a", label: "A", icon: "i-ph-gear" }] },
        { label: "$page.settings.title", items: [] },
      ]),
    ).toBeDefined();
  });

  it("is refused for a group without a label, with entries that are no entries, or a list that is no list (fails when the guard stops at the first level)", () => {
    expect(render([{ items: [] }])).toBeUndefined();
    expect(render([{ label: "SaaS" }])).toBeUndefined();
    expect(render([{ label: "SaaS", items: [{ id: "a" }] }])).toBeUndefined();
    expect(render([{ label: 3, items: [] }])).toBeUndefined();
    expect(render({ label: "SaaS", items: [] })).toBeUndefined();
  });
});

describe("the state of a page under Settings", () => {
  it("is read, as one of the places the server sends (fails when the state guard refuses the new place)", () => {
    const state = (place: JsonValue) => ({
      name: "shop",
      revision: 1,
      issues: [],
      pages: [
        {
          id: "notifications",
          title: "Notifications",
          place,
          options: {},
          tree: [],
          paths: {},
          links: [],
        },
      ],
    });

    expect(
      parseMockupState(state({ kind: "settings" }))?.pages[0]?.place,
    ).toEqual({ kind: "settings" });
    expect(parseMockupState(state({ kind: "elsewhere" }))).toBeUndefined();
  });
});
