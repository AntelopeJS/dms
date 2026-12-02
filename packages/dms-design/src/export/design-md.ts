import { ROLES, type Role } from "../axes";
import type { DesignSource } from "../read-design";

const GROUPS: readonly (readonly [string, RegExp])[] = [
  ["Text", /^--ui-text(?:-|$)/u],
  ["Surfaces", /^--ui-bg(?:-|$)/u],
  ["Borders", /^--ui-border(?:-|$)/u],
  ["Roles", /^--ui-(?:primary|secondary|success|info|warning|error)$/u],
  ["On roles", /^--ui-on-/u],
  ["Shape", /^--(?:ui-)?radius(?:-|$)/u],
  ["Type", /^--(?:font|text|leading|tracking)(?:-|$)/u],
  ["Data", /^--(?:dms-)?data-/u],
];

const VARIABLE = /^--[\w-]+$/u;

function fenceFor(text: string): string {
  const longest = Math.max(
    0,
    ...(text.match(/`+/gu) ?? []).map((run) => run.length),
  );
  return "`".repeat(Math.max(3, longest + 1));
}

function groupOf(variable: string): string {
  return GROUPS.find(([, pattern]) => pattern.test(variable))?.[0] ?? "Other";
}

function variableLines(publicVariables: readonly string[]): string[] {
  const groups = new Map<string, string[]>();
  for (const variable of [...new Set(publicVariables)]
    .filter((each) => VARIABLE.test(each))
    .sort()) {
    const group = groupOf(variable);
    groups.set(group, [...(groups.get(group) ?? []), variable]);
  }
  return [...GROUPS.map(([name]) => name), "Other"].flatMap((name) => {
    const variables = groups.get(name);
    return variables === undefined
      ? []
      : [
          `- ${name}: ${variables.map((variable) => `\`${variable}\``).join(", ")}.`,
        ];
  });
}

function rolesOf(
  sources: readonly DesignSource[],
): Partial<Record<Role, string>> {
  const roles: Partial<Record<Role, string>> = {};
  for (const source of sources) {
    for (const role of ROLES) {
      const palette = source.envelope.roles?.[role];
      if (palette !== undefined) roles[role] = palette;
    }
  }
  return roles;
}

/**
 * The `DESIGN.md` an agent reads before it designs for the project: the
 * brand, the vision, the palette of each role and the public variables, the
 * only ones a sketch or a custom component may read (D31). Only the
 * variables in `publicVariables` appear, grouped by what they style, with no
 * value: an agent picks a role or a variable, never a color. Its size
 * follows from its inputs: the vision holds 2,000 characters at most, the
 * roles are seven, and each public variable takes one name.
 */
export function renderDesignMarkdown(
  sources: readonly DesignSource[],
  publicVariables: readonly string[],
): string {
  const name = sources.findLast(
    (source) => source.envelope.brand?.name !== undefined,
  )?.envelope.brand?.name;
  const vision =
    sources.findLast((source) => source.vision !== undefined)?.vision?.trim() ??
    "";
  const sections = [
    `# ${name ?? "Design system"}`,
    "Generated from the design system in `design/`: change the design system, not this file.",
  ];
  if (vision !== "") {
    const fence = fenceFor(vision);
    sections.push(
      `## Vision\n\nThe brand vision, as the project wrote it:\n\n${fence}markdown\n${vision}\n${fence}`,
    );
  }
  const roles = rolesOf(sources);
  const rows = ROLES.map(
    (role) => `| ${role} | ${roles[role] ?? "DMS default"} |`,
  );
  sections.push(
    [
      "## Color roles",
      "",
      "Pick a color by its role, such as a `tone` prop, never by its value.",
      "",
      "| Role | Palette |",
      "| --- | --- |",
      ...rows,
    ].join("\n"),
  );
  const lines = variableLines(publicVariables);
  sections.push(
    [
      "## Public variables",
      "",
      "The only variables a sketch or a custom component may read. Any other variable belongs to the DMS and may change.",
      "",
      ...(lines.length === 0 ? ["- None yet."] : lines),
      "",
      "Write no hex, rgb or hsl value, and read no other variable.",
    ].join("\n"),
  );
  return `${sections.join("\n\n")}\n`;
}
