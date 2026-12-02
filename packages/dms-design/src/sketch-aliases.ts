/**
 * The `--sketch-*` variables of the sketches written before sketches
 * received the public variables, each with the public variable it stands
 * for. A sketch's frame still declares them, and the sketch validator names
 * the public variable to write instead.
 */
export const SKETCH_ALIASES: ReadonlyMap<string, string> = new Map([
  ["--sketch-canvas", "--ui-bg-muted"],
  ["--sketch-surface", "--dms-surface-card"],
  ["--sketch-surface-muted", "--dms-bg-muted"],
  ["--sketch-border", "--ui-border"],
  ["--sketch-text", "--ui-text"],
  ["--sketch-text-strong", "--ui-text-highlighted"],
  ["--sketch-text-muted", "--ui-text-muted"],
  ["--sketch-accent", "--ui-primary"],
  ["--sketch-accent-fill", "--dms-accent-fill"],
  ["--sketch-success", "--ui-success"],
  ["--sketch-error", "--ui-error"],
  ["--sketch-radius", "--dms-radius-card"],
  ["--sketch-font", "--font-sans"],
  ["--sketch-font-mono", "--font-mono"],
]);
