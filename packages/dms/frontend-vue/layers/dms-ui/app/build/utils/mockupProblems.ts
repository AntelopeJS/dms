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
  const quoted = fix.search(/\{\s*"op"/);
  const sentence = (quoted < 0 ? fix : fix.slice(0, quoted))
    .replace(/(?:[\s,:;]|such as|for example|e\.g\.)+$/, "")
    .trim();
  return sentence.charAt(0).toUpperCase() + sentence.slice(1);
}

/**
 * A warning's message as the menu shows it: what is wrong, without the JSON
 * pointer it names, which the row's location already gives, nor the
 * consequence or the second sentence the backend adds for an agent.
 */
export function humanMessage(message: string): string {
  return message
    .replace(/ at (?:\/[^\s:,;]+)+/g, "")
    .split(/, so |; |\. /, 1)[0]
    .trim();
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
