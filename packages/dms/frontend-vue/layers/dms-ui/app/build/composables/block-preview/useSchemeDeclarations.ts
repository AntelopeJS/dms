import { nextTick, onMounted, shallowRef, watch, type WatchSource } from "vue";
import type { DesignValues } from "../../utils/designSystem";
import { schemeDeclarations } from "../../utils/schemeDeclarations";

/** The page stylesheets' scheme declarations (see `schemeDeclarations`), read on mount and again once `changed` changes and the page has updated. */
export function useSchemeDeclarations(changed: WatchSource) {
  const declarations = shallowRef<DesignValues>({ light: {}, dark: {} });
  function scan(): void {
    declarations.value = schemeDeclarations(globalThis.document.styleSheets);
  }
  onMounted(scan);
  watch(changed, () => nextTick(scan));
  return declarations;
}
