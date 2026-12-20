import type { Role } from "./axes";
import type { OnColour } from "./on-colours";

function roleInk(role: Role, step: number): OnColour {
  return {
    fill: `var(--ui-color-${role}-${step})`,
    inks: [`var(--ui-color-${role}-950)`, `var(--ui-color-${role}-50)`],
  };
}

/**
 * Which logo file the sidebar's brand shows, by the sidebar's own background
 * rather than the page's colour mode: the dark scheme's file where white
 * reads on it, the light scheme's file otherwise. Each variable is the
 * `display` of one of the two files.
 */
function sidebarLogo(shown: "dark" | "light"): OnColour {
  const [whiteReads, blackReads] =
    shown === "dark" ? ["block", "none"] : ["none", "block"];
  return {
    fill: "var(--dms-sidebar-bg)",
    inks: ["#ffffff", "#000000"],
    written: { "#ffffff": whiteReads, "#000000": blackReads },
  };
}

/** The text on each solid fill of the DMS default: the `onColours` of `dmsDefaultDesign()`. */
export const DMS_ON_COLOURS = {
  "--dms-sidebar-logo-dark-display": sidebarLogo("dark"),
  "--dms-sidebar-logo-light-display": sidebarLogo("light"),
  "--dms-accent-on-fill": {
    fill: "var(--dms-accent-fill)",
    image: "var(--dms-accent-fill-image)",
    inks: [
      "color-mix(in srgb, var(--ui-color-primary-950) 50%, black)",
      "var(--ui-color-primary-50)",
    ],
  },
  "--ui-on-secondary": roleInk("secondary", 400),
  "--ui-on-success": roleInk("success", 500),
  "--ui-on-info": roleInk("info", 400),
  "--ui-on-warning": roleInk("warning", 400),
  "--ui-on-error": roleInk("error", 500),
} as const satisfies Readonly<Record<string, OnColour>>;
