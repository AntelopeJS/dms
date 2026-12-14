import { CANVAS_CHROME_SELECTOR } from "../../components/flow-canvas/useCanvasInput";

const OWN_PRESS = `[data-dms-component-card], ${CANVAS_CHROME_SELECTOR}, button, a, input, textarea, select, [role="button"]`;

/** Whether a press landed on bare canvas: on no card, composition, canvas chrome or control, only on the viewport, the world or the empty room between cards. */
export function isBareCanvasPress(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(OWN_PRESS) === null;
}
