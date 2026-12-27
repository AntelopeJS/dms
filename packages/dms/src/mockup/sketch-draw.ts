import { checkSketch, type SketchScope, type SketchSource } from "./sketch";
import { userText } from "./warning-text";

/**
 * The sketch the viewer draws for `source`, a sketch the spec holds at
 * `pointer` and `noun` names: markup or CSS the sketch check refuses is listed
 * at its field of `scope.issues` and the sketch emitted empty, so none of it
 * reaches the frame.
 */
export function drawSketch(
  source: SketchSource,
  pointer: string,
  noun: string,
  scope: SketchScope,
): SketchSource {
  const { html, css } = source;
  const checked = checkSketch(css === undefined ? { html } : { html, css }, {
    pageLink: (id) => scope.links(id, `${pointer}/html`),
  });
  if (checked.ok) {
    scope.drawn(checked.sketch, `${pointer}/html`, `${pointer}/css`);
    return checked.sketch;
  }
  for (const { field, what } of checked.refusals) {
    scope.issues.push({
      path: `${pointer}/${field}`,
      message: `a ${noun} is static HTML and CSS, so it may not hold ${what}`,
      ...userText(
        `${noun.charAt(0).toUpperCase()}${noun.slice(1)} holds forbidden markup`,
        "Keep it to static HTML and CSS",
      ),
    });
  }
  return { html: "" };
}
