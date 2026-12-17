import type { ChoiceFormulas, ChoiceVariables } from "./choices";

type ButtonChoices = ChoiceFormulas["button"];

const GRADIENT_IMAGE = "linear-gradient(135deg, var(--dms-accent-gradient))";

/**
 * No shadow, written as a shadow: Tailwind composes shadows into one list, so
 * `none` would cancel the others of the button.
 */
const NO_GLOW = "0 0 #0000";

const fill = (image: string, glow: string): ChoiceVariables => ({
  "--dms-accent-fill-image": image,
  "--dms-accent-fill-glow": glow,
});

/**
 * The variables of the `button` atom's `primaryFill` choice, the fill of the
 * primary solid button: `solid` is today's look, the flat accent fill and no
 * glow; `gradient` draws the accent gradient over it, in the direction of 135
 * degrees; `glow` draws the same gradient with the accent glow around it.
 */
export const BUTTON_CHOICES: ButtonChoices = {
  primaryFill: {
    solid: fill("none", NO_GLOW),
    gradient: fill(GRADIENT_IMAGE, NO_GLOW),
    glow: fill(GRADIENT_IMAGE, "var(--dms-glow-accent)"),
  },
};
