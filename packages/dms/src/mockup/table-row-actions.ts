import type { ActionTarget } from "@antelopejs/interface-dms/component-options/action-target";
import { isString } from "@antelopejs/interface-dms/utils/internal/type-check";
import { z } from "zod";
import type { Json, MockupIssue } from "./model";
import { jsonObjectSchema, jsonSchema } from "./model";
import { userText } from "./warning-text";

/** Every action target's `type`, each key required by the target union. */
const TARGET_TYPES: Record<ActionTarget["type"], true> = {
  drawer: true,
  modal: true,
  sidePanel: true,
  page: true,
  external: true,
  quickAction: true,
  api: true,
  exportJob: true,
  download: true,
};

const TARGET_LIST = Object.keys(TARGET_TYPES).join(", ");

const entriesSchema = z.array(jsonSchema);

function targetIssue(target: Json | undefined, at: string): MockupIssue[] {
  const written = jsonObjectSchema.safeParse(target);
  if (!written.success) {
    return [
      {
        path: `${at}/target`,
        message: `a custom row action needs a target, an object whose type is one of ${TARGET_LIST}`,
        ...userText("A row action has no target", "Add a target with a type"),
      },
    ];
  }
  const { type } = written.data;
  if (isString(type) && Object.hasOwn(TARGET_TYPES, type)) return [];
  return [
    {
      path: `${at}/target/type`,
      message: `${JSON.stringify(type ?? null)} is not an action target type; the types are ${TARGET_LIST}`,
      ...userText(
        "Unknown row action target type",
        "Use one of the target types",
      ),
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

/**
 * What the custom row actions of a table, `rowActions.custom` as a spec
 * writes it, lack for the real factory to serialize them: each action's
 * target and the input of each field its confirmation asks for. `pointer` is
 * the table's options.
 */
export function customRowActionIssues(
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
      ...targetIssue(action.data.target, at),
      ...confirmFieldIssues(action.data.confirm, at),
    ];
  });
}
