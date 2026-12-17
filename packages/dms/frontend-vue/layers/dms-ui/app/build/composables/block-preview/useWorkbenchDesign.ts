import {
  computed,
  onBeforeUnmount,
  onMounted,
  ref,
  type Ref,
  watch,
} from "vue";
import { onlyColorMode } from "../../utils/colorModes";
import type { CanvasCards } from "../../utils/designComposition";
import type { DesignScheme } from "../../utils/designSystem";
import { specDesign } from "../../utils/mockupSpec";
import { selfContained } from "../../utils/schemeDeclarations";
import { currentSketchScheme } from "../../utils/sketch";
import { applySystemFaces } from "./previewVariables";
import { useComponentSamples } from "./useComponentSamples";
import { useComponentsCanvas } from "./useComponentsCanvas";
import { useDesignStart } from "./useDesignStart";
import { useDesignSystem } from "./useDesignSystem";
import { useDesignSystems } from "./useDesignSystems";
import type { MockupRoutePage } from "./useMockupRoutePage";
import type { MockupSpecEditor } from "./useMockupSpec";
import { useSchemeDeclarations } from "./useSchemeDeclarations";

/**
 * The editor's mode, light or dark for its canvas alone, the design system the
 * mockup uses, which every mode reads, the systems it can pick from, its start
 * screen, and the Design system canvas, whose camera outlives a switch of mode.
 * The canvas follows the user's pick of light or dark unless the mockup's
 * design system supports one mode only, which fixes `fixedScheme` and the
 * canvas in it; the pick is kept for a system that supports both again.
 */
export function useWorkbenchDesign(
  name: string,
  route: MockupRoutePage,
  cards: Readonly<Ref<CanvasCards>>,
  editor: MockupSpecEditor,
) {
  const { $authFetch } = useAuthFetch();
  const appConfig = useDmsAppConfig();
  const design = useDesignSystem({
    authFetch: $authFetch,
    logoUrl: (slot, scheme) => appConfig.branding?.logo?.[slot]?.[scheme],
    mockup: name,
    base: import.meta.env.BASE_URL,
    specDesign: () => specDesign(editor.file.value),
  });
  const designSystems = useDesignSystems({
    authFetch: $authFetch,
    mockup: name,
    design,
    editor,
  });
  watch(design.systemAssets, (assets) => applySystemFaces(assets?.faces));
  onBeforeUnmount(() => applySystemFaces(undefined));
  const pickedScheme = ref<DesignScheme>("light");
  const fixedScheme = computed(() => {
    const read = design.snapshot.value;
    return read && onlyColorMode(read.colorModes);
  });
  const canvasScheme = computed<DesignScheme, DesignScheme>({
    get: () => fixedScheme.value ?? pickedScheme.value,
    set: (scheme) => {
      if (fixedScheme.value === undefined) pickedScheme.value = scheme;
    },
  });
  onMounted(() => {
    pickedScheme.value = currentSketchScheme();
    design.load().catch(() => undefined);
    designSystems.load().catch(() => undefined);
  });
  const declarations = useSchemeDeclarations(design.snapshot);
  const canvasValues = computed(
    () =>
      design.shown.value &&
      selfContained(declarations.value, design.shown.value),
  );
  const designStart = useDesignStart(design, $authFetch);
  const { mode, component, focus } = route;
  const componentSamples = useComponentSamples(
    computed(() => mode.value === "design"),
  );
  const components = useComponentsCanvas({
    name,
    mode,
    cards,
    tabs: componentSamples.byCard,
    component,
    focus,
  });
  return {
    mode,
    canvasScheme,
    fixedScheme,
    design,
    designSystems,
    designStart,
    components,
    componentSamples,
    canvasValues,
  };
}

export type WorkbenchDesign = ReturnType<typeof useWorkbenchDesign>;
