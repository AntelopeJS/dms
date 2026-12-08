import { computed, type Ref } from "vue";
import type { PreviewDraftAssets } from "../../utils/blockPreviewVariables";
import type { DesignDocument, DesignScheme } from "../../utils/designSystem";
import { ownLogo } from "../../utils/designSystemView";

/** The project's logo in each scheme as the dashboard serves it, or the mockup's draft's while one stands, the dark one falling back to light; none while the DMS logo stands in. */
export function useProjectLogos(
  document: Ref<DesignDocument | undefined>,
  draft?: Readonly<Ref<PreviewDraftAssets | undefined>>,
) {
  const appConfig = useDmsAppConfig();
  return computed((): Partial<Record<DesignScheme, string>> => {
    const drafted = draft?.value?.logo;
    if (drafted) return drafted;
    const logo = appConfig.branding?.logo?.default;
    if (!logo || ownLogo(document.value, "default", "light") === undefined) return {};
    return { light: logo.light, dark: logo.dark ?? logo.light };
  });
}
