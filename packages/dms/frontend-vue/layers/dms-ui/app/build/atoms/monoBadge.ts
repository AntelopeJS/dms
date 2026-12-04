import type { ClassValue } from "tailwind-variants";
import { MONO_BADGE } from "./badge";
import { atomTheme } from "./themeOverride";

/**
 * The classes of a {@link MONO_BADGE} of `variant`, with what the app's
 * layers set under `ui.badge` on top, then `extra`.
 */
export function monoBadgeClass(
  variant: "chip" | "tag" | "pill",
  extra?: ClassValue,
): string {
  return atomTheme("badge", MONO_BADGE)({ variant }).base({ class: extra });
}
