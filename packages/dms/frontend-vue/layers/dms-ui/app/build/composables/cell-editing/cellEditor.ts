import type { FormField } from "../../../composables/form/types/field";

/**
 * How an edited cell saves: `type` on Enter, on ArrowUp or ArrowDown, or when
 * the editor loses focus; `pick` as soon as a value is picked (a select, a
 * date); `toggle` as the control toggles, with no editor opened (a switch, a
 * checkbox).
 */
export type CellCommit = "type" | "pick" | "toggle";

/**
 * Where the keyboard goes once a cell saved. `stay` keeps it on the cell
 * (Enter, a pick). `up` and `down` move it to the same column on the row
 * above or below. `leave` means it already left: the focus moved elsewhere
 * or the user clicked outside the cell, so the grid leaves it there.
 */
export type CellMove = "stay" | "up" | "down" | "leave";

/**
 * How the editor opens the picker of an input whose control is a trigger:
 * through the input's `defaultOpen` prop, or by a click on the trigger.
 */
export type CellPickerOpening = "defaultOpen" | "click";

/** How a field is edited in a cell, read from the input its DataType draws. */
export interface CellEditorSpec {
  commit: CellCommit;
  /** Set when the input is a trigger: the editor opens its picker at once. */
  opensPicker?: CellPickerOpening;
}

/** What {@link resolveCellEditor} reads of a field. */
export type CellEditableField = Pick<
  FormField,
  "component" | "disabled" | "readonly" | "localized"
>;

const CELL_EDITORS: ReadonlyMap<string, CellEditorSpec> = new Map([
  ["inputtext", { commit: "type" }],
  ["inputemail", { commit: "type" }],
  ["inputphone", { commit: "type" }],
  ["inputnumber", { commit: "type" }],
  ["inputpercentage", { commit: "type" }],
  ["inputtime", { commit: "type" }],
  ["inputcolor", { commit: "type" }],
  ["inputselect", { commit: "pick", opensPicker: "defaultOpen" }],
  ["datepicker", { commit: "pick", opensPicker: "click" }],
  ["segmentedselect", { commit: "pick" }],
  ["inputswitch", { commit: "toggle" }],
  ["inputcheckbox", { commit: "toggle" }],
]);

/** Input options that make the value a list, which no cell edits. */
const LIST_VALUE_OPTIONS: ReadonlySet<string> = new Set(["multiple", "range"]);

const ARROW_MOVES: ReadonlyMap<string, CellMove> = new Map([
  ["ArrowUp", "up"],
  ["ArrowDown", "down"],
]);

/** `dms-input-text`, `DmsInputText`, `LazyInputText`: all read `inputtext`. */
function registryKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .replace(/^lazy/, "")
    .replace(/^dms/, "");
}

/**
 * How `field` is edited in a cell, from the input its DataType draws, or
 * `undefined` when no cell edits it: it is read-only or localized (one value
 * per language), its input holds a list, or its input is not a simple one (a
 * relation, rich text, code, files, an address, tags).
 */
export function resolveCellEditor(
  field: CellEditableField,
): CellEditorSpec | undefined {
  if (field.disabled || field.readonly || field.localized) return undefined;
  const name = field.component.componentName;
  const spec = name ? CELL_EDITORS.get(registryKey(name)) : undefined;
  if (!spec) return undefined;
  const isList = Object.entries(field.component.options ?? {}).some(
    ([key, value]) => LIST_VALUE_OPTIONS.has(key) && !!value,
  );
  return isList ? undefined : spec;
}

/**
 * The row ArrowUp or ArrowDown sends the edit to, or `undefined` when the key
 * stays the input's. Only a `type` input gives up those arrows, so a number
 * never steps by one in a cell; a select or a date keeps them for its list.
 */
export function cellArrowMove(
  event: KeyboardEvent,
  spec: CellEditorSpec,
): CellMove | undefined {
  if (spec.commit !== "type" || event.isComposing) return undefined;
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
    return undefined;
  return ARROW_MOVES.get(event.key);
}
