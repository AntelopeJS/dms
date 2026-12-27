import { debt, haloStepOf } from "./debt.mjs";
import { partsOf } from "./class-tokens.mjs";
import { classSubject } from "./subjects.mjs";
import { HALO_STEPS } from "./vocabulary.mjs";

/**
 * @typedef {import("./debt.mjs").Debt} Debt
 * @typedef {import("./subjects.mjs").ClassParts} ClassParts
 */

const RING_WIDTH = /^ring-(?:(\d+)|\[(\d+(?:\.\d+)?)px\])$/;
const TRANSLUCENT_RING =
  /^ring-(?!offset-)(?!\d+\/)(?!\[\d+(?:\.\d+)?px\]\/)\S+\/(?!100$)\S+$/;

/**
 * @param {string} utility
 * @returns {number | undefined} The width in pixels of a ring width class such as `ring-3` or `ring-[3px]`.
 */
function ringWidthOf(utility) {
  const width = RING_WIDTH.exec(utility);
  return width ? Number(width[1] ?? width[2]) : undefined;
}

/**
 * A ring of a halo step's width or more, in a translucent colour, with no
 * offset and not inset, draws a halo: the classes of one string that write it, each
 * reported on its width class.
 *
 * @param {readonly string[]} tokens The classes of one string, in order.
 * @returns {{ index: number, found: Debt }[]} The debt of each width class, by its index in `tokens`.
 */
export function ringHaloDebts(tokens) {
  const read = tokens.map((token) => ({ token, parts: partsOf(token) }));
  if (read.some(({ parts }) => /^ring-(?:offset-|inset$)/.test(parts.utility)))
    return [];
  const variants = (/** @type {ClassParts} */ parts) =>
    parts.prefix.replace(/!$/, "");
  const colours = read.filter(({ parts }) =>
    TRANSLUCENT_RING.test(parts.utility),
  );
  return read.flatMap(({ token, parts }, index) => {
    const width = ringWidthOf(parts.utility);
    if (width === undefined || width < HALO_STEPS[0].width) return [];
    const colour = colours.find(
      (candidate) =>
        !variants(candidate.parts) ||
        !variants(parts) ||
        variants(candidate.parts) === variants(parts),
    );
    if (!colour) return [];
    const subject = classSubject(token, parts);
    const step = haloStepOf(width);
    return [
      {
        index,
        found: debt(
          "no-raw-shadow",
          `Use ${subject.haloStep(step)} instead of '${token}' with '${colour.token}': ${subject.haloStepReason(step)}.`,
        ),
      },
    ];
  });
}
