import type { PreviewDraftLogos } from "./blockPreviewVariables";
import type { DesignScheme } from "./designSystem";
import type { DesignLogoSlot } from "./designSystemEdits";

const TILE_KEYS = [
  "default.light",
  "default.dark",
  "collapsed.light",
  "collapsed.dark",
  "email.light",
] as const;

/** A logo the Design system mode edits: a slot in a scheme, written `<slot>.<scheme>`. The e-mail logo has a light tile only. */
export type LogoTileKey = (typeof TILE_KEYS)[number];

/** The tiles in the order the inspector and the board draw them. */
export const LOGO_TILE_KEYS: readonly LogoTileKey[] = TILE_KEYS;

interface LogoTileRule {
  slot: DesignLogoSlot;
  mode: DesignScheme;
  /** The tiles whose logo this one draws when the design names none for it, the nearest first. */
  fallbacks: readonly LogoTileKey[];
}

/**
 * Which logo each tile draws. A tile the design names a file for draws it;
 * any other draws the first tile of its fallbacks the design names a file
 * for, and none when no tile does. The dashboard follows the same chains
 * (`designBrandingLogo`), so the editor shows what the sidebar draws.
 */
export const LOGO_TILES: Readonly<Record<LogoTileKey, LogoTileRule>> = {
  "default.light": { slot: "default", mode: "light", fallbacks: [] },
  "default.dark": {
    slot: "default",
    mode: "dark",
    fallbacks: ["default.light"],
  },
  "collapsed.light": {
    slot: "collapsed",
    mode: "light",
    fallbacks: ["default.light"],
  },
  "collapsed.dark": {
    slot: "collapsed",
    mode: "dark",
    fallbacks: ["collapsed.light", "default.dark", "default.light"],
  },
  "email.light": { slot: "email", mode: "light", fallbacks: [] },
};

/** The tile of `slot` in `mode`, or undefined for the dark e-mail logo, which has no tile. */
export function logoTileKey(
  slot: DesignLogoSlot,
  mode: DesignScheme,
): LogoTileKey | undefined {
  return TILE_KEYS.find(
    (key) => LOGO_TILES[key].slot === slot && LOGO_TILES[key].mode === mode,
  );
}

/** The tile whose logo `key` draws: itself when `has` holds for it, else the first of its fallbacks `has` holds for. */
export function logoSource(
  key: LogoTileKey,
  has: (tile: LogoTileKey) => boolean,
): LogoTileKey | undefined {
  return [key, ...LOGO_TILES[key].fallbacks].find(has);
}

/** One tile of the logo section: what the design names for it, and what it draws. */
export interface LogoTile {
  key: LogoTileKey;
  slot: DesignLogoSlot;
  mode: DesignScheme;
  /** Whether the design names a file for this tile. */
  own: boolean;
  /** The tile this one draws instead, when it has no file of its own and one of its fallbacks has. */
  follows: LogoTileKey | undefined;
  /** Where the logo the tile draws is served: its own, else the one it follows; undefined when it draws none. */
  src: string | undefined;
  /** Whether a file can be added to the tile: a dark logo needs the light one of its slot, which the design refuses to save without. */
  isWritable: boolean;
}

/**
 * Every tile of the logo section for a design: `isOwn` says whether the
 * design names a file for a slot in a scheme, and `urlOf` where such a file
 * is served.
 */
export function logoTiles(
  isOwn: (slot: DesignLogoSlot, mode: DesignScheme) => boolean,
  urlOf: (slot: DesignLogoSlot, mode: DesignScheme) => string | undefined,
): LogoTile[] {
  const has = (key: LogoTileKey): boolean =>
    isOwn(LOGO_TILES[key].slot, LOGO_TILES[key].mode);
  return TILE_KEYS.map((key) => {
    const { slot, mode } = LOGO_TILES[key];
    const source = logoSource(key, has);
    const shown = source && LOGO_TILES[source];
    return {
      key,
      slot,
      mode,
      own: source === key,
      follows: source === key ? undefined : source,
      src: shown ? urlOf(shown.slot, shown.mode) : undefined,
      isWritable: mode === "light" || isOwn(slot, "light"),
    };
  });
}

/**
 * What a tile that follows another says: `light` for the same slot's light
 * logo, `full` for the full logo.
 */
export function followNote(tile: LogoTile): "light" | "full" | undefined {
  if (!tile.follows) return undefined;
  return LOGO_TILES[tile.follows].slot === tile.slot ? "light" : "full";
}

/**
 * The logos a page frame draws in place of the project's while a draft
 * stands, each slot in both schemes with the fallbacks already applied; a
 * slot no tile draws is left out, and so is the whole set with none.
 */
export function previewLogos(
  tiles: readonly LogoTile[],
): PreviewDraftLogos | undefined {
  const srcOf = (key: LogoTileKey) =>
    tiles.find((tile) => tile.key === key)?.src;
  const sources = (light: LogoTileKey, dark: LogoTileKey) => {
    const lit = srcOf(light);
    return lit === undefined
      ? undefined
      : { light: lit, dark: srcOf(dark) ?? lit };
  };
  const full = sources("default.light", "default.dark");
  const folded = sources("collapsed.light", "collapsed.dark");
  if (!full && !folded) return undefined;
  return {
    ...(full && { default: full }),
    ...(folded && { collapsed: folded }),
  };
}
