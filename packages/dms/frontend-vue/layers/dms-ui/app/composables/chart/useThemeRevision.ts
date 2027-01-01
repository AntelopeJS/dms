import { onBeforeUnmount, onMounted, ref, type Ref, watch } from "vue";
import { SIDE_PANEL_TOP_VARIABLE } from "../../build/composables/layout/sidePanelState";
import { SIDE_RAIL_WIDTH_VARIABLE } from "../../build/composables/layout/useSideRailWidth";
import { designRevision } from "../../build/utils/designRevision";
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

/** The id of the `<style>` in which Nuxt UI names the palette of each colour. */
const PALETTE_STYLE_ID = "nuxt-ui-colors";

function writesPalette({ target, addedNodes }: MutationRecord): boolean {
  return [target, target.parentNode, ...addedNodes].some(
    (node) => node instanceof Element && node.id === PALETTE_STYLE_ID,
  );
}

function changesTheme(record: MutationRecord): boolean {
  const { type, attributeName, oldValue } = record;
  if (type !== "attributes") return writesPalette(record);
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
  observer.observe(document.head, {
    childList: true,
    characterData: true,
    subtree: true,
  });
  return observer;
}

export function useThemeRevision(): Ref<number> {
  const revision = ref(0);
  let observer: MutationObserver | null = null;

  const bump = () => {
    clearChartColorCache();
    revision.value += 1;
  };

  watch(designRevision, bump);

  onMounted(() => {
    observer = createThemeObserver(bump);
  });

  onBeforeUnmount(() => {
    observer?.disconnect();
  });

  return revision;
}
