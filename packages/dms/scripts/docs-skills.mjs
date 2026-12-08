import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { workflowSkillsDir } from "@antelopejs/agent-skills";

const CHECK_FLAG = "--check";
const FRONTMATTER_FENCE = "---";
const USE_WHEN = "Use when";
const UNREAD_SCALAR_START = /^["'|>]/;
const CODE_SPAN = /(`[^`]*`)/;
const IDENTIFIER =
  /(?<![^\s("])([^\s("]*(?<![a-z])(?:dms|antelopejs)(?![a-z])[^\s"]*?)(?=[),.;:"]*(?:\s|$))/g;

const packageRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const pagePath = join(
  packageRoot,
  "docs",
  "08.ai-and-claude-code",
  "4.coding-agent",
  "2.skill-catalog.md",
);

/**
 * One source of skills and the region of the page it fills. `docs` maps a skill
 * name to the markdown links of the pages that cover it.
 * @type {readonly {
 *   id: string,
 *   dir: string,
 *   callName: (name: string) => string,
 *   reach: string,
 *   docs: Readonly<Record<string, string>>,
 * }[]}
 */
const SOURCES = [
  {
    id: "plugin",
    dir: workflowSkillsDir,
    callName: (name) => `antelopejs:${name}`,
    reach:
      "Claude Code and Codex load these skills when you install the plugin. The in-app assistant loads them itself, from `@antelopejs/agent-skills`, with no plugin.",
    docs: {
      "dms-best-practices":
        "[Best practices](/docs/ai-and-claude-code/coding-agent/best-practices)",
      "dms-pages":
        "[Pages and components](/docs/building/pages-and-components)",
      "dms-builder-mcp":
        "[MCP server](/docs/ai-and-claude-code/mcp-and-tools/mcp-server)",
      "dms-external-database": "[Existing database](/docs/existing-database)",
      "dms-mockup": "[Mockups](/docs/ai-and-claude-code/mockups)",
      "dms-mockup-build": "[Mockups](/docs/ai-and-claude-code/mockups)",
    },
  },
  {
    id: "dms",
    dir: join(packageRoot, "skills"),
    callName: (name) => name,
    reach:
      "Claude Code gets these skills from `agent-skills sync`, which a template's postinstall runs, or which you run with `/antelopejs:sync-skills`. Codex gets them the same way, and the plugin's hooks also run the sync for it. The in-app assistant loads them itself.",
    docs: {
      dms: "[Architecture](/docs/getting-started/architecture)",
      "dms-project":
        "[Project setup](/docs/building/project-setup), [AdonisJS](/docs/getting-started/adonisjs)",
      "dms-module":
        "[Distributable module](/docs/building/distributable-module)",
      "dms-auth":
        "[Auth and permissions](/docs/auth-and-tenancy/auth-and-permissions)",
    },
  },
];

/**
 * The value of a frontmatter key that holds one plain single-line scalar.
 * @param {readonly string[]} lines
 * @param {string} key
 * @param {string} file
 * @returns {string}
 */
function frontmatterValue(lines, key, file) {
  const prefix = `${key}:`;
  const line = lines.find((candidate) => candidate.startsWith(prefix));
  const value = line?.slice(prefix.length).trim();
  if (!value) throw new Error(`${file}: frontmatter has no \`${key}\``);
  if (UNREAD_SCALAR_START.test(value))
    throw new Error(
      `${file}: \`${key}\` is a quoted or block scalar, which this script does not read`,
    );
  return value;
}

/**
 * @param {string} text
 * @returns {string}
 */
function upperFirst(text) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * Reads the `name` and the `description` of a SKILL.md and splits the
 * description at its first `Use when`.
 * @param {string} file
 * @returns {{ name: string, does: string, useWhen: string }}
 */
function readSkill(file) {
  const lines = readFileSync(file, "utf8").split(/\r?\n/);
  const end = lines.indexOf(FRONTMATTER_FENCE, 1);
  if (lines[0] !== FRONTMATTER_FENCE || end === -1)
    throw new Error(`${file}: no frontmatter`);
  const frontmatter = lines.slice(1, end);
  const name = frontmatterValue(frontmatter, "name", file);
  const description = frontmatterValue(frontmatter, "description", file);
  const at = description.indexOf(USE_WHEN);
  if (at === -1)
    throw new Error(`${file}: the description has no \`${USE_WHEN}\``);
  return {
    name,
    does: description.slice(0, at).trim(),
    useWhen: upperFirst(description.slice(at + USE_WHEN.length).trim()),
  };
}

/**
 * Formats a description for a table cell. Outside backtick code spans, a word
 * holding a lowercase `dms` or `antelopejs` names a package, a skill or a path,
 * so it becomes a code span, and `<` and `>` become entities. `|` is escaped
 * everywhere.
 * @param {string} text
 * @returns {string}
 */
function escapeCell(text) {
  return text
    .split(CODE_SPAN)
    .map((part, index) =>
      index % 2 === 1
        ? part
        : part
            .replace(IDENTIFIER, "`$1`")
            .split(CODE_SPAN)
            .map((piece, at) =>
              at % 2 === 1
                ? piece
                : piece.replaceAll("<", "&lt;").replaceAll(">", "&gt;"),
            )
            .join(""),
    )
    .join("")
    .replaceAll("|", "\\|");
}

/**
 * @param {(typeof SOURCES)[number]} source
 * @returns {{ name: string, does: string, useWhen: string }[]}
 */
function readSource(source) {
  const skills = readdirSync(source.dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => readSkill(join(source.dir, entry.name, "SKILL.md")))
    .sort((left, right) => (left.name < right.name ? -1 : 1));
  const names = new Set(skills.map(({ name }) => name));
  const unknown = Object.keys(source.docs).filter((name) => !names.has(name));
  if (unknown.length)
    throw new Error(
      `the docs map of \`${source.id}\` names no skill of ${source.dir}: ${unknown.join(", ")}`,
    );
  return skills;
}

/**
 * @param {(typeof SOURCES)[number]} source
 * @returns {string}
 */
function render(source) {
  const rows = readSource(source).map(({ name, does, useWhen }) => {
    const cells = [
      `\`${source.callName(name)}\``,
      escapeCell(does),
      escapeCell(useWhen),
      source.docs[name] ?? "",
    ];
    return `| ${cells.join(" | ")} |`;
  });
  return [
    source.reach,
    "",
    "| Skill | Does | Use when | Docs |",
    "| --- | --- | --- | --- |",
    ...rows,
  ].join("\n");
}

/**
 * Replaces the text between the markers of `id` and keeps the rest of the page.
 * @param {string} page
 * @param {string} id
 * @param {string} rendering
 * @returns {string}
 */
function fillRegion(page, id, rendering) {
  const start = `<!-- skill-catalog:${id}:start -->`;
  const end = `<!-- skill-catalog:${id}:end -->`;
  for (const marker of [start, end]) {
    const count = page.split(marker).length - 1;
    if (count !== 1)
      throw new Error(`${pagePath} holds ${count} of ${marker}, not one`);
  }
  const from = page.indexOf(start) + start.length;
  const to = page.indexOf(end);
  if (to < from)
    throw new Error(`${pagePath} holds the ${id} markers in reverse order`);
  return `${page.slice(0, from)}\n\n${rendering}\n\n${page.slice(to)}`;
}

/** @returns {string} */
function generate() {
  return SOURCES.reduce(
    (page, source) => fillRegion(page, source.id, render(source)),
    readFileSync(pagePath, "utf8"),
  );
}

try {
  const expected = generate();
  if (process.argv.includes(CHECK_FLAG)) {
    if (readFileSync(pagePath, "utf8") !== expected) {
      console.error(
        `${relative(process.cwd(), pagePath)} is stale: run \`pnpm --dir packages/dms docs:skills\` and commit it`,
      );
      process.exit(1);
    }
  } else {
    writeFileSync(pagePath, expected);
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
