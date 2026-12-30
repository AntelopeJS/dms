import type { BlockTypeDescriptor } from "@antelopejs/interface-dms/base/block-types";
import { CreateDataType } from "@antelopejs/interface-dms/base/data-types";
import { registeredDataTypeIds } from "@antelopejs/interface-dms/component-options/internal/data-type-registry";
import { z } from "zod";
import type { Json, JsonObject, MockupIssue } from "./model";
import { jsonObjectSchema, jsonSchema } from "./model";
import { FORM_COMPONENT, mapFormFields } from "./validate";
import { userText } from "./warning-text";

/** A field's input as the form component draws it: by its component's name. */
const inputSchema = jsonObjectSchema.refine(
  ({ componentName }) => z.string().min(1).safeParse(componentName).success,
);

function typeInput(
  type: Json,
  at: string,
  issues: MockupIssue[],
): Json | undefined {
  const id = z.string().safeParse(type);
  if (!id.success) {
    issues.push({
      path: at,
      message:
        'a field\'s type is a data type id: "string", "number", "date"...',
      ...userText(
        "A field's type is not an id",
        "Write a data type id, such as string",
      ),
    });
    return undefined;
  }
  const known = registeredDataTypeIds();
  if (!known.includes(id.data)) {
    issues.push({
      path: at,
      message: `no data type is registered as "${id.data}"; the data types are ${known.join(", ")}`,
      ...userText(
        `Unknown data type "${id.data}"`,
        "Use a registered data type",
      ),
    });
    return undefined;
  }
  try {
    return jsonSchema.parse(
      JSON.parse(JSON.stringify(CreateDataType(id.data).inputComponent())),
    );
  } catch {
    issues.push({
      path: at,
      message: `the data type "${id.data}" gives no input: it needs options a mockup cannot give, so write the field's component`,
      ...userText(
        `Data type "${id.data}" gives no input`,
        "Write the field's component",
      ),
    });
    return undefined;
  }
}

/**
 * The field as the form component reads it, with the `component` the `Form` factory
 * gives it: the one written, else its `inputComponent`, else its data type's
 * input, a written `null` counting as none. A group's fields get theirs. A field left with no input is dropped,
 * its issue reported, since the component cannot draw it.
 */
function withInput(
  field: JsonObject,
  at: string,
  issues: MockupIssue[],
): Json | undefined {
  const {
    inputComponent: _inputComponent,
    component: _component,
    ...rest
  } = field;
  const key =
    (field.component ?? null) === null ? "inputComponent" : "component";
  const input = field[key] ?? null;
  const written = inputSchema.safeParse(input);
  if (written.success) return { ...rest, component: written.data };
  if (input !== null) {
    issues.push({
      path: `${at}/${key}`,
      message: `${key} is an object naming its component, { "componentName": "dms-input-textarea", "options": {} }, not ${JSON.stringify(input)}`,
      ...userText(
        `The field's ${key} names no component`,
        "Write its componentName and options",
      ),
    });
  }
  if (field.type === undefined) return undefined;
  const component = typeInput(field.type, `${at}/type`, issues);
  return component === undefined ? undefined : { ...rest, component };
}

/**
 * The options of a block emitting the form component with an input on every field, in
 * `fields` and in each section's `fields`; other blocks' options as they are.
 * `pointer` is the node's options in the spec.
 */
export function withFieldInputs(
  descriptor: BlockTypeDescriptor,
  options: JsonObject,
  pointer: string,
  issues: MockupIssue[],
): JsonObject {
  if (descriptor.componentName !== FORM_COMPONENT) return options;
  return mapFormFields(options, pointer, (field, at) =>
    withInput(field, at, issues),
  );
}

/**
 * The options of a form drawn read-only, as the real `ResourceForm` draws a
 * row in `view` mode: every field of `fields` and of each section disabled
 * and not required.
 */
export function readOnlyForm(options: JsonObject): JsonObject {
  return mapFormFields(options, "", ({ required: _required, ...rest }) => ({
    ...rest,
    disabled: true,
  }));
}
