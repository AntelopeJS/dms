import {
  DESIGN_API,
  type DesignPaletteTokens,
  type DesignRole,
  parsePalette,
} from "../../utils/designSystem";
import type { DesignChange } from "../../utils/designSystemEdits";

type AuthFetch = ReturnType<typeof useAuthFetch>["$authFetch"];

/** How the palette route makes a palette from a colour: as is, as the secondary a seed derives, or as a neutral, its chroma capped. */
type PaletteDerive = "secondary" | "neutral";

async function paletteOf(
  authFetch: AuthFetch,
  hex: string,
  derive?: PaletteDerive,
): Promise<DesignPaletteTokens | undefined> {
  return parsePalette(
    await authFetch(`${DESIGN_API}/palette`, {
      method: "POST",
      body: { color: hex, derive },
    }).catch(() => undefined),
  );
}

/** The change that makes the own palette of `role` from `hex`, a neutral's chroma capped; throws when the dev server makes no palette of it. */
export async function roleColorChange(
  authFetch: AuthFetch,
  role: DesignRole,
  hex: string,
): Promise<DesignChange> {
  const derive = role === "neutral" ? "neutral" : undefined;
  const palette = await paletteOf(authFetch, hex, derive);
  if (!palette) throw new Error(`${hex} is not a colour`);
  return { kind: "role-color", role, hex, palette };
}

/** The change that makes primary from `hex` and secondary from its hue turned, or undefined when the dev server makes no palette of it. */
export async function seedChange(
  authFetch: AuthFetch,
  hex: string,
): Promise<DesignChange | undefined> {
  const [primary, secondary] = await Promise.all([
    paletteOf(authFetch, hex),
    paletteOf(authFetch, hex, "secondary"),
  ]);
  return primary && secondary && { kind: "seed", hex, primary, secondary };
}
