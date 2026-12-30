import type { PreviewNavigation } from "../../layers/dms-ui/app/entries/utils/blockPreview";

/** Builds a preview navigation with empty sections and `extra` fields. */
export function navigationOf(
  extra: Partial<PreviewNavigation>,
): PreviewNavigation {
  return { sections: [], ...extra };
}

export const INBOX = {
  id: "inbox",
  icon: "i-ph-tray",
  label: "Inbox",
  page: "inbox-page",
  badge: 3,
};

export const HELP = {
  id: "help",
  icon: "i-ph-question",
  label: "Help",
  popover: { html: "<p>Help sketch</p>", height: 120 },
};

export const SYNC = {
  id: "sync",
  icon: "i-ph-arrows-clockwise",
  label: "Sync status",
  html: "<p>Sync card</p>",
  height: 120,
  badge: "dot" as const,
};

export const NOTES = {
  id: "notes",
  icon: "i-ph-note",
  label: "Notes",
  html: "<p>Notes card</p>",
  height: 120,
  popover: { html: "<p>Notes popover</p>", height: 200 },
};
