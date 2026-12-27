import { ref, type ComputedRef, type Ref, type ShallowRef } from "vue";
import { isString } from "../../../../../dms-core/app/utils/type-check";
import type {
  PreviewBlockRect,
  PreviewFont,
  PreviewOpenMessage,
  PreviewRect,
  PreviewText,
} from "../../utils/blockPreviewMessages";
import { specPointerFor, type MockupPageState } from "../../utils/mockup";
import type { MockupEdit } from "../../utils/mockupEdit";
import { nodeAt } from "../../utils/mockupSpec";
import type { MockupSpecEditor } from "./useMockupSpec";

interface InlineTextCore {
  options: {
    editor: Pick<MockupSpecEditor, "isPending">;
    /** The open page as compiled: its layout paths. */
    page: ComputedRef<MockupPageState | undefined>;
    /** Brings the inspector into view, and is true when it was out of view, which lays the page out again. */
    onOpen?: () => boolean;
  };
  spec: MockupSpecEditor["spec"];
  selection: Ref<string | undefined>;
  edit: (next: MockupEdit) => void;
}

/** A text of a block being edited in place, and the option it is. */
export interface MockupInlineText {
  pointer: string;
  key: string;
  value: string;
  rect: PreviewRect;
  font: PreviewFont;
}

/** A text double-clicked as the inspector came into view, edited once the page reports its layout: the block's path, and where the block was. */
interface WaitingText {
  pointer: string;
  path: string;
  text: PreviewText;
  block: PreviewRect | undefined;
}

/**
 * A text of a block double-clicked on the page, edited in place, and its
 * commit as the option's new value. A text that several options of the block
 * hold is not edited in place: the page does not tell which one it drew.
 */
export function useInlineText(
  core: InlineTextCore,
  rects: ShallowRef<PreviewBlockRect[]>,
) {
  const { options, spec, selection, edit } = core;
  const text = ref<MockupInlineText>();
  let waiting: WaitingText | undefined;

  const rectOf = (path: string) =>
    rects.value.find((block) => block.path === path)?.rect;

  function startText(
    pointer: string,
    found: PreviewText,
    shift = { x: 0, y: 0 },
  ): void {
    const node = spec.value ? nodeAt(spec.value, pointer) : undefined;
    const wanted = found.value.trim();
    const [key, ...others] = Object.entries(node?.options ?? {})
      .filter(([, value]) => isString(value) && value.trim() === wanted)
      .map(([name]) => name);
    if (key === undefined || others.length > 0) return;
    const { rect } = found;
    text.value = {
      pointer,
      key,
      value: found.value,
      rect: { ...rect, x: rect.x + shift.x, y: rect.y + shift.y },
      font: found.font,
    };
  }

  function openBlock(message: PreviewOpenMessage): boolean {
    waiting = undefined;
    if (options.editor.isPending.value) return false;
    const page = options.page.value;
    const pointer = page ? specPointerFor(page, message.path) : undefined;
    if (!pointer) return false;
    selection.value = pointer;
    const isLaidOut = options.onOpen?.() ?? false;
    if (!message.text) return false;
    if (!isLaidOut) {
      startText(pointer, message.text);
      return false;
    }
    const { path } = message;
    waiting = { pointer, path, text: message.text, block: rectOf(path) };
    return true;
  }

  function laidOut(): void {
    const current = waiting;
    waiting = undefined;
    const now = current && rectOf(current.path);
    if (!current || !now || selection.value !== current.pointer) return;
    const before = current.block ?? now;
    startText(current.pointer, current.text, {
      x: now.x - before.x,
      y: now.y - before.y,
    });
  }

  function commitText(value: string): void {
    const current = text.value;
    text.value = undefined;
    if (!current || value === current.value) return;
    edit({
      kind: "setText",
      pointer: current.pointer,
      key: current.key,
      value,
    });
  }

  return { text, openBlock, laidOut, commitText };
}
