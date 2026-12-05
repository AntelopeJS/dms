import { z } from "zod";
import { isRecord } from "./blockPreviewChannel";
import type { DesignJson } from "./designSystem";

/** A value of an overlap as a person reads it: its text, and the colour it shows when it is one. */
export interface ShownDesignValue {
  text: string;
  swatch?: string;
}

const ROLE_POINTER = /^\/theme\/(?:roles|inputRoles)\/[^/]+$/u;
const MAX_TEXT = 60;

function short(text: string): string {
  return text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT - 1)}…` : text;
}

const COLOUR = z.union([
  z.object({ hex: z.string() }),
  z.object({ components: z.array(z.number()).min(3) }),
]);
const TEXT = z.string();

function channel(component: number): string {
  return Math.round(Math.min(1, Math.max(0, component)) * 255)
    .toString(16)
    .padStart(2, "0");
}

/** A DTCG colour value as a hex colour: its `hex`, or its sRGB components. */
function colourHex(value: DesignJson): string | undefined {
  const colour = COLOUR.safeParse(value);
  if (!colour.success) return undefined;
  if ("hex" in colour.data) return colour.data.hex;
  return `#${colour.data.components.slice(0, 3).map(channel).join("")}`;
}

function plain(value: DesignJson): string {
  if (value === null) return "";
  if (Array.isArray(value)) return value.map(plain).join(", ");
  if (isRecord(value)) {
    if ("value" in value && "unit" in value) {
      return `${plain(value.value ?? null)}${plain(value.unit ?? null)}`;
    }
    return Object.entries(value)
      .map(([key, child]) => `${key}: ${plain(child)}`)
      .join("; ");
  }
  return String(value);
}

/** A token's value as it reads: a colour with its swatch, a dimension in its unit, a font stack as a list. */
function tokenValue(token: Record<string, DesignJson>): ShownDesignValue {
  const value = token.$value ?? null;
  const hex = token.$type === "color" ? colourHex(value) : undefined;
  if (hex) return { text: hex, swatch: hex };
  return { text: short(plain(value)) };
}

/**
 * A value of an overlap as a person reads it, by its pointer: a colour role
 * as its palette's name with the swatch `swatchOf` gives it, a token in its
 * unit, text without quotes; undefined where the value is not set.
 */
export function shownDesignValue(
  pointer: string,
  value: DesignJson,
  swatchOf: (palette: string) => string | undefined,
): ShownDesignValue | undefined {
  if (value === null) return undefined;
  const role = TEXT.safeParse(value);
  if (role.success && ROLE_POINTER.test(pointer)) {
    const swatch = swatchOf(role.data);
    return swatch ? { text: role.data, swatch } : { text: role.data };
  }
  if (isRecord(value) && "$value" in value) return tokenValue(value);
  return { text: short(plain(value)) };
}
