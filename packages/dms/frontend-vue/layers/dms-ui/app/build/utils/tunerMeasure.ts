/** What an atom instance draws, in CSS pixels: what the Tuner reads out and places its controls on. */
export interface TunerMetrics {
  padX: number;
  /** The block padding, or for a fixed-height control the space left above its line. */
  padY: number;
  text: number;
  radius: number;
}

export const TUNER_METRIC_KEYS: readonly (keyof TunerMetrics)[] = [
  "padX",
  "padY",
  "text",
  "radius",
];

const STEP_STYLE: Record<keyof TunerMetrics, (step: string) => string> = {
  padX: (step) => `padding-left: calc(var(--spacing) * ${step})`,
  padY: (step) => `padding-left: calc(var(--spacing) * ${step})`,
  text: (step) => `font-size: var(--text-${step})`,
  radius: (step) => {
    if (step === "none") return "border-top-left-radius: 0";
    if (step === "2xl")
      return "border-top-left-radius: calc(var(--ui-radius) * 4)";
    if (step === "full") return "border-top-left-radius: 9999px";
    return `border-top-left-radius: var(--radius-${step})`;
  },
};

const STEP_READ: Record<keyof TunerMetrics, string> = {
  padX: "padding-left",
  padY: "padding-left",
  text: "font-size",
  radius: "border-top-left-radius",
};

const px = (value: string): number => Number.parseFloat(value) || 0;

/**
 * The part of an atom instance the shape settings style, so the part the
 * Tuner measures: the atom's `base` slot, as Nuxt UI marks it. It is the root
 * of a button or a badge, and the `<input>` inside a field's wrapper.
 */
export function tunedPart(instance: HTMLElement): HTMLElement {
  if (instance.dataset.slot === "base") return instance;
  return instance.querySelector<HTMLElement>('[data-slot="base"]') ?? instance;
}

/** Whether an instance shows no label, as an icon-only button: a field's label is its value or its placeholder. */
export function showsNoLabel(part: HTMLElement): boolean {
  if (part instanceof HTMLInputElement || part instanceof HTMLTextAreaElement) {
    return false;
  }
  return !part.textContent?.trim();
}

/** What `element` draws now. The inline pad is its narrower side: a field's leading or trailing icon sits in the other one. */
export function readMetrics(element: HTMLElement): TunerMetrics {
  const style = getComputedStyle(element);
  const top = px(style.paddingTop);
  const line = px(style.lineHeight) || px(style.fontSize) * 1.25;
  const inner =
    element.offsetHeight -
    px(style.borderTopWidth) -
    px(style.borderBottomWidth);
  return {
    padX: Math.min(px(style.paddingLeft), px(style.paddingRight)),
    padY: top > 0 ? top : Math.max(0, (inner - line) / 2),
    text: px(style.fontSize),
    radius: px(style.borderTopLeftRadius),
  };
}

/**
 * What each step of a scale measures beside `element`, in its document and
 * design scope: the density, the text scale and the radius follow the design.
 */
export function measureSteps(
  element: HTMLElement,
  key: keyof TunerMetrics,
  steps: readonly string[],
): number[] {
  const parent = element.parentElement;
  if (!parent) return steps.map(() => 0);
  const probe = element.ownerDocument.createElement("div");
  parent.append(probe);
  const read = steps.map((step) => {
    probe.style.cssText = `position:absolute;visibility:hidden;width:4px;height:4px;${STEP_STYLE[key](step)}`;
    return px(getComputedStyle(probe).getPropertyValue(STEP_READ[key]));
  });
  probe.remove();
  return read;
}

/** The index of the step that measures nearest `value`. */
export function nearestIndex(
  measures: readonly number[],
  value: number,
): number {
  let best = 0;
  measures.forEach((measure, index) => {
    if (Math.abs(measure - value) < Math.abs((measures[best] ?? 0) - value)) {
      best = index;
    }
  });
  return best;
}

/** A readout in pixels to the tenth; none for a fully round corner, which has no size to read. */
export function pixels(value: number): string | undefined {
  return value > 500 ? undefined : `${Math.round(value * 10) / 10}px`;
}
