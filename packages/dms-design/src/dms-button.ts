import type { ChoiceFormulas, ChoiceVariables } from "./choices";

type ButtonChoices = ChoiceFormulas["button"];

const GRADIENT_IMAGE = "linear-gradient(135deg, var(--dms-accent-gradient))";

/**
 * The shadow every boxed button draws, the design system's flat control
 * shadow: none by default, a hard offset in a brutalist one.
 */
const FLAT = "var(--dms-control-shadow-flat)";

/**
 * A light veil, a layer of one translucent white. The gradient hides the
 * button's fill colour, so the pointer lightens the image itself with this
 * layer over it, as `--dms-accent-fill-hover` lightens the flat fill.
 */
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
 * gradient over it, in the direction of 135 degrees; `glow` draws the same
 * gradient and adds the accent glow to that shadow. The shadow variable holds
 * the whole list, since a button has one `box-shadow` and a second class that
 * set it would replace the first. The hover image is the image the pointer
 * shows: the image again for `solid`, which has no layer to lighten, and the
 * gradient under a light veil for the others.
 */
export const BUTTON_CHOICES: ButtonChoices = {
  primaryFill: {
    solid: fill("none", "var(--dms-accent-fill-image)", FLAT),
    gradient: fill(GRADIENT_IMAGE, VEILED_IMAGE, FLAT),
    glow: fill(GRADIENT_IMAGE, VEILED_IMAGE, `${FLAT}, var(--dms-glow-accent)`),
  },
};
