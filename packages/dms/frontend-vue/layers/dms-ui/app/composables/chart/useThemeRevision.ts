import { onBeforeUnmount, onMounted, ref, type Ref } from "vue";
import { SIDE_PANEL_TOP_VARIABLE } from "../../build/composables/layout/sidePanelState";
import { SIDE_RAIL_WIDTH_VARIABLE } from "../../build/composables/layout/useSideRailWidth";
import { clearChartColorCache } from "./useChartTheme";

const THEME_OBSERVED_ATTRIBUTES = [
  "class",
  "data-theme",
  "style",
  "data-dms-preview-variables",
];

/** What the frame writes in the style of `<html>` for its layout. */
const LAYOUT_VARIABLES = [SIDE_PANEL_TOP_VARIABLE, SIDE_RAIL_WIDTH_VARIABLE];

function withoutLayout(cssText: string | null): string {
  const { style } = document.createElement("div");
  style.cssText = cssText ?? "";
  for (const name of LAYOUT_VARIABLES) style.removeProperty(name);
  return style.cssText;
}

function changesTheme({ attributeName, oldValue }: MutationRecord): boolean {
  if (attributeName !== "style") return true;
  const style = document.documentElement.getAttribute("style");
  return withoutLayout(oldValue) !== withoutLayout(style);
}

function createThemeObserver(bump: () => void): MutationObserver {
  const observer = new MutationObserver((records) => {
    if (records.some(changesTheme)) bump();
  });
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: THEME_OBSERVED_ATTRIBUTES,
    attributeOldValue: true,
  });
  return observer;
}

export function useThemeRevision(): Ref<number> {
  const revision = ref(0);

  if (typeof window === "undefined") return revision;

  let observer: MutationObserver | null = null;

  const bump = () => {
    clearChartColorCache();
    revision.value += 1;
  };

  onMounted(() => {
    observer = createThemeObserver(bump);
  });

  onBeforeUnmount(() => {
    observer?.disconnect();
    observer = null;
  });

  return revision;
}
