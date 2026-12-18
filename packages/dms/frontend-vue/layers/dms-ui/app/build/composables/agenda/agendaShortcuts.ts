import { computed, type Ref } from "vue";
import { useActiveElement } from "@vueuse/core";
import type { AgendaViewType } from "../../../types/full-agenda.generated";
import type { ShortcutMetadata } from "../../../types/shortcuts";
import type { AgendaOccurrence, ResolvedAgendaView } from "./agendaModel";

/** The attribute marking an agenda's root: a shortcut is the agenda's the focus is in. */
export const AGENDA_ROOT_ATTRIBUTE = "data-dms-agenda";
const ROOT_SELECTOR = `[${AGENDA_ROOT_ATTRIBUTE}]`;
const CHIP_ATTRIBUTE = "data-agenda-occurrence";
const EDITABLE_SELECTOR =
  "input, textarea, select, [contenteditable=''], [contenteditable='true'], [role='textbox'], [role='combobox'], [role='listbox'], [role='menu'], [role='dialog'], [role='radiogroup'], [role='radio'], [role='tablist'], [role='tab'], [role='gridcell'], [role='slider'], [role='spinbutton']";

/** The views the letters switch to. */
const AGENDA_VIEW_KEYS = {
  m: "month",
  w: "week",
  d: "day",
  l: "list",
  y: "year",
} as const satisfies Record<string, AgendaViewType>;

const AGENDA_COMPONENT = "$dms.components.agenda";
const KEY_PREFIX = "$dms.shortcuts.agenda";

/** What the Settings > Shortcuts page lists for an agenda. */
export const AGENDA_SHORTCUTS_METADATA: ShortcutMetadata[] = [
  {
    key: ["t"],
    descriptionKey: `${KEY_PREFIX}.t.description`,
    component: AGENDA_COMPONENT,
  },
  {
    key: ["←"],
    descriptionKey: `${KEY_PREFIX}.previous.description`,
    component: AGENDA_COMPONENT,
  },
  {
    key: ["→"],
    descriptionKey: `${KEY_PREFIX}.next.description`,
    component: AGENDA_COMPONENT,
  },
  ...Object.keys(AGENDA_VIEW_KEYS).map((letter) => ({
    key: [letter],
    descriptionKey: `${KEY_PREFIX}.${letter}.description`,
    component: AGENDA_COMPONENT,
  })),
  {
    key: ["n"],
    descriptionKey: `${KEY_PREFIX}.n.description`,
    component: AGENDA_COMPONENT,
    condition: { descriptionKey: `${KEY_PREFIX}.n.condition` },
  },
  {
    key: ["$keyboard.delete"],
    descriptionKey: `${KEY_PREFIX}.delete.description`,
    component: AGENDA_COMPONENT,
    condition: { descriptionKey: `${KEY_PREFIX}.delete.condition` },
  },
  {
    key: ["$keyboard.meta", "s"],
    descriptionKey: `${KEY_PREFIX}.meta_s.description`,
    component: AGENDA_COMPONENT,
    condition: { descriptionKey: `${KEY_PREFIX}.meta_s.condition` },
  },
  {
    key: ["$keyboard.shift", "$keyboard.letter_placeholder"],
    descriptionKey: `${KEY_PREFIX}.shift_letter.description`,
    component: AGENDA_COMPONENT,
    condition: { descriptionKey: `${KEY_PREFIX}.shift_letter.condition` },
  },
];

/** What the shortcuts act on. */
export interface AgendaShortcutTargets {
  root: Ref<HTMLElement | null>;
  views: () => ResolvedAgendaView[];
  occurrences: () => AgendaOccurrence[];
  focusedKey: Ref<string | null>;
  goToday: () => void;
  go: (step: 1 | -1) => void;
  setView: (id: string) => void;
  createNew: () => void;
  /** Asks first, then deletes. */
  remove: (occurrence: AgendaOccurrence) => void;
  /** The agenda keeps its edits until the user saves (`staged`): Ctrl+S is its own then. */
  isStaged: () => boolean;
  /** Saves the edits a `staged` agenda keeps. */
  save: () => void;
  /** The lower-case letters that event actions set as their `shortcut`. */
  shortcutLetters: () => string[];
  /** Runs, on an event, the first action of the letter that is offered on it, as a click on its button does. */
  runShortcut: (letter: string, occurrence: AgendaOccurrence) => void;
}

/**
 * Whether the agenda `root` owns the keys while `active` has the focus: the
 * focus is inside it, or on the page itself (no field, no other agenda) and
 * it is the page's only agenda. A widget of its own (a field, a menu, a radio
 * group) keeps its keys.
 */
function ownsAgendaKey(
  root: Element | null | undefined,
  active: Element | null | undefined,
): boolean {
  if (typeof document === "undefined" || !root) return false;
  if (active?.closest(EDITABLE_SELECTOR)) return false;
  const owner = active?.closest(ROOT_SELECTOR);
  if (owner) return owner === root;
  if (active && active !== document.body) return false;
  return document.querySelectorAll(ROOT_SELECTOR).length === 1;
}

function chipKeyOf(
  root: Element | null | undefined,
  element: Element | null | undefined,
): string | null {
  const chip = element?.closest(`[${CHIP_ATTRIBUTE}]`);
  if (!chip || !root?.contains(chip)) return null;
  return chip.getAttribute(CHIP_ATTRIBUTE);
}

function stepChip(
  root: HTMLElement | null,
  from: Element | null,
  step: 1 | -1,
): string | null {
  if (!root) return null;
  const chips = [...root.querySelectorAll<HTMLElement>(`[${CHIP_ATTRIBUTE}]`)];
  const current = from?.closest(`[${CHIP_ATTRIBUTE}]`);
  const index = chips.findIndex((chip) => chip === current);
  const next = chips[Math.min(Math.max(index + step, 0), chips.length - 1)];
  if (!next) return null;
  next.focus();
  return next.getAttribute(CHIP_ATTRIBUTE);
}

/**
 * The agenda's keyboard, on the shared shortcut layer: T today, ← → the
 * period (or the focus among events once one has it), M W D L the views, N a
 * new event, Delete removes the focused event after a question, Shift with
 * the `shortcut` letter of an event action runs it on the focused event, and
 * Ctrl+S saves the edits a `staged` agenda keeps, wherever the focus is. The
 * other keys are the agenda's while an event of it has the focus, or the focus
 * is elsewhere in it or on the page (see {@link ownsAgendaKey}); Shift and a
 * letter only while an event has the focus.
 */
export function useAgendaShortcuts(targets: AgendaShortcutTargets): void {
  const active = useActiveElement();
  const isOwner = computed(
    () =>
      chipKeyOf(targets.root.value, active.value) !== null ||
      ownsAgendaKey(targets.root.value, active.value),
  );

  function step(direction: 1 | -1): void {
    const chip = chipKeyOf(targets.root.value, active.value);
    if (chip === null) {
      targets.go(direction);
      return;
    }
    targets.focusedKey.value =
      stepChip(targets.root.value, active.value ?? null, direction) ?? chip;
  }

  function removeFocused(): void {
    const key = chipKeyOf(targets.root.value, active.value);
    const occurrence = targets.occurrences().find((item) => item.key === key);
    if (occurrence?.canDelete) targets.remove(occurrence);
  }

  function runActionOf(letter: string): void {
    const key = chipKeyOf(targets.root.value, active.value);
    const occurrence = targets.occurrences().find((item) => item.key === key);
    if (occurrence) targets.runShortcut(letter, occurrence);
  }

  function actionShortcuts(): Record<string, () => void> {
    if (chipKeyOf(targets.root.value, active.value) === null) return {};
    return Object.fromEntries(
      targets
        .shortcutLetters()
        .map((letter) => [`shift_${letter}`, () => runActionOf(letter)]),
    );
  }

  function switchView(type: AgendaViewType): void {
    const views = targets.views();
    const view =
      views.find((entry) => entry.id === type) ??
      views.find((entry) => entry.type === type);
    if (view) targets.setView(view.id);
  }

  defineShortcuts(
    computed(() =>
      targets.isStaged()
        ? { meta_s: { usingInput: true, handler: targets.save } }
        : {},
    ),
  );

  defineShortcuts(
    computed(() => {
      if (!isOwner.value) return {};
      return {
        t: targets.goToday,
        n: targets.createNew,
        arrowleft: () => step(-1),
        arrowright: () => step(1),
        delete: removeFocused,
        backspace: removeFocused,
        ...Object.fromEntries(
          Object.entries(AGENDA_VIEW_KEYS).map(([letter, type]) => [
            letter,
            () => switchView(type),
          ]),
        ),
        ...actionShortcuts(),
      };
    }),
  );
}
