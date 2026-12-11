import { isString } from "../../../../dms-core/app/utils/type-check";
import type { ColorChange } from "./designColorEdits";
import type { DesignDocument } from "./designSystem";
import type { DesignChange } from "./designSystemEdits";
import { densityPercent, radiusPx } from "./designSystemView";
import type { SummaryPhrase } from "./mockupVersions";

function colorDescribed(change: ColorChange): string {
  switch (change.kind) {
    case "role":
      return `Point the ${change.role} role at the ${change.palette} palette`;
    case "neutral":
      return change.palette === null
        ? "Give the neutral role and the surfaces back to the DMS default"
        : `Use the ${change.palette} palette for the neutral role and the surfaces`;
    case "seed":
      return `Make the primary and secondary palettes from ${change.hex}`;
    case "role-color":
      return `Make the ${change.role} palette from ${change.hex}`;
    case "shade":
      return `Set step ${change.step} of the ${change.role} palette by hand`;
  }
}

function described(change: DesignChange): string {
  switch (change.kind) {
    case "role":
    case "neutral":
    case "seed":
    case "role-color":
    case "shade":
      return colorDescribed(change);
    case "font":
      return change.stack
        ? `Set the ${change.slot} font to ${change.stack[0] ?? ""}`
        : `Give the ${change.slot} font back to the DMS default`;
    case "radius":
      return `Set the corner radius to ${change.px} px`;
    case "density":
      return `Set the density to ${change.percent} %`;
    case "token":
      return `Set the ${change.path} token in ${change.file}`;
    case "vision":
      return change.text === null
        ? "Remove the brand vision"
        : "Write the brand vision";
    case "logo":
      return change.upload
        ? `Set the ${change.mode} logo`
        : `Remove the ${change.mode} logo`;
    case "atom":
      return change.value === null
        ? `Give the ${change.key} of ${change.atom} ${change.scope} back to its default`
        : `Set the ${change.key} of ${change.atom} ${change.scope} to ${change.value}`;
    case "atoms":
      return change.changes.map(described).join("; ");
    case "start":
      return `Start the design system from ${change.start}`;
  }
}

/** The action design_update logs for `change`, written from the mockup editor's Design system mode, or its undo. */
export function designAction(change: DesignChange, undone: boolean): string {
  const mode =
    change.kind === "atom" || change.kind === "atoms"
      ? "Components mode"
      : "Design system mode";
  const action = `${mode}: ${described(change)}`;
  return undone ? `Undo: ${action}` : action;
}

/** The most phrases the history takes for one version, and the longest value of one. */
const MAX_PHRASES = 20;
const MAX_VALUE_LENGTH = 200;

function phrase(
  kind: string,
  values?: Record<string, string | number>,
): SummaryPhrase {
  return { kind, ...(values && { values }) };
}

function colorPhrases(change: ColorChange): SummaryPhrase[] {
  switch (change.kind) {
    case "role":
      return [phrase("role", { role: change.role, palette: change.palette })];
    case "neutral":
      return [
        change.palette === null
          ? phrase("neutral_default")
          : phrase("neutral", { palette: change.palette }),
      ];
    case "seed":
      return [phrase("seed", { hex: change.hex })];
    case "role-color":
      return [phrase("role_color", { role: change.role, hex: change.hex })];
    case "shade":
      return [phrase("shade", { role: change.role, step: change.step })];
  }
}

function phrasesOf(
  change: DesignChange,
  before: DesignDocument | undefined,
): SummaryPhrase[] {
  switch (change.kind) {
    case "role":
    case "neutral":
    case "seed":
    case "role-color":
    case "shade":
      return colorPhrases(change);
    case "font":
      return [
        change.stack
          ? phrase("font", { slot: change.slot, family: change.stack[0] ?? "" })
          : phrase("font_default", { slot: change.slot }),
      ];
    case "radius":
      return [
        phrase("radius", {
          from: Math.round(radiusPx(before)),
          to: Math.round(change.px),
        }),
      ];
    case "density":
      return [
        phrase("density", {
          from: Math.round(densityPercent(before)),
          to: Math.round(change.percent),
        }),
      ];
    case "token":
      return [phrase("token", { path: change.path, file: change.file })];
    case "vision":
      return [phrase(change.text === null ? "vision_removed" : "vision")];
    case "logo":
      return [
        phrase(change.upload ? "logo" : "logo_removed", { mode: change.mode }),
      ];
    case "atom": {
      const { atom, scope, key, value } = change;
      return [
        value === null
          ? phrase("atom_default", { atom, scope, key })
          : phrase("atom", { atom, scope, key, value }),
      ];
    }
    case "atoms":
      return change.changes.flatMap((inner) => phrasesOf(inner, before));
    case "start":
      return [phrase("start", { start: change.start })];
  }
}

function sendable(phrases: SummaryPhrase[]): boolean {
  return (
    phrases.length <= MAX_PHRASES &&
    phrases.every(({ values }) =>
      Object.values(values ?? {}).every((value) =>
        isString(value)
          ? value.length <= MAX_VALUE_LENGTH
          : Number.isFinite(value),
      ),
    )
  );
}

/**
 * The phrases of the action {@link designAction} logs for `change` made over
 * `before`, to send beside it so any viewer words the version in its own
 * language; undefined when they cannot be sent, and the English action stands.
 */
export function designPhrases(
  change: DesignChange,
  before: DesignDocument | undefined,
): SummaryPhrase[] | undefined {
  const phrases = phrasesOf(change, before);
  return sendable(phrases) ? phrases : undefined;
}

/** The phrases of the undo of a write whose phrases were `done`: "Undo" and then the write taken back. */
export function undoPhrases(
  done: readonly SummaryPhrase[] | undefined,
): SummaryPhrase[] | undefined {
  if (done === undefined || done.length >= MAX_PHRASES) return undefined;
  return [phrase("undo"), ...done];
}

/**
 * The phrases of two writes of one gesture joined into one entry: those of
 * `next`, with the `from` of `first` where both move the same value, so an
 * undo names the whole gesture.
 */
export function joinedPhrases(
  first: readonly SummaryPhrase[] | undefined,
  next: readonly SummaryPhrase[] | undefined,
): SummaryPhrase[] | undefined {
  if (next === undefined) return undefined;
  return next.map((each, index) => {
    const start = first?.[index];
    const from = start?.values?.from;
    return start?.kind === each.kind && from !== undefined && each.values
      ? { ...each, values: { ...each.values, from } }
      : each;
  });
}

/**
 * The phrases a write sends beside its action: those of `change` made over
 * `before`, or, for the undo of a write whose phrases were `taken`, those of
 * that undo.
 */
export function writePhrases(
  change: DesignChange,
  before: DesignDocument | undefined,
  undone: boolean,
  taken: readonly SummaryPhrase[] | undefined,
): SummaryPhrase[] | undefined {
  return undone ? undoPhrases(taken) : designPhrases(change, before);
}
