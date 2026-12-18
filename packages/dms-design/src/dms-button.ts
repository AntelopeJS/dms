import type { ChoiceFormulas, ChoiceVariables } from "./choices";

type ButtonChoices = ChoiceFormulas["button"];

const GRADIENT_IMAGE = "linear-gradient(135deg, var(--dms-accent-gradient))";

/**
 * The shadow every boxed button draws, the design system's flat control
 * shadow: none by default, a hard offset in a brutalist one.
 */
const FLAT = "var(--dms-control-shadow-flat)";

const fill = (image: string, shadow: string): ChoiceVariables => ({
  "--dms-accent-fill-image": image,
  "--dms-accent-fill-shadow": shadow,
});

/**
 * The variables of the `button` atom's `primaryFill` choice, the fill of the
 * primary solid button: `solid` is today's look, the flat accent fill under
 * the design system's flat control shadow; `gradient` draws the accent
 * gradient over it, in the direction of 135 degrees; `glow` draws the same
 * gradient and adds the accent glow to that shadow. The shadow variable holds
 * the whole list, since a button has one `box-shadow` and a second class that
 * set it would replace the first.
 */
export const BUTTON_CHOICES: ButtonChoices = {
  primaryFill: {
    solid: fill("none", FLAT),
    gradient: fill(GRADIENT_IMAGE, FLAT),
    glow: fill(GRADIENT_IMAGE, `${FLAT}, var(--dms-glow-accent)`),
  },
};
