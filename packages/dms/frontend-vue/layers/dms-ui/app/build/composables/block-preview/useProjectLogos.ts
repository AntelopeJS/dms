import { computed, type Ref } from "vue";
import { type LogoTile, logoTiles } from "../../utils/designLogos";
import type { DesignDocument, DesignScheme } from "../../utils/designSystem";
import type { DesignLogoSlot } from "../../utils/designSystemEdits";
import { ownLogo } from "../../utils/designSystemView";

/**
 * Every tile of the logo section for a design system: the logo each tile
 * draws, its own or the one it follows. `urlOf` says where a logo the design
 * names is served.
 */
export function useProjectLogos(
  document: Ref<DesignDocument | undefined>,
  urlOf: (slot: DesignLogoSlot, scheme: DesignScheme) => string | undefined,
) {
  return computed((): LogoTile[] =>
    logoTiles(
      (slot, scheme) => ownLogo(document.value, slot, scheme) !== undefined,
      urlOf,
    ),
  );
}
