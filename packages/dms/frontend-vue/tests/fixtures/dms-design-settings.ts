import {
  COMPONENT_ATOMS,
  DESIGN_PRESETS,
  SETTING_CHOICES,
  SETTING_STEPS,
} from "@antelopejs/dms-design";
import type { DmsDesignSettings } from "../../layers/dms-layout/app/theme/design";

export default {
  atoms: Object.fromEntries(COMPONENT_ATOMS),
  settingSteps: SETTING_STEPS,
  settingChoices: SETTING_CHOICES,
  presets: DESIGN_PRESETS,
} satisfies DmsDesignSettings;
