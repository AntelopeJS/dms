import type { ChoiceFormulas, ChoiceVariables } from "./choices";

type ButtonChoices = ChoiceFormulas["button"];

const GRADIENT_IMAGE = "linear-gradient(135deg, var(--dms-accent-gradient))";

const FLAT = "var(--dms-control-shadow-flat)";

const VEIL =
  "color-mix(in oklab, var(--color-on-media-overlay) 18%, transparent)";
const VEILED_IMAGE = `linear-gradient(${VEIL}, ${VEIL}), var(--dms-accent-fill-image)`;

const fill = (
  image: string,
  hoverImage: string,
  shadow: string,
): ChoiceVariables => ({
  "--dms-accent-fill-image": image,
  "--dms-accent-fill-hover-image": hoverImage,
  "--dms-accent-fill-shadow": shadow,
});

/**
 * The variables of the `button` atom's `primaryFill` choice, the fill of the
 * primary solid button: `solid` is today's look, the flat accent fill under
 * the design system's flat control shadow; `gradient` draws the accent
 * gradient over it; `glow` draws the same gradient and adds the accent glow
 * to that shadow.
 */
export const BUTTON_CHOICES: ButtonChoices = {
  primaryFill: {
    solid: fill("none", "var(--dms-accent-fill-image)", FLAT),
    gradient: fill(GRADIENT_IMAGE, VEILED_IMAGE, FLAT),
    glow: fill(GRADIENT_IMAGE, VEILED_IMAGE, `${FLAT}, var(--dms-glow-accent)`),
  },
};
