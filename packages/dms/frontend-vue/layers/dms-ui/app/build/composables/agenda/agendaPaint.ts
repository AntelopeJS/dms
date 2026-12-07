import type { AgendaColor } from "../../../types/full-agenda.generated";
import type { Tone } from "#dms-core/app/types/tone";
import type { AgendaPaint } from "./agendaModel";

const TONES: ReadonlySet<string> = new Set<Tone>([
  "neutral",
  "primary",
  "secondary",
  "success",
  "warning",
  "error",
  "info",
]);

/** A neutral tone has no `--ui-neutral` colour of its own: its accented border reads as one. */
const TONE_COLORS: Partial<Record<Tone, string>> = {
  neutral: "var(--ui-text-muted)",
};

export const DEFAULT_AGENDA_COLOR: AgendaColor = "primary";
const TINT_PERCENT = 14;
const TEXT_PERCENT = 70;

export function isAgendaTone(color: string): color is Tone {
  return TONES.has(color);
}

/** The forms of a CSS colour the contract names: a hex, `rgb()`, `hsl()`, `oklch()` or a custom property. */
const CSS_COLOR =
  /^(?:#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})|(?:rgba?|hsla?|oklch)\([^()]*(?:\([^()]*\)[^()]*)*\)|var\(--[\w-]+(?:,.*)?\))$/i;

/**
 * A colour as CSS: a tone (any case) as its `--ui-<tone>` variable, a CSS
 * colour or a custom property as written; anything else (a typo, an unknown
 * name) falls back to the primary tone, so the event keeps a tint and a bar.
 */
export function agendaColorCss(color: string | undefined): string {
  const value = (color ?? DEFAULT_AGENDA_COLOR).trim();
  const tone = value.toLowerCase();
  if (isAgendaTone(tone)) return TONE_COLORS[tone] ?? `var(--ui-${tone})`;
  if (CSS_COLOR.test(value)) return value;
  return agendaColorCss(DEFAULT_AGENDA_COLOR);
}

const paintCache = new Map<string, AgendaPaint>();

/**
 * How an event of `color` is painted: a light tint of it behind its text,
 * the colour itself on its edge, and a text mixed toward the theme's
 * strongest text so it reads in both modes.
 */
export function agendaPaint(color: AgendaColor | undefined): AgendaPaint {
  const key = color ?? DEFAULT_AGENDA_COLOR;
  const cached = paintCache.get(key);
  if (cached) return cached;
  const css = agendaColorCss(key);
  const paint: AgendaPaint = {
    background: `color-mix(in oklab, ${css} ${TINT_PERCENT}%, var(--ui-bg))`,
    bar: css,
    text: `color-mix(in oklab, ${css} ${TEXT_PERCENT}%, var(--ui-text-highlighted))`,
  };
  paintCache.set(key, paint);
  return paint;
}
