import type { ChoiceFormulas, ChoiceVariables } from "./choices";

type CanvasChoices = ChoiceFormulas["canvas"];

const layer = (value: string): ChoiceVariables => ({
  "--dms-canvas-layer": value,
});

/**
 * The variables of the `canvas` atom's choices: the one image the canvas, the
 * ground behind the dashboard's pages, draws over its colour. The first value
 * is today's look, the page's glow, `none` in light and a primary glow in
 * dark. Each value is at most two layers, built from `--dms-canvas-glow`,
 * `--dms-canvas-gradient-1` and `--dms-canvas-gradient-2`, the stop lists a
 * `gradient` token pins.
 */
export const CANVAS_CHOICES: CanvasChoices = {
  backdrop: {
    glow: layer("var(--dms-canvas-glow)"),
    none: layer("none"),
    wash: layer("linear-gradient(to bottom, var(--dms-canvas-gradient-1))"),
    aurora: layer(
      "radial-gradient(60% 60% at 0% 0%, var(--dms-canvas-gradient-1)), radial-gradient(60% 60% at 100% 100%, var(--dms-canvas-gradient-2))",
    ),
  },
};
