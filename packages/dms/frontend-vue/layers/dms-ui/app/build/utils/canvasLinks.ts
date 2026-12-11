/**
 * How a link of a mockup canvas is drawn: `rest` while nothing is selected,
 * `lit` when it touches the selection, `faded` when another node is selected.
 */
export type MockupLinkState = "rest" | "lit" | "faded";

/** The `marker-end` of a link in `state`, for the heads `MockupLinkHeads` draws with `id`. */
export const linkHead = (id: string, state: MockupLinkState) =>
  `url(#${id}-${state === "lit" ? "lit" : "rest"})`;
