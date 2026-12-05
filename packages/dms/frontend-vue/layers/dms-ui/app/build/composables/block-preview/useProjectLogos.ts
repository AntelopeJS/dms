import { computed, type Ref } from "vue";
import type { DesignDocument, DesignScheme } from "../../utils/designSystem";
import { ownLogo } from "../../utils/designSystemView";

/** The project's logo in each scheme as the dashboard serves it, the dark one falling back to light; none while the DMS logo stands in. */
export function useProjectLogos(document: Ref<DesignDocument | undefined>) {
  const appConfig = useDmsAppConfig();
  return computed((): Partial<Record<DesignScheme, string>> => {
    const logo = appConfig.branding?.logo?.default;
    if (!logo || ownLogo(document.value, "light") === undefined) return {};
    return { light: logo.light, dark: logo.dark ?? logo.light };
  });
}
