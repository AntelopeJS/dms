import type { ClassValue } from "tailwind-variants";
import { MONO_BADGE } from "./badge";
import { atomMarker, type AtomMarker } from "./marker";
import { atomTheme } from "./themeOverride";

/**
 * The attributes of a {@link MONO_BADGE} of `variant`: its classes, with what
 * the app's layers set under `ui.badge` on top, then `extra`, and its badge
 * marker.
 */
export function monoBadge(
  variant: "chip" | "tag" | "pill",
  extra?: ClassValue,
): AtomMarker & { class: string } {
  return {
    class: atomTheme("badge", MONO_BADGE)({ variant }).base({ class: extra }),
    ...atomMarker({ badge: variant }),
  };
}
