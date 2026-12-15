import type { BlockSampleChild } from "../block-registry";

/** The size a sample gives a `Placeholder`: a CSS length each, such as `72px`. */
interface PlaceholderSize {
  height?: string;
  width?: string;
}

/**
 * A `Placeholder` child of a layout block's sample: a grey, labelled box of an
 * explicit size, so the gaps, columns and alignment of its parent show.
 *
 * @internal
 */
export function placeholderSample(
  label: string,
  size: PlaceholderSize = {},
): BlockSampleChild {
  return { type: "Placeholder", options: { label, ...size } };
}
