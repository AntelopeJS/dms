import { vi } from "vitest";

let created: FakeObserver[] = [];

/** Stands in for the browser's observers: it records them and fires them on demand. */
class FakeObserver {
  readonly targets: Element[] = [];
  constructor(readonly callback: (entries: unknown[]) => void) {
    created.push(this);
  }
  observe(target: Element): void {
    this.targets.push(target);
  }
  unobserve(): void {}
  /** A disconnected observer reports nothing more. */
  disconnect(): void {
    created = created.filter((observer) => observer.callback !== this.callback);
  }
}

class FakeIntersectionObserver extends FakeObserver {}
class FakeResizeObserver extends FakeObserver {}

/** Replaces `IntersectionObserver` and `ResizeObserver` until `vi.unstubAllGlobals()`. */
export function stubObservers(): void {
  created = [];
  vi.stubGlobal("IntersectionObserver", FakeIntersectionObserver);
  vi.stubGlobal("ResizeObserver", FakeResizeObserver);
}

/** Every element observed for visibility scrolls into view, each one its own entry. */
export function scrollAllIntoView(): void {
  for (const observer of created) {
    if (observer instanceof FakeIntersectionObserver) {
      observer.callback(
        observer.targets.length
          ? observer.targets.map((target) => ({
              isIntersecting: true,
              time: 1,
              target,
            }))
          : [{ isIntersecting: true, time: 1 }],
      );
    }
  }
}

/** Every element observed for its size is now `width` wide, and `height` tall when it is given. */
export function resizeAll(width: number, height?: number): void {
  for (const observer of created) {
    if (observer instanceof FakeResizeObserver) {
      observer.callback([{ contentRect: { width, height } }]);
    }
  }
}
