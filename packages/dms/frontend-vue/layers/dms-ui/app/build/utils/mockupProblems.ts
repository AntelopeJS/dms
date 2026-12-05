import type { MockupBlockType } from "./mockupCatalog";
import type { MockupIssue, MockupWarning } from "./mockup";
import { nodeLabel } from "./mockupOutline";
import {
  ancestorPointers,
  nodeAt,
  warnedNode,
  type MockupSpecDocument,
} from "./mockupSpec";

/** One row of the top bar's Problems group: an issue the compiler cannot build, or a warning. */
export interface MockupProblem {
  severity: "error" | "warning";
  message: string;
  /** The page and the blocks it sits in, as `Orders › Stats › Revenue`; empty when it is on no page. */
  where: string;
  /** The change that clears it, when the backend sent one. */
  fix?: string;
  /** What a click leads to: the page and block it is about. */
  target: MockupWarning;
}

/**
 * A fix as the menu shows it: the backend's sentence up to the JSON patch it
 * quotes, which an author cannot read, with its first letter capitalised.
 */
export function humanFix(fix: string): string {
  if (fix.startsWith("rewrite the fixture as ")) {
    return "Rewrite the fixture to the shape the block reads";
  }
  const quoted = fix.search(/\{\s*"op"/);
  const sentence = (quoted < 0 ? fix : fix.slice(0, quoted))
    .replace(/(?:[\s,:;]|such as|for example|e\.g\.)+$/, "")
    .trim();
  return sentence.charAt(0).toUpperCase() + sentence.slice(1);
}

const MAX_HEADLINE = 90;

/** Headlines for the warning kinds whose backend sentence has no clean cut; each returns undefined when the message is not its kind. */
const HEADLINES: ReadonlyArray<(message: string) => string | undefined> = [
  (message) => {
    const page = /^extends "([^"]+)", which no running module registers/.exec(
      message,
    );
    return page ? `Module page ${page[1]} is not installed` : undefined;
  },
  (message) => {
    const found = /^fixture "([^"]+)" read by (\S+)(?: at \S+)?: (.*)$/s.exec(
      message,
    );
    if (!found) return undefined;
    const [, key, block, problem] = found;
    return /\bmust be\b|\bis missing\b|^the block reads no /.test(problem)
      ? `Fixture ${key} has the wrong shape for ${block}`
      : undefined;
  },
  (message) => {
    const found =
      /^modules: the mockup installs (\S+) \([^)]*\), (which .*)$/s.exec(
        message,
      );
    if (!found) return undefined;
    const [, id, reason] = found;
    if (reason.includes("does not have"))
      return `Module ${id} is not installed`;
    if (reason.includes("disables")) return `Module ${id} is disabled`;
    return `Module ${id} is not running`;
  },
  (message) => {
    const found =
      /^((?:before|after) "[^"]+" names no block [^:]*? declares): /.exec(
        message,
      );
    return found?.[1];
  },
];

/**
 * A warning's message as the menu shows it: one short line saying what is
 * wrong, without the JSON pointer it names, which the row's location already
 * gives, nor a fixture's JSON, the consequence or the second sentence the
 * backend adds for an agent.
 */
export function humanMessage(message: string): string {
  for (const headline of HEADLINES) {
    const short = headline(message);
    if (short !== undefined) return short;
  }
  const line = message
    .replace(/ at (?:\/[^\s:,;]+)+/g, "")
    .split(/, so |; |\. |\n/, 1)[0]
    .trim();
  const colon = line.indexOf(": ");
  return line.length > MAX_HEADLINE && colon > 0 ? line.slice(0, colon) : line;
}

const PATH_SEPARATOR = " › ";

function whereOf(
  pointer: string,
  spec: MockupSpecDocument | undefined,
  catalog: ReadonlyMap<string, MockupBlockType>,
): string {
  const warned = warnedNode(pointer);
  const page = warned ? spec?.pages[warned.page] : undefined;
  if (!warned || !spec || !page) return "";
  const blocks = (warned.node ? ancestorPointers(warned.node) : []).map(
    (ancestor) => {
      const node = nodeAt(spec, ancestor);
      return node ? nodeLabel(node, catalog) : "";
    },
  );
  return [page.title, ...blocks].filter(Boolean).join(PATH_SEPARATOR);
}

/** The issues first, then the warnings, each placed in the spec so a row can name where it is. */
export function mockupProblems(
  issues: readonly MockupIssue[],
  warnings: readonly MockupWarning[],
  spec: MockupSpecDocument | undefined,
  catalog: ReadonlyMap<string, MockupBlockType>,
): MockupProblem[] {
  const issueRows = issues.map((issue): MockupProblem => ({
    severity: "error",
    message: issue.message,
    where: whereOf(issue.path, spec, catalog),
    target: issue,
  }));
  const warningRows = warnings.map((warning): MockupProblem => ({
    severity: "warning",
    message: humanMessage(warning.message),
    where: whereOf(warning.block ?? warning.path, spec, catalog),
    fix: warning.fix === undefined ? undefined : humanFix(warning.fix),
    target: warning,
  }));
  return [...issueRows, ...warningRows];
}
