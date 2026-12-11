import {
  computed,
  onBeforeUnmount,
  onMounted,
  ref,
  type Ref,
  watch,
} from "vue";
import type { CanvasCards } from "../../utils/designComposition";
import type { DesignScheme } from "../../utils/designSystem";
import { specDesign } from "../../utils/mockupSpec";
import { selfContained } from "../../utils/schemeDeclarations";
import { currentSketchScheme } from "../../utils/sketch";
import { applySystemFaces } from "./previewVariables";
import { useComponentSamples } from "./useComponentSamples";
import { useComponentsCanvas } from "./useComponentsCanvas";
import { useDesignCanvas } from "./useDesignCanvas";
import { useDesignStart } from "./useDesignStart";
import { useDesignSystem } from "./useDesignSystem";
import { useDesignSystems } from "./useDesignSystems";
import type { MockupRoutePage } from "./useMockupRoutePage";
import type { MockupSpecEditor } from "./useMockupSpec";
import { useSchemeDeclarations } from "./useSchemeDeclarations";

/** The editor's mode, light or dark for its canvas alone, the design system the mockup uses, which every mode reads, the systems it can pick from, its start screen, and the cameras of the Components and Design system modes, which outlive a switch of mode. */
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
  const canvasScheme = ref<DesignScheme>("light");
  onMounted(() => {
    canvasScheme.value = currentSketchScheme();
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
  const components = useComponentsCanvas({
    name,
    mode,
    cards,
    component,
    focus,
  });
  const componentSamples = useComponentSamples(components.isOpen);
  const designCanvas = useDesignCanvas({ name, mode });
  return {
    mode,
    canvasScheme,
    design,
    designSystems,
    designStart,
    components,
    componentSamples,
    designCanvas,
    canvasValues,
  };
}

export type WorkbenchDesign = ReturnType<typeof useWorkbenchDesign>;
