/**
 * The shadows the DMS default adds to Tailwind's own scale, as the suffix of
 * their class: `halo-sm` for `shadow-halo-sm`. Tailwind's merge reads an
 * unknown `shadow-<name>` as a shadow color, so it keeps it beside a shadow
 * step and drops it for another color. Listing them under the `shadow` group
 * makes the last shadow of an element win, whichever it is.
 */
export const DMS_SHADOWS = [
  "halo-sm",
  "halo",
  "halo-lg",
  "halo-xl",
  "glow",
  "edge",
  "edge-end",
] as const;
