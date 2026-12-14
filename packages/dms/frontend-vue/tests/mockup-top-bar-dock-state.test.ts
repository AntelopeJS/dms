import { describe, expect, it } from "vitest";
import {
  isPreviewNavigation,
  type PreviewNavigation,
} from "../layers/dms-ui/app/entries/utils/blockPreview";
import { parseMockupState } from "../layers/dms-ui/app/entries/utils/mockup";
import { mockupNavigation } from "../layers/dms-ui/app/entries/utils/mockupFrame";

function navigationOf(extra: Partial<PreviewNavigation>): PreviewNavigation {
  return { sections: [], ...extra };
}

const INBOX = {
  id: "inbox",
  icon: "i-ph-tray",
  label: "Inbox",
  page: "inbox-page",
  badge: 3,
};

const HELP = {
  id: "help",
  icon: "i-ph-question",
  label: "Help",
  popover: { html: "<p>Help sketch</p>", height: 120 },
};

const SYNC = {
  id: "sync",
  icon: "i-ph-arrows-clockwise",
  label: "Sync status",
  html: "<p>Sync card</p>",
  height: 120,
  badge: "dot" as const,
};

const NOTES = {
  id: "notes",
  icon: "i-ph-note",
  label: "Notes",
  html: "<p>Notes card</p>",
  height: 120,
  popover: { html: "<p>Notes popover</p>", height: 200 },
};

describe("what a mockup's state carries into the frame", () => {
  const MINIMAL = { name: "shop", revision: 1, pages: [], issues: [] };

  it("keeps a well-formed top bar and dock in the state and refuses a malformed one (fails when the guard checks only the lists, not each entry)", () => {
    const topBar = { actions: [INBOX, HELP] };
    const dock = { widgets: [SYNC, NOTES] };

    expect(parseMockupState({ ...MINIMAL, topBar, dock })).toMatchObject({
      topBar,
      dock,
    });
    expect(
      parseMockupState({
        ...MINIMAL,
        topBar: { actions: [{ ...INBOX, badge: 0 }] },
      }),
    ).toBeUndefined();
    expect(
      parseMockupState({
        ...MINIMAL,
        dock: { widgets: [{ ...SYNC, badge: 3 }] },
      }),
    ).toBeUndefined();
    expect(
      parseMockupState({
        ...MINIMAL,
        dock: { widgets: [{ ...NOTES, html: undefined }] },
      }),
    ).toBeUndefined();
  });

  it("carries the actions and the chips into the navigation, each absent when empty (fails when an empty list reaches the frame, or a field is dropped on the way)", () => {
    const source = {
      title: "Shop",
      categories: [],
      pages: [],
      active: undefined,
    };

    expect(
      mockupNavigation({
        ...source,
        topBarActions: [INBOX, HELP],
        dockWidgets: [SYNC, NOTES],
      }),
    ).toMatchObject({
      topBarActions: [
        { id: "inbox", page: "inbox-page", badge: 3 },
        { id: "help", popover: { html: "<p>Help sketch</p>", height: 120 } },
      ],
      dockWidgets: [
        { id: "sync", html: "<p>Sync card</p>", badge: "dot" },
        { id: "notes", popover: { html: "<p>Notes popover</p>", height: 200 } },
      ],
    });
    const empty = mockupNavigation({
      ...source,
      topBarActions: [],
      dockWidgets: [],
    });
    expect("topBarActions" in empty).toBe(false);
    expect("dockWidgets" in empty).toBe(false);
  });
});

describe("the navigation a render may carry", () => {
  const valid = navigationOf({
    topBarActions: [INBOX, HELP],
    dockWidgets: [SYNC, NOTES],
  });

  it("accepts every well-formed action and widget (fails when the guard refuses the new fields)", () => {
    expect(isPreviewNavigation(valid)).toBe(true);
  });

  it.each([
    ["a dock widget badge of 3", { dockWidgets: [{ ...SYNC, badge: 3 }] }],
    [
      "an action popover without a height",
      { topBarActions: [{ ...HELP, popover: { html: "<p>x</p>" } }] },
    ],
    [
      "a dock popover without a height",
      { dockWidgets: [{ ...NOTES, popover: { html: "<p>x</p>" } }] },
    ],
    ["an action badge of 0", { topBarActions: [{ ...INBOX, badge: 0 }] }],
    ["an action badge of 1.5", { topBarActions: [{ ...INBOX, badge: 1.5 }] }],
    ["an action without an icon", { topBarActions: [{ ...INBOX, icon: 7 }] }],
    ["a dock widget without markup", { dockWidgets: [{ ...SYNC, html: 7 }] }],
    ["a list that is not one", { topBarActions: "inbox" }],
  ])(
    "refuses %s (fails when only the list, not each nested entry, is checked)",
    (_name, patch) => {
      expect(isPreviewNavigation({ ...valid, ...patch })).toBe(false);
    },
  );
});
