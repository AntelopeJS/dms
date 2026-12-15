import {
  computed,
  type ComputedRef,
  inject,
  type InjectionKey,
  nextTick,
  onBeforeUnmount,
  onMounted,
  provide,
  type Ref,
  shallowRef,
  watch,
  watchEffect,
} from "vue";
import { clearChartColorCache } from "../../../composables/chart/useChartTheme";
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

const DESIGN_SURFACE: InjectionKey<Pick<DesignSurface, "binding">> =
  Symbol("design-surface");

/** The attribute of the stylesheet that draws the shown design's atom settings on the design surfaces. */
const SURFACE_RULES_ATTRIBUTE = "data-dms-design-surface-rules";

/** The attribute of a stylesheet that carries a surface's variables for the elements of a canvas. */
const SURFACE_VARIABLES_ATTRIBUTE = "data-dms-design-surface-variables";

/** What a surface binds to draw the design in `scheme`: its variables of that scheme and its scheme class. */
export function surfaceBinding(
  scheme: Readonly<Ref<DesignScheme>>,
  values: Readonly<Ref<DesignValues | undefined>>,
): DesignSurface["binding"] {
  return computed(() => ({
    class: { dark: scheme.value === "dark" },
    style: values.value?.[scheme.value] ?? {},
  }));
}

/** Provides the binding the items of a canvas draw the design with, to the components under it. */
export function provideSurfaceBinding(binding: DesignSurface["binding"]): void {
  provide(DESIGN_SURFACE, { binding });
}

/** A stylesheet of the document's head, marked with `attribute`, for as long as the component is mounted in the browser. */
function useHeadStyle(
  attribute: string,
): Readonly<Ref<HTMLStyleElement | undefined>> {
  const sheet = shallowRef<HTMLStyleElement>();
  onMounted(() => {
    const element = globalThis.document.createElement("style");
    element.setAttribute(attribute, "");
    globalThis.document.head.append(element);
    sheet.value = element;
  });
  onBeforeUnmount(() => sheet.value?.remove());
  return sheet;
}

function useSurfaceRules(css: Readonly<Ref<string>>): void {
  const sheet = useHeadStyle(SURFACE_RULES_ATTRIBUTE);
  watchEffect(() => {
    if (sheet.value) sheet.value.textContent = css.value;
  });
}

/**
 * Draws the design in the provided binding's scheme on every element
 * `selector` matches, through one rule of a stylesheet of its own: the
 * browser parses the binding's variables once for all of them, where an
 * inline style parses them again on each. `selector` names the canvas
 * around the elements too, so the rule outranks the scheme class each
 * element carries, as an inline style does.
 */
export function useSurfaceStyleRule(selector: string): void {
  const { binding } = injectDesignSurface();
  const sheet = useHeadStyle(SURFACE_VARIABLES_ATTRIBUTE);
  watchEffect(() => {
    const css = sheet.value?.sheet;
    if (!css) return;
    while (css.cssRules.length > 0) css.deleteRule(0);
    css.insertRule(`${selector} {}`);
    const rule = css.cssRules[0];
    if (!(rule instanceof CSSStyleRule)) return;
    for (const [name, value] of Object.entries(binding.value.style)) {
      rule.style.setProperty(name, value);
    }
    queueMicrotask(clearChartColorCache);
  });
}

/**
 * The surface the project's design is drawn on in a mode of the editor,
 * provided to the mode's components: the design as shown (a change being
 * made, then as written) over every variable the stylesheets declare, read
 * again once a written design is loaded, so a surface draws its scheme even
 * inside an editor of the other one. Its atom settings are drawn by rules
 * of their own, the shown design's, since the dashboard's stylesheet holds
 * `design/` as written and stays off the editor.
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
  useSurfaceRules(design.shownCss);
  watch(design.snapshot, () => nextTick(scan));

  const surface: DesignSurface = {
    scheme: canvasScheme,
    values,
    binding: surfaceBinding(canvasScheme, values),
  };
  provide(DESIGN_SURFACE, surface);
  return surface;
}

const PAGE_SURFACE: Pick<DesignSurface, "binding"> = {
  binding: computed(() => ({ class: { dark: false }, style: {} })),
};

/** The design surface of the mode a component is drawn in, or the page's own. */
export function injectDesignSurface(): Pick<DesignSurface, "binding"> {
  return inject(DESIGN_SURFACE, PAGE_SURFACE);
}
