import { computed, type Ref } from "vue";
import { type LogoTile, logoTiles } from "../../utils/designLogos";
import type { DesignDocument, DesignScheme } from "../../utils/designSystem";
import type { DesignLogoSlot } from "../../utils/designSystemEdits";
import { ownLogo } from "../../utils/designSystemView";

/**
 * Every tile of the logo section for the project's design: the logo each
 * tile draws, its own or the one it follows. `urlOf` says where a logo the
 * design names is served; the dashboard's own URLs by default, a mockup
 * draft's while one stands.
 */
export function useProjectLogos(
  document: Ref<DesignDocument | undefined>,
  urlOf?: (slot: DesignLogoSlot, scheme: DesignScheme) => string | undefined,
) {
  const appConfig = useDmsAppConfig();
  const served =
    urlOf ??
    ((slot: DesignLogoSlot, scheme: DesignScheme) =>
      appConfig.branding?.logo?.[slot]?.[scheme]);
  return computed((): LogoTile[] =>
    logoTiles(
      (slot, scheme) => ownLogo(document.value, slot, scheme) !== undefined,
      served,
    ),
  );
}
