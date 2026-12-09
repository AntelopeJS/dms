import { useResizeObserver } from "@vueuse/core";
import { ref, watch, type Ref } from "vue";
import type { DesignRole } from "../../utils/designSystem";
import { rectIn } from "./componentsReach";
import type { DesignCanvas } from "./useDesignCanvas";
import type { HealthFocus } from "./useDesignHealth";

/**
 * The board of the Design system canvas, in the world: its layout size is the
 * canvas's one frame, measured again as it changes and kept while the mode is
 * hidden; and a "Go to" of the Health panel moves the camera to the role
 * card it names once the board is drawn and the canvas has a size, the least
 * that shows the card, measured in the world's own pixels.
 */
export function useDesignBoardFrame(options: {
  canvas: DesignCanvas;
  /** The element the board is drawn in, placed at the world's origin. */
  frame: Readonly<Ref<HTMLElement | null>>;
  focus: Readonly<Ref<HealthFocus | undefined>>;
}): void {
  const { canvas, frame } = options;

  function measure(): void {
    const element = frame.value;
    if (!element) {
      canvas.place(undefined);
      return;
    }
    if (element.offsetWidth === 0) return;
    canvas.place({ width: element.offsetWidth, height: element.offsetHeight });
  }

  useResizeObserver(frame, measure);
  watch(frame, measure, { flush: "post", immediate: true });

  const owed = ref<DesignRole>();
  watch(
    options.focus,
    (focus) => {
      if (focus?.role) owed.value = focus.role;
    },
    { immediate: true },
  );
  watch(
    [owed, canvas.frames, canvas.hasSize],
    () => {
      const board = frame.value;
      if (!owed.value || !board || !canvas.hasSize.value) return;
      const card = board.querySelector<HTMLElement>(
        `[data-dms-design-role-card="${owed.value}"]`,
      );
      if (!card) return;
      canvas.revealRect(rectIn(card, board));
      owed.value = undefined;
    },
    { flush: "post", immediate: true },
  );
}
