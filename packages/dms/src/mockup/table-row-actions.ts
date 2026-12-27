import type { ActionTarget } from "@antelopejs/interface-dms/component-options/action-target";
import { isString } from "@antelopejs/interface-dms/utils/internal/type-check";
import { z } from "zod";
import type { Json, JsonObject, MockupIssue } from "./model";
import { jsonObjectSchema, jsonSchema } from "./model";
import { userText } from "./warning-text";

/** Every action target's `type`, each key required by the target union, and whether it opens a component, which a mockup cannot hold. */
const OPENS_COMPONENT: Record<ActionTarget["type"], boolean> = {
  drawer: true,
  modal: true,
  sidePanel: true,
  page: false,
  external: false,
  quickAction: false,
  api: false,
  exportJob: false,
  download: false,
};

function targetTypes(opensComponent: boolean): ReadonlySet<string> {
  return new Set(
    Object.entries(OPENS_COMPONENT).flatMap(([type, opens]) =>
      opens === opensComponent ? [type] : [],
    ),
  );
}

const TARGET_TYPES = targetTypes(false);
const COMPONENT_TARGET_TYPES = targetTypes(true);

const TARGET_LIST = [...TARGET_TYPES].join(", ");

const entriesSchema = z.array(jsonSchema);

function targetIssue(
  target: Json | undefined,
  at: string,
  noun: string,
): MockupIssue[] {
  const written = jsonObjectSchema.safeParse(target);
  if (!written.success) {
    return [
      {
        path: `${at}/target`,
        message: `a ${noun} needs a target, an object whose type is one of ${TARGET_LIST}`,
        ...userText(`A ${noun} has no target`, "Add a target with a type"),
      },
    ];
  }
  const { type } = written.data;
  if (isString(type) && TARGET_TYPES.has(type)) return [];
  if (isString(type) && COMPONENT_TARGET_TYPES.has(type)) {
    return [
      {
        path: `${at}/target/type`,
        message: `a "${type}" target opens a component, which a mockup cannot hold: open a page of the mockup with { "type": "page", "url": "page:<id>" }`,
        ...userText(
          `A mockup opens no "${type}" target`,
          "Open a page of the mockup instead",
        ),
      },
    ];
  }
  return [
    {
      path: `${at}/target/type`,
      message: `${JSON.stringify(type ?? null)} is not an action target type; the types are ${TARGET_LIST}`,
      ...userText(`Unknown ${noun} target type`, "Use one of the target types"),
    },
  ];
}

/** A popup field takes its input as written: its data type gives it none. */
function confirmFieldIssues(
  confirm: Json | undefined,
  at: string,
): MockupIssue[] {
  const dialog = jsonObjectSchema.safeParse(confirm);
  if (!dialog.success) return [];
  const fields = entriesSchema.safeParse(dialog.data.fields);
  if (!fields.success) return [];
  return fields.data.flatMap((entry, index) => {
    const field = jsonObjectSchema.safeParse(entry);
    if (
      field.success &&
      jsonObjectSchema.safeParse(field.data.inputComponent).success
    ) {
      return [];
    }
    return [
      {
        path: `${at}/confirm/fields/${index}/inputComponent`,
        message: `confirm.fields[${index}] needs an inputComponent, { "componentName": "dms-input-text", "options": {} }: a popup field does not take its input from its type`,
        ...userText("A popup field has no input", "Write its inputComponent"),
      },
    ];
  });
}

/** The targets of a table's toolbar buttons, `customButtons`, the real factory cannot serialize. */
function buttonIssues(
  buttons: Json | undefined,
  pointer: string,
): MockupIssue[] {
  const written = entriesSchema.safeParse(buttons);
  if (!written.success) return [];
  return written.data.flatMap((entry, index) =>
    targetIssue(
      jsonObjectSchema.catch({}).parse(entry).target,
      `${pointer}/customButtons/${index}`,
      "toolbar button",
    ),
  );
}

/** The objects of a table's options that may name a `component` of a module, each with its pointer. */
function componentHolders(options: JsonObject): [string, Json | undefined][] {
  const states = jsonObjectSchema.catch({}).parse(options.emptyStates);
  const displays = entriesSchema.catch([]).parse(options.displays);
  return [
    ["/card", options.card],
    ["/expandable", options.expandable],
    ...Object.entries(states).map(([state, value]): [string, Json] => [
      `/emptyStates/${state}`,
      value,
    ]),
    ...displays.map((value, index): [string, Json] => [
      `/displays/${index}`,
      value,
    ]),
  ];
}

/**
 * What a table's options, as a spec writes them, hold that only code can
 * give: a component drawing a card, a display, an open row or an empty state,
 * and a button or a row action with no target a mockup can open. `pointer` is
 * the table's options.
 */
export function codeOnlyIssues(
  options: JsonObject,
  pointer: string,
): MockupIssue[] {
  const components = componentHolders(options).flatMap(([at, holder]) => {
    const { component } = jsonObjectSchema.catch({}).parse(holder);
    if (component === undefined) return [];
    return [
      {
        path: `${pointer}${at}/component`,
        message:
          "a component is code of a module, which a mockup cannot hold: leave it out, or draw the table with a sketch",
        ...userText(
          "A mockup cannot hold a component here",
          "Remove it, or draw it with a sketch",
        ),
      },
    ];
  });
  return [
    ...components,
    ...buttonIssues(options.customButtons, pointer),
    ...customRowActionIssues(options.rowActions, pointer),
  ];
}

/**
 * What the custom row actions of a table, `rowActions.custom` as a spec
 * writes it, lack for the real factory to serialize them: each action's
 * target and the input of each field its confirmation asks for. `pointer` is
 * the table's options.
 */
function customRowActionIssues(
  rowActions: Json | undefined,
  pointer: string,
): MockupIssue[] {
  const actions = jsonObjectSchema.safeParse(rowActions);
  if (!actions.success) return [];
  const custom = entriesSchema.safeParse(actions.data.custom);
  if (!custom.success) return [];
  return custom.data.flatMap((entry, index) => {
    const at = `${pointer}/rowActions/custom/${index}`;
    const action = jsonObjectSchema.safeParse(entry);
    if (!action.success) {
      return [
        {
          path: at,
          message: "a custom row action is an object: { label, target }",
          ...userText(
            "A row action is not an object",
            "Write it as label and target",
          ),
        },
      ];
    }
    return [
      ...targetIssue(action.data.target, at, "custom row action"),
      ...confirmFieldIssues(action.data.confirm, at),
    ];
  });
}
