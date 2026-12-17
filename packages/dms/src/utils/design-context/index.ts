import {
  type CompiledDesign,
  renderDesignMarkdown,
} from "@antelopejs/dms-design";
import { COMPOSITION_ATOMS } from "@antelopejs/interface-dms/base/composition";
import { z } from "zod";
import {
  atomChoices,
  atomLine,
  PRESET_LOOKS,
  stepsLine,
} from "../../implementations/dms-builder/engine/design-choices";
import type { DefinitionRead } from "../named-compositions";

export const COMPOSE_THEN_LIST =
  "Compose a custom part from the registry. When the registry cannot draw part of the request (an illustration, a background, a colour the tones lack), compose the rest and end your reply with the list of what is missing, each with the way to get it: a sketch limited to that part, a new registry component, or the data palette. Never add a sketch on your own. A tone you chose in place of a colour the request names (a gold tier drawn `warning`) is a colour the tones lack: list it, with the tone you used and the data palette as the way to get it (`--dms-data-1` to `--dms-data-8`, the design system's colours for series, segments and tiers).";

export const READ_THE_PREVIEW =
  "Read the preview before you describe it. The answer of each write lists, by path, every node the preview draws as an issue in its place; once a page is built from the mockup, page_verify with `mockup` reads the drawn preview block by block. Describe only what one of them showed, and never write that the preview updated, or how it looks, without having read it.";

interface JsonSchema {
  type?: string;
  enum?: readonly unknown[];
  anyOf?: readonly JsonSchema[];
  items?: JsonSchema;
  properties?: Readonly<Record<string, JsonSchema>>;
  required?: readonly string[];
  description?: string;
  minimum?: number;
  maximum?: number;
  maxItems?: number;
}

const jsonSchema: z.ZodType<JsonSchema> = z.lazy(() =>
  z.object({
    type: z.string().optional(),
    enum: z.array(z.unknown()).optional(),
    anyOf: z.array(jsonSchema).optional(),
    items: jsonSchema.optional(),
    properties: z.record(z.string(), jsonSchema).optional(),
    required: z.array(z.string()).optional(),
    description: z.string().optional(),
    minimum: z.number().optional(),
    maximum: z.number().optional(),
    maxItems: z.number().optional(),
  }),
);

function rangeOf({ minimum, maximum }: JsonSchema): string {
  if (minimum !== undefined && maximum !== undefined) {
    return ` ${minimum} to ${maximum}`;
  }
  if (minimum !== undefined) return ` from ${minimum}`;
  return maximum === undefined ? "" : ` up to ${maximum}`;
}

function describeValue(schema: JsonSchema): string {
  if (schema.description !== undefined) return schema.description;
  if (schema.enum !== undefined) return schema.enum.map(String).join(" | ");
  if (schema.anyOf !== undefined)
    return schema.anyOf.map(describeValue).join(" or ");
  switch (schema.type) {
    case "string":
      return "text";
    case "integer":
      return `whole number${rangeOf(schema)}`;
    case "number":
      return `number${rangeOf(schema)}`;
    case "array": {
      const most =
        schema.maxItems === undefined ? "" : ` (at most ${schema.maxItems})`;
      return `list${most} of ${schema.items ? describeValue(schema.items) : "values"}`;
    }
    case "object": {
      const fields = Object.entries(schema.properties ?? {}).map(
        ([name, field]) =>
          `${name}${schema.required?.includes(name) === true ? "" : "?"}: ${describeValue(field)}`,
      );
      return `{ ${fields.join(", ")} }`;
    }
    default:
      return schema.type ?? "any JSON value";
  }
}

function describeProp(prop: z.ZodType): string {
  return describeValue(jsonSchema.parse(z.toJSONSchema(prop)));
}

function cell(text: string): string {
  return text.replaceAll("|", "\\|").replaceAll("\n", " ");
}

function atomRow(
  name: string,
  contract: {
    description: string;
    props: Readonly<Record<string, z.ZodType>>;
    slots: readonly string[];
  },
): string {
  const props = Object.entries(contract.props)
    .map(([prop, schema]) => `\`${prop}\`: ${describeProp(schema)}`)
    .join("; ");
  const slots = contract.slots.length ? contract.slots.join(", ") : "none";
  return `| \`${name}\` | ${cell(contract.description)} | ${cell(props)} | ${slots} |`;
}

const MAX_DEFAULT_LENGTH = 60;

function definitionRow(
  name: string,
  read: Extract<DefinitionRead, { ok: true }>,
): string {
  const { description, props = {} } = read.definition;
  const listed = Object.entries(props).map(([prop, declared]) => {
    const fallback =
      declared.default === undefined
        ? ""
        : ` (default ${JSON.stringify(declared.default).slice(0, MAX_DEFAULT_LENGTH)})`;
    const what =
      declared.description === undefined ? "" : `: ${declared.description}`;
    return `\`${prop}\`${fallback}${what}`;
  });
  return `| \`${name}\` | ${cell(description ?? "—")} | ${cell(listed.join("; ") || "none")} |`;
}

function namedCompositionRows(
  definitions: ReadonlyMap<string, DefinitionRead>,
): string[] {
  const rows = [...definitions]
    .sort(([left], [right]) => left.localeCompare(right))
    .flatMap(([name, read]) => (read.ok ? [definitionRow(name, read)] : []));
  if (rows.length === 0) return [];
  return [
    "",
    "### Named compositions of the project",
    "",
    'Each is written once in `design/components/<name>.json`, and every block that uses it follows an edit of it: `{ "type": "Composition", "options": { "uses": "<name>", "props": { … } } }`, with only the props it declares.',
    "",
    "| Name | What it is | Props |",
    "| --- | --- | --- |",
    ...rows,
  ];
}

function registrySection(
  namedCompositions: ReadonlyMap<string, DefinitionRead>,
): string {
  return [
    "## Component registry",
    "",
    'A custom part of a page is composed from the registry, never drawn in HTML: a block `{ "type": "Composition", "options": { "tree": <node> } }`. A node is `{ "component", "props", "children", "slots" }`: `component` is a name below, `props` only the props listed, each with a value it allows, `children` nodes or text for the `default` slot, and `slots` `{ "<slot>": [nodes] }` for the other slots listed. Write no HTML, CSS or color value: a color is a `tone`, a gap a `spacing` step. Every write checks the tree, and the preview draws a node out of its contract as an issue in its place.',
    "",
    "| Component | What it is | Props | Slots |",
    "| --- | --- | --- | --- |",
    ...Object.entries(COMPOSITION_ATOMS).map(([name, contract]) =>
      atomRow(name, contract),
    ),
    ...namedCompositionRows(namedCompositions),
  ].join("\n");
}

function atomsSection(): string {
  return [
    "## Design system atoms and presets",
    "",
    'The design system tunes these atoms, set in `theme.components` of design_update as `{ "<atom>": { "<scope>": { "<setting>": "<value>" } } }`. The first value of a named choice is the DMS default, kept until it is set.',
    "",
    ...atomChoices().map((atom) => `- ${atomLine(atom)}`),
    "",
    stepsLine(),
    "",
    "`preset` of design_update starts a design system from a look, before the rest of the update applies over it: the system's theme and tokens become the preset's, its brand and vision stay. Change only what the person asked over it.",
    "",
    "| `preset` | Look |",
    "| --- | --- |",
    "| `dms-default` | no differences from the DMS default |",
    ...Object.entries(PRESET_LOOKS).map(
      ([preset, look]) => `| \`${preset}\` | ${cell(look)} |`,
    ),
  ].join("\n");
}

/**
 * The project's `DESIGN.md`: its design system as `renderDesignMarkdown`
 * writes it, with the component registry generated from `COMPOSITION_ATOMS`
 * and the project's named compositions before the closing line.
 */
export function renderProjectDesignMarkdown(
  compiled: CompiledDesign,
  namedCompositions: ReadonlyMap<string, DefinitionRead>,
): string {
  return renderDesignMarkdown(compiled, [registrySection(namedCompositions)]);
}

export interface DesignContextInput {
  /** Undefined when the project's `design/` does not compile. */
  compiled: CompiledDesign | undefined;
  /** As the mockup validator reads them: one it refuses is left out. */
  namedCompositions: ReadonlyMap<string, DefinitionRead>;
}

/**
 * Markdown for an agent that designs for the project: its `DESIGN.md` with
 * the component registry, or a note that `design/` does not compile and the
 * registry, then the atoms of the design system and the presets, generated
 * from `@antelopejs/dms-design`'s registry and the preset table, then the
 * rules.
 */
export function renderDesignContext({
  compiled,
  namedCompositions,
}: DesignContextInput): string {
  const design =
    compiled === undefined
      ? `The project's \`design/\` does not compile, so its design system is left out here: design_get lists the problems.\n\n${registrySection(namedCompositions)}\n`
      : renderProjectDesignMarkdown(compiled, namedCompositions);
  return [
    design,
    atomsSection(),
    "",
    "## Rules",
    "",
    `- ${COMPOSE_THEN_LIST}`,
    `- ${READ_THE_PREVIEW}`,
    "",
  ].join("\n");
}
