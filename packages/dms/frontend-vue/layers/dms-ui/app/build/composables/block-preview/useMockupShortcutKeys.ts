import { useKeyboardPlatform } from "../../../composables/global/keyboardPlatform";
import { comboKeys } from "../../../components/flow-canvas/canvasKeys";
import {
  MOCKUP_SHORTCUTS,
  type MockupShortcutId,
} from "../../utils/mockupShortcuts";

/** The keys of the viewer's shortcuts as this keyboard prints them: ⌘ and ⌥ on macOS, Ctrl and Alt elsewhere. */
export interface MockupShortcutKeys {
  /** The keys of the combination shown for a shortcut, one badge each. */
  keysOf: (id: MockupShortcutId) => string[];
  /** The combination shown for a shortcut as one hint, as the dashboard's search button prints its own: "⌘K" or "Ctrl K". */
  hintOf: (id: MockupShortcutId) => string;
  /** The keys of every combination that fires a shortcut. */
  combosOf: (id: MockupShortcutId) => string[][];
}

/** Reads the shortcuts table with the labels of the keyboard in use. */
export function useMockupShortcutKeys(): MockupShortcutKeys {
  const { keyLabel, formatShortcut } = useKeyboardPlatform();

  function combosOf(id: MockupShortcutId): string[][] {
    return MOCKUP_SHORTCUTS[id].combos.map((combo) =>
      comboKeys(combo).map(keyLabel),
    );
  }

  function hintOf(id: MockupShortcutId): string {
    const [combo] = MOCKUP_SHORTCUTS[id].combos;
    return combo ? formatShortcut(comboKeys(combo)) : "";
  }

  return { keysOf: (id) => combosOf(id)[0] ?? [], hintOf, combosOf };
}
