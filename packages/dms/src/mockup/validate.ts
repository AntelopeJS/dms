import {
  type BlockOptionSchema,
  type BlockTypeDescriptor,
  GetBlockSchema,
  ValidateBlockOptions,
} from "@antelopejs/interface-dms/base/block-types";
import { DEFAULT_PERIOD_SCOPE } from "@antelopejs/interface-dms/base/period-selector";
import { z } from "zod";
import type {
  Json,
  JsonObject,
  MockupIssue,
  MockupNode,
  MockupWarning,
} from "./model";
import { jsonObjectSchema, jsonSchema, specValueAt, zodIssues } from "./model";
import { unknownKeyWarnings } from "./unknown-keys";
import { invalidValueText, userText, zodIssueText } from "./warning-text";

type OptionsDescription = Record<string, BlockOptionSchema>;

/**
 * Where the options a block's component receives differ from the options its
 * factory takes, which the registry describes and `ValidateBlockOptions`
 * checks. A spec may write either. Most blocks take the same; each adapter
 * covers a factory that serializes its input into another layout: back to the
 * factory's input for validation, forward to the component's layout for the
 * preview, and over its description for the JSON Schema. An omitted conversion
 * leaves its input unchanged.
 */
interface PreviewAdapter {
  applies(descriptor: BlockTypeDescriptor): boolean;
  toComponentOptions?(options: JsonObject): JsonObject;
  toFactoryInput?(
    descriptor: BlockTypeDescriptor,
    options: JsonObject,
    node: MockupNode,
    pointer: string,
    issues: MockupIssue[],
  ): JsonObject;
  describe?(config: OptionsDescription): OptionsDescription;
}

const BLOCK_WIDGET = "block";
const SUPPLIED_BY_CHILD: JsonObject = {};

function blockOptionKeys(config: OptionsDescription): string[] {
  return Object.entries(config)
    .filter(([, option]) => option.ui?.widget === BLOCK_WIDGET)
    .map(([key]) => key);
}

/**
 * An option holding a block (`ChartCard`'s `chart`) reaches the component as
 * the child of that id. The child is checked as its own node, so the option
 * only has to be present.
 */
const blockChildren: PreviewAdapter = {
  applies: (descriptor) => blockOptionKeys(descriptor.config).length > 0,
  toFactoryInput(descriptor, options, node) {
    const supplied = blockOptionKeys(descriptor.config).filter(
      (key) =>
        !Object.hasOwn(options, key) &&
        (node.children ?? []).some((child) => child.id === key),
    );
    if (!supplied.length) return options;
    return {
      ...options,
      ...Object.fromEntries(supplied.map((key) => [key, SUPPLIED_BY_CHILD])),
    };
  },
  describe(config) {
    const children = new Set(blockOptionKeys(config));
    return Object.fromEntries(
      Object.entries(config).filter(([key]) => !children.has(key)),
    );
  },
};

/** The component the `Form` and `ResourceForm` blocks emit. */
export const FORM_COMPONENT = "dms-form-block";
const serializedSectionSchema = z.object({ fieldIds: z.array(z.string()) });
const fieldIdSchema = z.object({ id: z.string() });

const entriesSchema = z.array(jsonSchema);

function entryIds(entries: readonly Json[]): string[] {
  return entries.flatMap((entry) => {
    const parsed = fieldIdSchema.safeParse(entry);
    return parsed.success ? [parsed.data.id] : [];
  });
}

function topLevelFieldIds(options: JsonObject): Set<string> {
  const fields = entriesSchema.safeParse(options.fields);
  return new Set(entryIds(fields.success ? fields.data : []));
}

/**
 * The form as its factory serializes it: each section's own `fields` move,
 * in order, after the form's, and the section names them by id.
 */
function serializeSections(options: JsonObject): JsonObject {
  const sections = z.array(jsonObjectSchema).safeParse(options.sections);
  if (!sections.success) return options;
  const own = entriesSchema.safeParse(options.fields);
  if (!own.success && options.fields !== undefined) return options;
  const fields: Json[] = own.success ? [...own.data] : [];
  const serialized = sections.data.map((section) => {
    const { fields: held, ...rest } = section;
    const entries = entriesSchema.safeParse(held);
    if (!entries.success) return section;
    fields.push(...entries.data);
    return { ...rest, fieldIds: entryIds(entries.data) };
  });
  return { ...options, fields, sections: serialized };
}

const FIELD_IDS: BlockOptionSchema = {
  type: "array",
  items: { type: "string" },
  description: "The ids of the fields in `fields` this section holds.",
};

/**
 * A serialized form keeps every field in `fields` and lists each section's
 * by id (`fieldIds`), where the factory takes the fields inside the section.
 * The fields are checked once, in `fields`; each id must name one of them.
 */
const formSections: PreviewAdapter = {
  applies: (descriptor) => descriptor.componentName === FORM_COMPONENT,
  toComponentOptions: serializeSections,
  toFactoryInput(_descriptor, options, _node, pointer, issues) {
    const sections = z.array(jsonObjectSchema).safeParse(options.sections);
    if (!sections.success) return options;
    const known = topLevelFieldIds(options);
    const adapted = sections.data.map((section, index) => {
      if (Object.hasOwn(section, "fields")) {
        if (Object.hasOwn(section, "fieldIds")) {
          issues.push({
            path: `${pointer}/sections/${index}/fieldIds`,
            message:
              "a section holds its own fields or names them by id, not both",
            ...userText(
              "A section lists fields twice",
              "Keep fields, or fieldIds, not both",
            ),
          });
        }
        return section;
      }
      if (!Object.hasOwn(section, "fieldIds")) return section;
      const { fieldIds, ...rest } = section;
      const serialized = serializedSectionSchema.safeParse({ fieldIds });
      if (!serialized.success) {
        issues.push(
          ...zodIssues(
            `${pointer}/sections/${index}`,
            serialized.error,
            section,
          ),
        );
      }
      serialized.data?.fieldIds.forEach((id, position) => {
        if (known.has(id)) return;
        issues.push({
          path: `${pointer}/sections/${index}/fieldIds/${position}`,
          message: `no field of the form has the id "${id}"`,
          ...userText(
            `No form field has the id "${id}"`,
            "Name a field of the form",
          ),
        });
      });
      return { ...rest, fields: [] };
    });
    return { ...options, sections: adapted };
  },
  describe(config) {
    const sections = Object.hasOwn(config, "sections")
      ? config.sections
      : undefined;
    const section = sections?.items;
    if (!sections || !section?.properties) return config;
    const entries = Object.entries(section.properties).map(
      ([key, option]): [string, BlockOptionSchema] => [
        key,
        key === "fields" ? { ...option, optional: true } : option,
      ],
    );
    const properties = Object.fromEntries([
      ...entries,
      ["fieldIds", FIELD_IDS] satisfies [string, BlockOptionSchema],
    ]);
    return {
      ...config,
      sections: { ...sections, items: { ...section, properties } },
    };
  },
};

type FieldVisitor = (field: JsonObject, at: string) => Json | undefined;

function mapEntry(
  entry: Json,
  at: string,
  visit: FieldVisitor,
): Json | undefined {
  const field = jsonObjectSchema.safeParse(entry);
  if (!field.success) return entry;
  const group = entriesSchema.safeParse(field.data.fields);
  if (!group.success) return visit(field.data, at);
  return {
    ...field.data,
    fields: mapEntries(group.data, `${at}/fields`, visit),
  };
}

function mapEntries(
  entries: readonly Json[],
  at: string,
  visit: FieldVisitor,
): Json[] {
  return entries.flatMap((entry, index) => {
    const mapped = mapEntry(entry, `${at}/${index}`, visit);
    return mapped === undefined ? [] : [mapped];
  });
}

/**
 * Each field of a form, in `fields`, in each section's `fields` and in a
 * group's `fields`, replaced by what `visit` returns for it at its pointer,
 * or dropped when `visit` returns undefined.
 */
export function mapFormFields(
  options: JsonObject,
  pointer: string,
  visit: FieldVisitor,
): JsonObject {
  const fields = entriesSchema.safeParse(options.fields);
  const sections = z.array(jsonObjectSchema).safeParse(options.sections);
  return {
    ...options,
    ...(fields.success && {
      fields: mapEntries(fields.data, `${pointer}/fields`, visit),
    }),
    ...(sections.success && {
      sections: sections.data.map((section, index) => {
        const held = entriesSchema.safeParse(section.fields);
        if (!held.success) return section;
        const at = `${pointer}/sections/${index}/fields`;
        return { ...section, fields: mapEntries(held.data, at, visit) };
      }),
    }),
  };
}

/** What stands for a missing field type once it is refused, so the field is refused once. */
const REFUSED_TYPE: Json = null;

/**
 * A form field with no `type` is refused at its `type`, which the `Form`
 * factory reads, whether or not it writes its component.
 */
const formFieldTypes: PreviewAdapter = {
  applies: (descriptor) => descriptor.componentName === FORM_COMPONENT,
  toFactoryInput: (_descriptor, options, _node, pointer, issues) =>
    mapFormFields(options, pointer, (field, at) => {
      if (Object.hasOwn(field, "type")) return field;
      issues.push({
        path: `${at}/type`,
        message:
          'a form field needs its type, a data type id such as "string", even beside its component',
        ...userText("A form field has no type", "Write its data type id"),
      });
      return { ...field, type: REFUSED_TYPE };
    }),
};

/**
 * A spec may write a form as its component reads it: each field's input in
 * `component`, and the `schema` the factory derives from the fields. Both
 * go back to the factory's input, which has no key for either.
 */
const formComponentLayout: PreviewAdapter = {
  applies: (descriptor) => descriptor.componentName === FORM_COMPONENT,
  toFactoryInput(_descriptor, options, _node, pointer) {
    const { schema: _schema, ...rest } = options;
    return mapFormFields(rest, pointer, (written) => {
      const { component, ...field } = written;
      if (component === undefined || Object.hasOwn(field, "inputComponent"))
        return field;
      return { ...field, inputComponent: component };
    });
  },
};

export const PERIOD_SELECTOR_TYPE = "PeriodSelector";

/**
 * A `PeriodSelector` publishes its period under its `id`, which its factory
 * defaults to {@link DEFAULT_PERIOD_SCOPE}: the scope the page's cards name.
 * A spec that leaves it out gets the same id, so those cards read a period.
 */
const periodScopeId: PreviewAdapter = {
  applies: (descriptor) => descriptor.type === PERIOD_SELECTOR_TYPE,
  toComponentOptions: (options) =>
    Object.hasOwn(options, "id")
      ? options
      : { ...options, id: DEFAULT_PERIOD_SCOPE },
};

const PREVIEW_ADAPTERS: readonly PreviewAdapter[] = [
  blockChildren,
  formFieldTypes,
  formSections,
  formComponentLayout,
  periodScopeId,
];

function adaptersOf(descriptor: BlockTypeDescriptor): PreviewAdapter[] {
  return PREVIEW_ADAPTERS.filter((adapter) => adapter.applies(descriptor));
}

/** The options a spec writes for a block, described for the JSON Schema. */
export function previewOptionsOf(
  descriptor: BlockTypeDescriptor,
): OptionsDescription {
  return adaptersOf(descriptor).reduce(
    (config, adapter) => (adapter.describe ? adapter.describe(config) : config),
    descriptor.config,
  );
}

/**
 * The options the component of `descriptor` receives for the options a spec
 * writes: the layout its factory serializes them into.
 */
export function componentOptionsOf(
  descriptor: BlockTypeDescriptor,
  options: JsonObject,
): JsonObject {
  return adaptersOf(descriptor).reduce(
    (current, adapter) =>
      adapter.toComponentOptions
        ? adapter.toComponentOptions(current)
        : current,
    options,
  );
}

function childIssue(
  descriptor: BlockTypeDescriptor,
  child: MockupNode,
  childType: string | undefined,
): Pick<MockupIssue, "message" | "title" | "hint"> | undefined {
  if (descriptor.container) {
    const allowed = descriptor.allowedChildren;
    if (!allowed || (childType !== undefined && allowed.includes(childType))) {
      return undefined;
    }
    return {
      message: `${descriptor.type} accepts only ${allowed.join(", ")} as children`,
      ...userText(
        `${descriptor.type} refuses this child`,
        `It accepts ${allowed.join(", ")}`,
      ),
    };
  }
  const slots = blockOptionKeys(descriptor.config);
  if (child.id !== undefined && slots.includes(child.id)) return undefined;
  return slots.length
    ? {
        message: `${descriptor.type} takes no children but the ${slots.join(", ")} block`,
        ...userText(
          `${descriptor.type} takes no children`,
          `Only the ${slots.join(", ")} block`,
        ),
      }
    : {
        message: `${descriptor.type} takes no children`,
        ...userText(`${descriptor.type} takes no children`, "Remove the child"),
      };
}

/**
 * Checks the children of a block node against its registered type: a
 * container's `allowedChildren`, and a block that is no container takes only
 * the children its block options name (`ChartCard`'s `chart`). `typeOf`
 * answers the registered type a child resolves to.
 */
export function validateBlockChildren(
  descriptor: BlockTypeDescriptor,
  node: MockupNode,
  pointer: string,
  issues: MockupIssue[],
  typeOf: (child: MockupNode) => string | undefined,
): void {
  (node.children ?? []).forEach((child, index) => {
    const found = childIssue(descriptor, child, typeOf(child));
    if (found) issues.push({ path: `${pointer}/children/${index}`, ...found });
  });
}

/**
 * Where a check of a node's options files what it finds: what breaks the
 * spec, and what it likely does not show as meant. A node a mockup checks as
 * another block type names its own in `blockType`, and `skip` names the
 * top-level keys the mockup reads itself.
 */
interface OptionsReport {
  issues: MockupIssue[];
  warnings: MockupWarning[];
  blockType?: string;
  skip?: ReadonlySet<string>;
}

/**
 * Checks the options of a block node against its registered schema, each
 * issue at its pointer into the spec (`pointer` is the node's options). A
 * key the schema does not declare is a warning: the block draws nothing from
 * it.
 */
export function validateBlockOptions(
  descriptor: BlockTypeDescriptor,
  node: MockupNode,
  options: JsonObject,
  pointer: string,
  report: OptionsReport,
): void {
  const { issues } = report;
  const input = adaptersOf(descriptor).reduce(
    (current, adapter) =>
      adapter.toFactoryInput
        ? adapter.toFactoryInput(descriptor, current, node, pointer, issues)
        : current,
    options,
  );
  const result = ValidateBlockOptions(descriptor.type, input);
  if (result.valid) {
    const schema = GetBlockSchema(descriptor.type);
    if (!schema) return;
    report.warnings.push(
      ...unknownKeyWarnings(
        report.blockType ?? descriptor.type,
        input,
        schema,
        pointer,
        report.skip,
      ),
    );
    return;
  }
  issues.push(
    ...result.issues.map((issue) => ({
      path: `${pointer}${issue.pointer}`,
      message: issue.message,
      ...(issue.zodIssue
        ? zodIssueText(
            issue.zodIssue,
            `${pointer}${issue.pointer}`,
            specValueAt(input, issue.pointer) === undefined,
          )
        : invalidValueText(`${pointer}${issue.pointer}`)),
    })),
  );
}
