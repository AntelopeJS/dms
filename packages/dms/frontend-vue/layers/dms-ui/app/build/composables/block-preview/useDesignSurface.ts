import {
  computed,
  type ComputedRef,
  inject,
  type InjectionKey,
  nextTick,
  onMounted,
  provide,
  type Ref,
  shallowRef,
  watch,
} from "vue";
import type { DesignScheme, DesignValues } from "../../utils/designSystem";
import {
  schemeDeclarations,
  selfContained,
} from "../../utils/schemeDeclarations";
import type { MockupWorkbench } from "./useMockupWorkbench";

/** Where the editor draws the project's design: in the canvas's scheme, carrying every variable it reads. */
export interface DesignSurface {
  scheme: Ref<DesignScheme>;
  /** Every variable a surface carries in each scheme: the stylesheets' declarations under the design's values. */
  values: ComputedRef<DesignValues | undefined>;
  /** What a surface binds to draw the design in the canvas's scheme whatever the editor's: its variables and its scheme class. */
  binding: ComputedRef<{
    class: { dark: boolean };
    style: Readonly<Record<string, string>>;
  }>;
}

const DESIGN_SURFACE: InjectionKey<DesignSurface> = Symbol("design-surface");

/**
 * The surface the project's design is drawn on in a mode of the editor,
 * provided to the mode's components: the design as shown (a change being
 * made, then as written) over every variable the stylesheets declare, read
 * again once a written design is loaded, so a surface draws its scheme even
 * inside an editor of the other one.
 */
export function useDesignSurface(
  workbench: Pick<MockupWorkbench, "design" | "canvasScheme">,
): DesignSurface {
  const { design, canvasScheme } = workbench;
  const declarations = shallowRef<DesignValues>({ light: {}, dark: {} });
  const values = computed(
    () =>
      design.shown.value &&
      selfContained(declarations.value, design.shown.value),
  );

  function scan(): void {
    declarations.value = schemeDeclarations(globalThis.document.styleSheets);
  }
  onMounted(scan);
  watch(design.snapshot, () => nextTick(scan));

  const surface: DesignSurface = {
    scheme: canvasScheme,
    values,
    binding: computed(() => ({
      class: { dark: canvasScheme.value === "dark" },
      style: values.value?.[canvasScheme.value] ?? {},
    })),
  };
  provide(DESIGN_SURFACE, surface);
  return surface;
}

/** Outside a mode, a surface draws the page's own design, in the page's scheme. */
const PAGE_SURFACE: Pick<DesignSurface, "binding"> = {
  binding: computed(() => ({ class: { dark: false }, style: {} })),
};

/** The design surface of the mode a component is drawn in, or the page's own. */
export function injectDesignSurface(): Pick<DesignSurface, "binding"> {
  return inject(DESIGN_SURFACE, PAGE_SURFACE);
}
