import type { PreviewBlockRect } from "../../layers/dms-ui/app/entries/utils/blockPreview";
import type { MockupState } from "../../layers/dms-ui/app/entries/utils/mockup";
import type { MockupAnnotation } from "../../layers/dms-ui/app/entries/utils/mockupAnnotations";
import {
  flush,
  mountViewer,
  stubMockupRuntime,
  type MockupRuntime,
  type MountedViewer,
} from "./mockup-runtime";

/** A pointer event at a point of the screen; the frame is drawn unscaled at the screen's origin. */
export function pointer(type: string, x: number, y: number): MouseEvent {
  return new MouseEvent(type, { clientX: x, clientY: y, bubbles: true });
}

/** Clicks a pin without dragging it, opening or toggling its card. */
export async function pressPin(host: HTMLElement, id: string): Promise<void> {
  host
    .querySelector<HTMLElement>(`[data-dms-mockup-pin="${id}"]`)
    ?.dispatchEvent(pointer("pointerdown", 5, 5));
  window.dispatchEvent(pointer("pointerup", 5, 5));
  await flush();
}

/** Mounts the viewer for pin tests at 600 px height with `state`, `blocks`, and `notes`. */
export async function mountPinViewer(
  state: MockupState,
  blocks: PreviewBlockRect[],
  notes: MockupAnnotation[] = [],
): Promise<{ runtime: MockupRuntime; viewer: MountedViewer }> {
  const runtime = stubMockupRuntime({ notes });
  const viewer = await mountViewer();
  await viewer.publish("state", state);
  await viewer.say({ type: "ready" });
  await viewer.say({ type: "resize", height: 600 });
  await viewer.say({ type: "layout", blocks });
  return { runtime, viewer };
}
