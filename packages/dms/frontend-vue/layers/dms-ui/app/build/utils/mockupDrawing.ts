import {
  type isObject,
  isNumber,
} from "../../../../dms-core/app/utils/type-check";
import { isRecord } from "./recordGuards";

/** The mockup event that says where the drawing of its versions for the staging stands. */
export const MOCKUP_DRAWING_EVENT = "drawing";

const DRAWING_STATES = ["ready", "drawing", "failed"] as const;

/** Where the drawing of a mockup's versions for the staging stands: every version is drawn, the version `version` is being drawn, or its draw failed. */
export interface MockupDrawing {
  state: (typeof DRAWING_STATES)[number];
  version?: number;
}

/** `value` as a {@link MockupDrawing}, or undefined when it is none. */
export function parseMockupDrawing(
  value: Parameters<typeof isObject>[0],
): MockupDrawing | undefined {
  if (!isRecord(value)) return undefined;
  const state = DRAWING_STATES.find((entry) => entry === value.state);
  const { version } = value;
  if (!state) return undefined;
  if (version === undefined) return { state };
  return isNumber(version) && Number.isInteger(version)
    ? { state, version }
    : undefined;
}
