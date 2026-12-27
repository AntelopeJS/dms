import { isLogoUrl, type PreviewSystemLogos } from "./blockPreviewVariables";
import type { LogoTile, LogoTileKey } from "./designLogos";

/**
 * The logos a page frame draws in place of the project's while a system
 * that is not the ★ is read, each slot in both schemes with the fallbacks already applied; a
 * slot no tile draws, or whose URL a frame refuses, is left out, and so is
 * the whole set with none.
 */
export function previewLogos(
  tiles: readonly LogoTile[],
): PreviewSystemLogos | undefined {
  const srcOf = (key: LogoTileKey) => {
    const src = tiles.find((tile) => tile.key === key)?.src;
    return isLogoUrl(src) ? src : undefined;
  };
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
