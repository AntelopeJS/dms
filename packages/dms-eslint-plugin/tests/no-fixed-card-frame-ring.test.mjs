import dms from "../src/index.mjs";
import { fixed } from "./helpers/fixes.mjs";
import { passes, vue } from "./helpers.mjs";

const rule = dms.rules["no-fixed-card-frame"];
const RING = "ring-(length:--dms-card-border-width)";
const WIDTH_REASON =
  "a card takes its border width from --dms-card-border-width, which the design's surface atom sets";
const RADIUS_REASON =
  "a card takes its corner radius from --dms-radius-card, which the design themes";
const CARD_MARKS = "bg-(--dms-surface-card) border-default";

/**
 * @param {string} token
 * @param {string} [prefix]
 * @returns {string} The message of a fixed ring width class.
 */
const ring = (token, prefix = "") =>
  `Use ${prefix}${RING} instead of '${token}': ${WIDTH_REASON}.`;

vue.run("no-fixed-card-frame on a ring", rule, {
  valid: [
    passes(
      "a ring under a variant is a focus or a hover state, and a colour, an inset or an offset is no width; a rule that read every ring class reports the focus ring of an interactive card",
      `<div class="dms-card focus-visible:ring-2 hover:ring ring-inset ring-default ring-accented ring-offset-2 ring-(--ui-primary) ring-[var(--x)] ${RING}" />`,
    ),
    passes(
      "a ring that draws a halo on a card is the halo rule's, in a class list and in an @apply; a frame rule that takes it for the border has its fix turn the halo into a frame",
      `<div class="dms-card ring-3 ring-primary/15" />`,
    ),
    {
      name: "the same halo in an @apply",
      filename: "Card.vue",
      code: "<template><p /></template>\n<style>\n.a { @apply dms-card ring-3 ring-primary/15; }\n</style>\n",
    },
  ],
  invalid: [
    fixed(
      "the ring a Nuxt UI card draws its frame with is the card's border width; a rule that read only border classes leaves the ring of the card and the empty state at one pixel under a thick surface border",
      `<div class="${CARD_MARKS} ring ring-2 ring-[3px] !ring" />`,
      [ring("ring"), ring("ring-2"), ring("ring-[3px]"), ring("!ring", "!")],
      `<div class="${CARD_MARKS} ${RING} ${RING} ${RING} !${RING}" />`,
    ),
    fixed(
      "a ring that reads the card's border width marks a card; a mark reader that read only border classes misses the radius of a toast",
      '<div class="ring-(length:--dms-card-border-width) bg-default rounded-md" />',
      [
        `Use rounded-(--dms-radius-card) instead of 'rounded-md': ${RADIUS_REASON}.`,
      ],
      `<div class="${RING} bg-default rounded-(--dms-radius-card)" />`,
    ),
  ],
});
