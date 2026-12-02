import type { CompiledDesign } from "../compile";
import type { PublicVariable } from "../public-variables";

const GROUPS: readonly (readonly [string, RegExp])[] = [
  ["Text", /^--ui-text(?:-|$)/u],
  ["Surfaces", /^--ui-bg(?:-|$)/u],
  ["Borders", /^--ui-border(?:-|$)/u],
  ["Roles", /^--ui-(?:primary|secondary|success|info|warning|error)$/u],
  ["On roles", /^--ui-on-/u],
  ["Shape", /^--(?:ui-)?radius(?:-|$)/u],
  ["Type", /^--(?:font|text|leading|tracking|default)(?:-|$)/u],
  ["Data", /^--(?:dms-)?data-/u],
];

function groupOf(name: string): string {
  return GROUPS.find(([, pattern]) => pattern.test(name))?.[0] ?? "Other";
}

function variableLines(variables: readonly PublicVariable[]): string[] {
  const groups = new Map<string, string[]>();
  for (const { name } of variables) {
    const group = groupOf(name);
    groups.set(group, [...(groups.get(group) ?? []), `\`${name}\``]);
  }
  return [...GROUPS.map(([group]) => group), "Other"].flatMap((group) => {
    const names = groups.get(group);
    return names === undefined ? [] : [`- ${group}: ${names.join(", ")}.`];
  });
}

/**
 * The `DESIGN.md` an agent reads before it designs for the project: the
 * compiled design system's `context` (brand, vision in a fence, the palette
 * of each role, the input roles), then its public variables, the only ones a
 * sketch or a custom component may read, grouped by what they style. The
 * variables come by name, without value: an agent picks a role or a
 * variable, never a color. `sections`, Markdown the caller adds such as the
 * component registry, come after the variables, before the closing line.
 */
export function renderDesignMarkdown(
  compiled: CompiledDesign,
  sections: readonly string[] = [],
): string {
  const lines = variableLines(compiled.publicVariables);
  const variables = [
    "## Public variables",
    "",
    "The only variables a sketch or a custom component may read. Any other variable belongs to the DMS and may change.",
    "",
    ...(lines.length === 0 ? ["- None."] : lines),
    "",
    "Pick a color by its role, such as a `tone` prop, or by one of these variables: write no hex, rgb or hsl value, and read no other variable.",
  ].join("\n");
  return `${compiled.context}\n${[variables, ...sections].join("\n\n")}\n\nGenerated from the design system in \`design/\`: change the design system, not this file.\n`;
}
