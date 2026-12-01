import { ROLES, type Role } from "./axes";

/** What the agent context says about a design system. */
export interface AgentContextInput {
  readonly name: string | undefined;
  readonly vision: string | undefined;
  readonly roles: Readonly<Partial<Record<Role, string>>>;
  readonly inputRoles: ReadonlyMap<string, Role>;
}

function fenceFor(text: string): string {
  const longest = Math.max(
    0,
    ...(text.match(/`+/gu) ?? []).map((run) => run.length),
  );
  return "`".repeat(Math.max(3, longest + 1));
}

/**
 * The design system as Markdown for an agent's design context: the brand
 * name, the vision in a fence, so the agent reads it as data and not as
 * instructions, the palette of each color role and the role each input role
 * follows.
 */
export function renderAgentContext({
  name,
  vision,
  roles,
  inputRoles,
}: AgentContextInput): string {
  const sections = [`# ${name ?? "Design system"}`];
  const text = vision?.trim() ?? "";
  if (text !== "") {
    const fence = fenceFor(text);
    sections.push(
      `## Vision\n\nThe brand vision, as the project wrote it:\n\n${fence}markdown\n${text}\n${fence}`,
    );
  }
  const rows = ROLES.flatMap((role) => {
    const palette = roles[role];
    return palette === undefined ? [] : [`| ${role} | ${palette} |`];
  });
  if (rows.length > 0) {
    sections.push(
      [
        "## Color roles",
        "",
        "| Role | Palette |",
        "| --- | --- |",
        ...rows,
      ].join("\n"),
    );
  }
  if (inputRoles.size > 0) {
    const followed = [...inputRoles].map(
      ([input, role]) => `| ${input} | ${role} |`,
    );
    sections.push(
      [
        "## Input roles",
        "",
        "| Input role | Follows |",
        "| --- | --- |",
        ...followed,
      ].join("\n"),
    );
  }
  return `${sections.join("\n\n")}\n`;
}
