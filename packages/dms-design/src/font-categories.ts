/** The kind of letter a font draws, which picks the fonts a stack falls back to. */
export type FontCategory = "sans-serif" | "serif" | "monospace" | "cursive";

/** What a stack that names one font falls back to, by the font's category. */
export const FALLBACK_STACKS: Readonly<
  Record<FontCategory, readonly string[]>
> = {
  "sans-serif": ["ui-sans-serif", "system-ui", "sans-serif"],
  serif: ["ui-serif", "Georgia", "serif"],
  monospace: ["ui-monospace", "SF Mono", "Menlo", "monospace"],
  cursive: ["cursive"],
};

/**
 * The fonts a design can name first without hosting them: the ones the
 * operating systems people use carry (Windows, macOS, iOS), so a device shows
 * them without a download.
 */
export const DEVICE_FONT_FAMILIES = [
  "Arial",
  "Helvetica",
  "Helvetica Neue",
  "Georgia",
  "Times",
  "Times New Roman",
  "Courier",
  "Courier New",
  "Verdana",
  "Tahoma",
  "Trebuchet MS",
  "Segoe UI",
  "SF Pro Text",
  "SF Pro Display",
  "SF Mono",
  "Menlo",
  "Monaco",
  "Consolas",
] as const;
