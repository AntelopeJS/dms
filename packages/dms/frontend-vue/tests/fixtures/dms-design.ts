import {
  type ColorMode,
  COMPONENT_ATOMS,
  SETTING_CHOICES,
  SETTING_STEPS,
} from "@antelopejs/dms-design";
import type { DmsDesign } from "../../layers/dms-layout/app/theme/design";

const BOTH_COLOR_MODES: readonly ColorMode[] = ["light", "dark"];

let preview = false;
let colorModes = BOTH_COLOR_MODES;

/** `virtual:dms-design` in the tests: the DMS default roles, both color modes, no brand, a production build until {@link renderAsPreview}. */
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
  get colorModes() {
    return colorModes;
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

/**
 * Makes the platform design system support only `modes` until the function it
 * returns restores both.
 */
export function supportColorModes(modes: readonly ColorMode[]): () => void {
  colorModes = modes;
  return () => {
    colorModes = BOTH_COLOR_MODES;
  };
}

export default design;
