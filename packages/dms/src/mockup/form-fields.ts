import type { BlockTypeDescriptor } from "@antelopejs/interface-dms/base/block-types";
import { CreateDataType } from "@antelopejs/interface-dms/base/data-types";
import { registeredDataTypeIds } from "@antelopejs/interface-dms/component-options/internal/data-type-registry";
import { z } from "zod";
import type { Json, JsonObject, MockupIssue } from "./model";
import { jsonObjectSchema, jsonSchema } from "./model";
import { FORM_COMPONENT } from "./validate";
import { userText } from "./warning-text";

const entriesSchema = z.array(jsonSchema);
const sectionsSchema = z.array(jsonObjectSchema);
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
  entry: Json,
  at: string,
  issues: MockupIssue[],
): Json | undefined {
  const parsed = jsonObjectSchema.safeParse(entry);
  if (!parsed.success) return entry;
  const field = parsed.data;
  const group = entriesSchema.safeParse(field.fields);
  if (group.success) {
    return { ...field, fields: withInputs(group.data, `${at}/fields`, issues) };
  }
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

function withInputs(
  entries: readonly Json[],
  at: string,
  issues: MockupIssue[],
): Json[] {
  return entries.flatMap((entry, index) => {
    const field = withInput(entry, `${at}/${index}`, issues);
    return field === undefined ? [] : [field];
  });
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
  const fields = entriesSchema.safeParse(options.fields);
  const sections = sectionsSchema.safeParse(options.sections);
  return {
    ...options,
    ...(fields.success && {
      fields: withInputs(fields.data, `${pointer}/fields`, issues),
    }),
    ...(sections.success && {
      sections: sections.data.map((section, index) => {
        const held = entriesSchema.safeParse(section.fields);
        if (!held.success) return section;
        const at = `${pointer}/sections/${index}/fields`;
        return { ...section, fields: withInputs(held.data, at, issues) };
      }),
    }),
  };
}

/** `entry` read-only: a field disabled and not required, a group's fields with it. */
function readOnly(entry: Json): Json {
  const parsed = jsonObjectSchema.safeParse(entry);
  if (!parsed.success) return entry;
  const field = parsed.data;
  const group = entriesSchema.safeParse(field.fields);
  if (group.success) return { ...field, fields: group.data.map(readOnly) };
  const { required: _required, ...rest } = field;
  return { ...rest, disabled: true };
}

/**
 * The options of a form drawn read-only, as the real `ResourceForm` draws a
 * row in `view` mode: every field of `fields` and of each section disabled
 * and not required.
 */
export function readOnlyForm(options: JsonObject): JsonObject {
  const fields = entriesSchema.safeParse(options.fields);
  const sections = sectionsSchema.safeParse(options.sections);
  return {
    ...options,
    ...(fields.success && { fields: fields.data.map(readOnly) }),
    ...(sections.success && {
      sections: sections.data.map((section) => {
        const held = entriesSchema.safeParse(section.fields);
        return held.success
          ? { ...section, fields: held.data.map(readOnly) }
          : section;
      }),
    }),
  };
}
