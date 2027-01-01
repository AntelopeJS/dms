import type { MockupName } from "./model";

/**
 * Where the drawing of a mockup's versions for the staging stands: every
 * version from the first one drawn has its view, one is being drawn, or the
 * last draw failed. `version` is the number of the version drawn, or whose
 * draw failed.
 */
export interface MockupDrawing {
  state: "ready" | "drawing" | "failed";
  version?: number;
}

type DrawingListener = (drawing: MockupDrawing) => void;

const drawings = new Map<MockupName, MockupDrawing>();
const listeners = new Map<MockupName, Set<DrawingListener>>();

/** Where the drawing of `name` stands, or undefined when the Studio draws no version. */
export function drawingOf(name: MockupName): MockupDrawing | undefined {
  return drawings.get(name);
}

/** Notes where the drawing of `name` stands, and tells each listener of `name`. */
export function setDrawing(name: MockupName, drawing: MockupDrawing): void {
  drawings.set(name, drawing);
  for (const listener of listeners.get(name) ?? []) listener(drawing);
}

/** Forgets where every drawing stands, as the drawing stops. */
export function clearDrawings(): void {
  drawings.clear();
}

/** Tells `listener` where the drawing of `name` stands each time it moves, until the function it answers is called. */
export function onDrawingChanged(
  name: MockupName,
  listener: DrawingListener,
): () => void {
  const named = listeners.get(name) ?? new Set();
  named.add(listener);
  listeners.set(name, named);
  return () => {
    named.delete(listener);
    if (!named.size) listeners.delete(name);
  };
}
