import { RESOURCE_FORM_MODES } from "@antelopejs/interface-dms/base/resource-form-schema";
import { z } from "zod";
import type { JsonObject, MockupWarning } from "./model";
import { userText } from "./warning-text";

const resourceFormModeSchema = z.enum(RESOURCE_FORM_MODES);

const modeNameSchema = z.string();

/** A warning when `written` sets a `mode` no `ResourceForm` has: the mockup draws the form editable. */
export function modeWarnings(
  written: JsonObject,
  pointer: string,
): MockupWarning[] {
  if (
    !Object.hasOwn(written, "mode") ||
    resourceFormModeSchema.safeParse(written.mode).success
  ) {
    return [];
  }
  const modes = RESOURCE_FORM_MODES.map((mode) => `"${mode}"`).join(", ");
  const name = modeNameSchema.safeParse(written.mode);
  return [
    {
      path: `${pointer}/mode`,
      message: `ResourceForm has no mode ${JSON.stringify(written.mode)}, so the mockup draws the form editable: a mode is one of ${modes}`,
      fix: `replace ${pointer}/mode with one of ${modes}, or remove it`,
      ...userText(
        name.success
          ? `ResourceForm has no mode "${name.data}"`
          : "ResourceForm has no such mode",
        `Use ${RESOURCE_FORM_MODES.slice(0, -1).join(", ")} or ${RESOURCE_FORM_MODES.at(-1)}`,
      ),
    },
  ];
}
