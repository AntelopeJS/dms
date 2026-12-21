import type { CalendarViewType } from "../../../types/calendar.generated";
import type { ShortcutMetadata } from "../../../types/shortcuts";

/** The views the letters switch to. */
export const CALENDAR_VIEW_KEYS = {
  m: "month",
  w: "week",
  d: "day",
  l: "list",
  y: "year",
} as const satisfies Record<string, CalendarViewType>;

const CALENDAR_COMPONENT = "$dms.components.calendar";
const KEY_PREFIX = "$dms.shortcuts.calendar";

/** What the Settings > Shortcuts page lists for a calendar. */
export const CALENDAR_SHORTCUTS_METADATA: ShortcutMetadata[] = [
  {
    key: ["t"],
    descriptionKey: `${KEY_PREFIX}.t.description`,
    component: CALENDAR_COMPONENT,
  },
  {
    key: ["←"],
    descriptionKey: `${KEY_PREFIX}.previous.description`,
    component: CALENDAR_COMPONENT,
  },
  {
    key: ["→"],
    descriptionKey: `${KEY_PREFIX}.next.description`,
    component: CALENDAR_COMPONENT,
  },
  ...Object.keys(CALENDAR_VIEW_KEYS).map((letter) => ({
    key: [letter],
    descriptionKey: `${KEY_PREFIX}.${letter}.description`,
    component: CALENDAR_COMPONENT,
  })),
  {
    key: ["n"],
    descriptionKey: `${KEY_PREFIX}.n.description`,
    component: CALENDAR_COMPONENT,
    condition: { descriptionKey: `${KEY_PREFIX}.n.condition` },
  },
  {
    key: ["$keyboard.delete"],
    descriptionKey: `${KEY_PREFIX}.delete.description`,
    component: CALENDAR_COMPONENT,
    condition: { descriptionKey: `${KEY_PREFIX}.delete.condition` },
  },
  {
    key: ["$keyboard.meta", "s"],
    descriptionKey: `${KEY_PREFIX}.meta_s.description`,
    component: CALENDAR_COMPONENT,
    condition: { descriptionKey: `${KEY_PREFIX}.meta_s.condition` },
  },
  {
    key: ["$keyboard.shift", "$keyboard.letter_placeholder"],
    descriptionKey: `${KEY_PREFIX}.shift_letter.description`,
    component: CALENDAR_COMPONENT,
    condition: { descriptionKey: `${KEY_PREFIX}.shift_letter.condition` },
  },
];
