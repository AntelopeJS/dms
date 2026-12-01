// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { computed, h } from "vue";
import { previewSettingsNav } from "../layers/dms-layout/app/entries/composables/settings/useSettingsNavigation";
import SettingsShell from "../layers/dms-layout/app/entries/components/pages/settings/shell/SettingsShell";
import type { PreviewNavigation } from "../layers/dms-ui/app/entries/utils/blockPreview";
import {
  mountInPreview,
  NAVIGATION,
  previewHost,
  setUpPreview,
  tearDownPreview,
} from "./helpers/preview-layout-runtime";

beforeEach(setUpPreview);
afterEach(tearDownPreview);

const MOCKUP_SETTINGS: PreviewNavigation = {
  ...NAVIGATION,
  active: "billing-notes",
  settingsNav: [
    {
      label: "SaaS",
      items: [
        {
          id: "settings.workspace.general",
          label: "General",
          icon: "i-ph-gear",
        },
        { id: "billing-notes", label: "Billing", icon: "i-ph-credit-card" },
      ],
    },
    {
      label: "$page.settings.title",
      items: [{ id: "notifications", label: "Notifications" }],
    },
  ],
};

describe("the settings navigation a mockup preview takes from its navigation", () => {
  it("is the host app's own for a preview with no navigation, and the mockup's alone for one that has a navigation, even without a settings entry (fails when a mockup with no settings page lists the settings of the app that serves it)", () => {
    expect(previewSettingsNav(undefined)).toBeUndefined();
    expect(previewSettingsNav(NAVIGATION)).toEqual({
      groups: [],
      active: NAVIGATION.active,
    });
  });

  it("makes a page of each entry under its own id, the group's label kept as it is, an entry with no icon given the settings icon and a path under /settings (fails when an entry is keyed by its path, or the label is resolved before the navigation draws it)", () => {
    const nav = previewSettingsNav(MOCKUP_SETTINGS);

    expect(nav?.active).toBe("billing-notes");
    expect(
      nav?.groups.map((group) => [
        group.label,
        group.pages.map((page) => [
          page.fullId,
          page.label,
          page.icon,
          page.to,
        ]),
      ]),
    ).toEqual([
      [
        "SaaS",
        [
          [
            "settings.workspace.general",
            "General",
            "i-ph-gear",
            "/settings/workspace/general",
          ],
          [
            "billing-notes",
            "Billing",
            "i-ph-credit-card",
            "/settings/billing-notes",
          ],
        ],
      ],
      [
        "$page.settings.title",
        [
          [
            "notifications",
            "Notifications",
            "i-ph-gear-six",
            "/settings/notifications",
          ],
        ],
      ],
    ]);
  });
});

describe("the settings shell given the groups of a mockup", () => {
  const hostTreeReads = vi.fn();
  const groups = () => previewSettingsNav(MOCKUP_SETTINGS)?.groups;

  function mountShell(props: {
    groups?: NonNullable<ReturnType<typeof groups>>;
    active?: string;
  }): void {
    hostTreeReads.mockClear();
    vi.stubGlobal("useDmsRoute", () => ({ path: "/block-preview", query: {} }));
    vi.stubGlobal("useSiteLayout", () => ({
      siteLayoutTree: computed(() => {
        hostTreeReads();
        return { fullId: "", children: {}, childrenOrders: [] };
      }),
    }));
    mountInPreview(() => h(SettingsShell, { nav: "inert", ...props }));
  }

  const groupLabels = () =>
    [...previewHost().querySelectorAll("nav > div > span")].map(
      (label) => label.textContent,
    );
  const entries = () =>
    [...previewHost().querySelectorAll("nav > div > *:not(span)")].map(
      (entry) => entry.textContent,
    );

  it("lists the groups it is given in place of the host app's, and never reads the host's pages (fails when the preview shows the settings of the app that serves it)", () => {
    mountShell({ groups: groups(), active: "billing-notes" });

    expect(groupLabels()).toEqual(["SaaS", "$page.settings.title"]);
    expect(entries()).toEqual(["General", "Billing", "Notifications"]);
    expect(hostTreeReads).not.toHaveBeenCalled();
  });

  it("marks the entry of the page that is open, and no other, whatever the route's path says (fails when the active entry is picked from the route's path or the first entry is always lit)", () => {
    mountShell({ groups: groups(), active: "billing-notes" });

    const current = [
      ...previewHost().querySelectorAll("[aria-current=page]"),
    ].map((entry) => entry.textContent);
    expect(current).toEqual(["Billing"]);
    expect(previewHost().querySelector("nav")?.hasAttribute("inert")).toBe(
      true,
    );
  });

  it("marks none when the open page is no entry of the navigation, a page of the app (fails when an unknown active id lights the nearest entry)", () => {
    mountShell({ groups: groups(), active: "home" });

    expect(previewHost().querySelectorAll("[aria-current=page]")).toHaveLength(
      0,
    );
  });

  it("lists no host page for a mockup with no group, only the link to all settings (fails when an empty list falls back to the host's pages)", () => {
    mountShell({ groups: [] });

    expect(groupLabels()).toEqual([]);
    expect(entries()).toEqual([]);
    expect(hostTreeReads).not.toHaveBeenCalled();
  });

  it("keeps the host's pages when it is given no groups, as the live settings page does", () => {
    mountShell({});

    expect(hostTreeReads).toHaveBeenCalled();
  });
});
