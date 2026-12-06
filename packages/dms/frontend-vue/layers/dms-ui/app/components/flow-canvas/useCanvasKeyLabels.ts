import { useKeyboardPlatform } from "../../composables/global/keyboardPlatform";
import { CANVAS_KEYS, comboKeys, type CanvasKeyId } from "./canvasKeys";

/** The keys of the canvas shortcuts as this keyboard prints them: ⌘ and ⌥ on macOS, Ctrl and Alt elsewhere. */
export interface CanvasKeyLabels {
  /** The keys of the combination shown for a shortcut, one badge each. */
  keysOf: (id: CanvasKeyId) => string[];
}

/** Reads {@link CANVAS_KEYS} with the labels of the keyboard in use. */
export function useCanvasKeyLabels(): CanvasKeyLabels {
  const { keyLabel } = useKeyboardPlatform();
  return {
    keysOf: (id) => comboKeys(CANVAS_KEYS[id][0]).map(keyLabel),
  };
}
