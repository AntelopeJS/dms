import { vi } from "vitest";

/**
 * Lays out, in jsdom, a horizontal strip of `itemWidth` px items in a box
 * `width` px wide starting at x = 0: every child of an element `isStrip`
 * accepts, in order. jsdom lays nothing out, so the strip's widths, its
 * scroll and its items' boxes are computed here. `scrollBy` jumps.
 */
export function stubStripLayout(options: {
  isStrip: (element: Element) => boolean;
  width: number;
  itemWidth: number;
}) {
  const { isStrip, width, itemWidth } = options;
  const offsets = new WeakMap<Element, number>();
  const stripOf = (element: Element): Element | undefined =>
    [element, element.parentElement].find(
      (candidate): candidate is Element => !!candidate && isStrip(candidate),
    );
  const contentWidth = (strip: Element) => strip.children.length * itemWidth;
  const maxOffset = (strip: Element) =>
    Math.max(contentWidth(strip) - width, 0);
  const clamp = (strip: Element, value: number) =>
    Math.min(Math.max(value, 0), maxOffset(strip));
  const rect = (left: number, right: number) =>
    new DOMRect(left, 0, right - left, 20);

  const prototype = HTMLElement.prototype;
  const spies = [
    vi.spyOn(prototype, "scrollWidth", "get").mockImplementation(function (
      this: HTMLElement,
    ) {
      return isStrip(this) ? contentWidth(this) : 0;
    }),
    vi.spyOn(prototype, "clientWidth", "get").mockImplementation(function (
      this: HTMLElement,
    ) {
      return isStrip(this) ? width : 0;
    }),
    vi.spyOn(prototype, "scrollLeft", "get").mockImplementation(function (
      this: HTMLElement,
    ) {
      return offsets.get(this) ?? 0;
    }),
    vi.spyOn(prototype, "scrollLeft", "set").mockImplementation(function (
      this: HTMLElement,
      value: number,
    ) {
      offsets.set(this, isStrip(this) ? clamp(this, value) : 0);
      this.dispatchEvent(new Event("scroll"));
    }),
    vi.spyOn(prototype, "getBoundingClientRect").mockImplementation(function (
      this: HTMLElement,
    ) {
      if (isStrip(this)) return rect(0, width);
      const strip = stripOf(this.parentElement ?? this);
      if (!strip || strip === this) return rect(0, 0);
      const index = [...strip.children].indexOf(this);
      const left = index * itemWidth - (offsets.get(strip) ?? 0);
      return rect(left, left + itemWidth);
    }),
  ];
  const scrollBy = vi.fn(function (this: HTMLElement, by: ScrollToOptions) {
    this.scrollLeft += by.left ?? 0;
  });
  Object.defineProperty(prototype, "scrollBy", {
    value: scrollBy,
    configurable: true,
  });
  Object.defineProperty(prototype, "setPointerCapture", {
    value: vi.fn(),
    configurable: true,
  });

  return {
    scrollBy,
    restore: () => {
      for (const spy of spies) spy.mockRestore();
      Reflect.deleteProperty(prototype, "scrollBy");
      Reflect.deleteProperty(prototype, "setPointerCapture");
    },
  };
}

type PointerInit = { x: number; pointerType?: string };

const pointer = (type: string, { x, pointerType = "mouse" }: PointerInit) =>
  new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    pointerId: 1,
    pointerType,
    button: 0,
    buttons: type === "pointerup" ? 0 : 1,
    clientX: x,
  });

const mouse = (type: string, x: number) =>
  new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    button: 0,
    clientX: x,
  });

/** The element `selector` finds in `root`, or a thrown error. */
export function found(root: ParentNode, selector: string): HTMLElement {
  const element = root.querySelector(selector);
  if (!(element instanceof HTMLElement))
    throw new Error(`Nothing matches ${selector}`);
  return element;
}

/**
 * The events a browser fires for a press on `target` that moves to each of
 * `path` and lets go there, ending with the click it gets. The release and
 * the click land on `target`, as they do when a drag ends where it began.
 */
export function pressAndRelease(
  target: Element,
  strip: Element,
  start: number,
  path: number[] = [],
  pointerType = "mouse",
): void {
  target.dispatchEvent(pointer("pointerdown", { x: start, pointerType }));
  target.dispatchEvent(mouse("mousedown", start));
  for (const x of path)
    strip.dispatchEvent(pointer("pointermove", { x, pointerType }));
  const end = path.at(-1) ?? start;
  target.dispatchEvent(pointer("pointerup", { x: end, pointerType }));
  target.dispatchEvent(mouse("mouseup", end));
  target.dispatchEvent(mouse("click", end));
}
