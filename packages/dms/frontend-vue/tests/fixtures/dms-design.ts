import type { DmsDesign } from "../../layers/dms-layout/app/build/types/dms-design";

/**
 * Stands for the module the DMS's Vite adapter generates, for a project
 * without `design/`: the DMS design system alone.
 */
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
  brand: {},
} satisfies DmsDesign;
