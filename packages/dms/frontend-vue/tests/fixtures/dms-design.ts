import {
  COMPONENT_ATOMS,
  SETTING_CHOICES,
  SETTING_STEPS,
} from "@antelopejs/dms-design";
import type { DmsDesign } from "../../layers/dms-layout/app/theme/design";

let preview = false;

/** `virtual:dms-design` in the tests: the DMS default roles, no brand, a production build until {@link renderAsPreview}. */
const design = {
  uiColors: {
    primary: "dms",
    secondary: "violet",
    success: "emerald",
    info: "cyan",
    warning: "amber",
    error: "red",
    neutral: "neutral",
  },
  inputRoles: { assistant: "secondary" },
  ui: {},
  atoms: Object.fromEntries(COMPONENT_ATOMS),
  settingSteps: SETTING_STEPS,
  settingChoices: SETTING_CHOICES,
  brand: {},
  get preview() {
    return preview;
  },
} satisfies DmsDesign;

/**
 * Makes `virtual:dms-design` describe a development preview, as a watching
 * build compiles it, until the function it returns restores the production
 * build.
 */
export function renderAsPreview(): () => void {
  preview = true;
  return () => {
    preview = false;
  };
}

export default design;
