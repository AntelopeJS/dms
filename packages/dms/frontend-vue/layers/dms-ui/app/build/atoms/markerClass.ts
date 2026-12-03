/** The class prefix naming the atom a Nuxt UI component drawn directly is the root of. */
export const ATOM_CLASS_PREFIX = "dms-atom--";

/** The class prefix naming that atom's variant: its colour and its fill. */
export const ATOM_VARIANT_CLASS_PREFIX = "dms-atom-variant--";

const MARKED_COLORS = [
  "primary",
  "secondary",
  "success",
  "info",
  "warning",
  "error",
  "neutral",
] as const;

type VariantMarker = {
  readonly color: string;
  readonly variant: string;
  readonly class: Readonly<Record<string, string>>;
};

/**
 * The marker of a Nuxt UI atom on its root slot, which its theme adds to
 * every instance, since a component drawn directly carries no attribute of
 * the DMS: the editor finds it by `closest()` as it finds a DMS atom.
 */
export function atomClassOf(atom: string): string {
  return `${ATOM_CLASS_PREFIX}${atom}`;
}

/** The compound variants that name each colour and fill of a Nuxt UI atom on `slot`: `dms-atom-variant--primary-solid`. */
export function variantMarkers(
  slot: string,
  fills: readonly string[],
): VariantMarker[] {
  return MARKED_COLORS.flatMap((color) =>
    fills.map((variant) => ({
      color,
      variant,
      class: { [slot]: `${ATOM_VARIANT_CLASS_PREFIX}${color}-${variant}` },
    })),
  );
}
