import { computed, ref, type ComputedRef, type Ref } from "vue";

/** The tools a left click on a canvas uses: Select picks and edits, Hand drags the view. */
export type CanvasToolName = "pointer" | "hand";

/** The tool of a canvas, which its toolbar shows and its input handler reads. */
export interface CanvasTool {
  tool: Ref<CanvasToolName>;
  /** Whether Space is held, which turns the Hand on for that time. */
  isSpaceHeld: Ref<boolean>;
  /** Whether a left drag pans: the Hand is chosen, or Space is held. */
  isHand: ComputedRef<boolean>;
  choose: (next: CanvasToolName) => void;
}

/** One canvas's tool: Select until the Hand is chosen, and the Hand while Space is held. */
export function useCanvasTool(): CanvasTool {
  const tool = ref<CanvasToolName>("pointer");
  const isSpaceHeld = ref(false);
  return {
    tool,
    isSpaceHeld,
    isHand: computed(() => tool.value === "hand" || isSpaceHeld.value),
    choose: (next) => {
      tool.value = next;
    },
  };
}
