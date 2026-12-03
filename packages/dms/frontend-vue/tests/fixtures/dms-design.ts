import { COMPONENT_ATOMS, SETTING_STEPS } from "@antelopejs/dms-design";
import type { DmsDesign } from "../../layers/dms-layout/app/theme/design";

export default {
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
  brand: {},
} satisfies DmsDesign;
