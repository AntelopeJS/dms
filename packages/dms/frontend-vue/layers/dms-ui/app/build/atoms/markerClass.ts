/** The class prefix naming the atom a Nuxt UI component drawn directly is the root of. */
export const ATOM_CLASS_PREFIX = "dms-atom--";

/** The class prefix naming that atom's variant: its colour and its fill. */
export const ATOM_VARIANT_CLASS_PREFIX = "dms-atom-variant--";

/** The class prefix naming that atom's colour, whatever its fill: what a setting for one colour role selects. */
export const ATOM_COLOR_CLASS_PREFIX = "dms-atom-color--";

/** The class of an icon-only instance, which keeps its square box. */
export const ATOM_SQUARE_CLASS = "dms-atom-square";

/** The class of a field with an icon at its start, whose start padding holds the icon. */
export const ATOM_LEADING_CLASS = "dms-atom-leading";

const MARKED_COLORS = [
  "primary",
  "secondary",
  "success",
  "info",
  "warning",
  "error",
  "neutral",
] as const;

type MarkerCompound = {
  readonly color?: string;
  readonly variant?: string;
  readonly square?: true;
  readonly leading?: true;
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
): MarkerCompound[] {
  return MARKED_COLORS.flatMap((color) =>
    fills.map((variant) => ({
      color,
      variant,
      class: { [slot]: `${ATOM_VARIANT_CLASS_PREFIX}${color}-${variant}` },
    })),
  );
}

/** The compound variants that name each colour of a Nuxt UI atom on `slot`: `dms-atom-color--primary`. */
export function colorMarkers(slot: string): MarkerCompound[] {
  return MARKED_COLORS.map((color) => ({
    color,
    class: { [slot]: `${ATOM_COLOR_CLASS_PREFIX}${color}` },
  }));
}

/** The compound variant that names an icon-only instance on `slot`. */
export function squareMarker(slot: string): MarkerCompound {
  return { square: true, class: { [slot]: ATOM_SQUARE_CLASS } };
}

/** The compound variant that names a field with a leading icon on `slot`. */
export function leadingMarker(slot: string): MarkerCompound {
  return { leading: true, class: { [slot]: ATOM_LEADING_CLASS } };
}
