import type { Tone } from "#dms-core/app/types/tone";

const KNOWN_TONES = new Set<string>([
  "neutral",
  "primary",
  "secondary",
  "success",
  "warning",
  "error",
  "info",
]);

/** True when `tone` is one of the semantic tones (not a custom color name). */
export function isDmsTone(tone: string): tone is Tone {
  return KNOWN_TONES.has(tone);
}

/** v2 .icon-well: the tone tint with an inset 1px line of the same tone. */
export const DMS_TONE_WELL: Record<Tone, string> = {
  neutral: "bg-elevated text-muted ring-(--ui-border-accented)",
  primary: "bg-(--dms-accent-tint) text-primary ring-(--dms-accent-line)",
  secondary: "bg-secondary/10 text-secondary ring-secondary/35",
  success: "bg-(--dms-success-tint) text-success ring-(--dms-success-line)",
  warning: "bg-(--dms-warning-tint) text-warning ring-(--dms-warning-line)",
  error: "bg-(--dms-error-tint) text-error ring-(--dms-error-line)",
  info: "bg-(--dms-info-tint) text-info ring-(--dms-info-line)",
};

/**
 * The wash of a tinted card: the tone's tint laid over the card's own surface
 * (a gradient of one colour, so the surface shows through the translucent
 * tint) and its line as the border.
 */
export const DMS_TONE_CARD: Record<Tone, string> = {
  neutral:
    "bg-linear-to-b from-(--ui-bg-elevated) to-(--ui-bg-elevated) border-(--ui-border-accented)",
  primary:
    "bg-linear-to-b from-(--dms-accent-tint) to-(--dms-accent-tint) border-(--dms-accent-line)",
  secondary:
    "bg-linear-to-b from-secondary/10 to-secondary/10 border-secondary/35",
  success:
    "bg-linear-to-b from-(--dms-success-tint) to-(--dms-success-tint) border-(--dms-success-line)",
  warning:
    "bg-linear-to-b from-(--dms-warning-tint) to-(--dms-warning-tint) border-(--dms-warning-line)",
  error:
    "bg-linear-to-b from-(--dms-error-tint) to-(--dms-error-tint) border-(--dms-error-line)",
  info: "bg-linear-to-b from-(--dms-info-tint) to-(--dms-info-tint) border-(--dms-info-line)",
};

/** v2 .status: the tone text on a soft tint of it. */
export const DMS_TONE_SOFT: Record<Tone, string> = {
  neutral: "bg-elevated text-muted",
  primary: "bg-(--dms-accent-tint) text-primary",
  secondary: "bg-secondary/12 text-secondary",
  success: "bg-success/12 text-success",
  warning: "bg-warning/12 text-warning",
  error: "bg-error/12 text-error",
  info: "bg-info/12 text-info",
};

/**
 * The solid fills of the v2 badges (the `solid` variant's theme): a count
 * floating over an icon, where a tint would let the icon show through.
 */
export const DMS_TONE_SOLID: Record<Tone, string> = {
  neutral: "bg-inverted text-inverted",
  primary: "bg-(--dms-accent-fill) text-(--dms-accent-on-fill)",
  secondary: "bg-(--ui-color-secondary-400) text-(--ui-color-secondary-950)",
  success: "bg-(--ui-color-success-500) text-(--ui-color-success-950)",
  warning: "bg-(--ui-color-warning-400) text-(--ui-color-warning-950)",
  error: "bg-(--ui-color-error-500) text-(--ui-on-error)",
  info: "bg-(--ui-color-info-400) text-(--ui-color-info-950)",
};

/** Tone as a text color only. */
export const DMS_TONE_TEXT: Record<Tone, string> = {
  neutral: "text-muted",
  primary: "text-primary",
  secondary: "text-secondary",
  success: "text-success",
  warning: "text-warning",
  error: "text-error",
  info: "text-info",
};

/** Tone as a hairline border (outline pills). */
export const DMS_TONE_OUTLINE: Record<Tone, string> = {
  neutral: "border-(--ui-border-accented)",
  primary: "border-(--dms-accent-line)",
  secondary: "border-secondary/35",
  success: "border-(--dms-success-line)",
  warning: "border-(--dms-warning-line)",
  error: "border-(--dms-error-line)",
  info: "border-(--dms-info-line)",
};

/**
 * The text color of a tone given as a plain string (a backend option); empty
 * for a value that is no tone.
 */
export function toneTextClass(tone: string | undefined): string {
  return tone && isDmsTone(tone) && Object.hasOwn(DMS_TONE_TEXT, tone)
    ? DMS_TONE_TEXT[tone]
    : "";
}

const UI_COLOR_NAME = /^[a-z][a-z\d]*(?:-[a-z\d]+)*$/i;

/**
 * The CSS variable of the Nuxt UI colour `name` (`var(--ui-primary)`), or
 * undefined when `name` is no colour name.
 */
export function uiColorVar(name: string | undefined): string | undefined {
  return name && UI_COLOR_NAME.test(name) ? `var(--ui-${name})` : undefined;
}

const HEX_COLOR = /^#[0-9a-f]{6}$/i;

/** `value` when it is a colour field's value (`#1f6feb`), else undefined. */
export function hexColor(value: string | null | undefined): string | undefined {
  return value && HEX_COLOR.test(value) ? value : undefined;
}

/**
 * A tone drawn as an icon well's: neutral, or no tone, is the quiet `muted`
 * well. A summary row coloured by a navigation badge's tone reads it so.
 */
export function iconWellToneOf(tone: Tone | undefined): Tone | "muted" {
  return !tone || tone === "neutral" ? "muted" : tone;
}
