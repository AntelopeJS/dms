import type { ColorChange } from "./designColorEdits";
import type { DesignChange } from "./designSystemEdits";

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
