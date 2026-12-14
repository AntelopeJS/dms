import type { MockupIssue } from "./model";
import { checkSketch, type SketchDrawn, type SketchSource } from "./sketch";
import { userText } from "./warning-text";

/**
 * The sketch the viewer draws for `source`, a sketch the spec holds at
 * `pointer` and `noun` names: markup or CSS the sketch check refuses is listed
 * at its field and the sketch emitted empty, so none of it reaches the frame.
 * `read` reads the sketch drawn.
 */
export function drawSketch(
  source: SketchSource,
  pointer: string,
  noun: string,
  issues: MockupIssue[],
  read: SketchDrawn,
): SketchSource {
  const { html, css } = source;
  const checked = checkSketch(css === undefined ? { html } : { html, css });
  if (checked.ok) {
    read(checked.sketch, `${pointer}/html`, `${pointer}/css`);
    return checked.sketch;
  }
  for (const { field, what } of checked.refusals) {
    issues.push({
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
