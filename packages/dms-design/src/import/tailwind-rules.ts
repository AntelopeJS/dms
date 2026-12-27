import { AtRule, type Container, Declaration, type Root, Rule } from "postcss";
import { DesignError } from "../design-error";
import type { Collector } from "./collect";
import { type ImportContext, MAX_DEPTH } from "./proposal";

const ROOT = /^(?::root|:host|html)$/u;
const DARK = /^(?::root|html)?\.dark$|^\[data-theme=["']?dark["']?\]$/u;
const ANY_SCREEN = /^(?:only\s+)?(?:all|screen)$/iu;
const COLOR_SCHEME =
  /^(?:(?:only\s+)?(?:all|screen)\s+and\s+)?\(\s*prefers-color-scheme\s*:\s*(?:(dark)|light)\s*\)$/iu;

interface Scope {
  readonly depth: number;
  readonly scheme?: "light" | "dark";
  readonly condition?: string;
}

function scopeIn(rule: AtRule, outer: Scope): Scope {
  const scope = { ...outer, depth: outer.depth + 1 };
  const query = rule.params.trim();
  if (rule.name !== "media" || ANY_SCREEN.test(query)) return scope;
  const match = COLOR_SCHEME.exec(query);
  const scheme = match?.[1] === undefined ? "light" : "dark";
  return match === null || (outer.scheme ?? scheme) !== scheme
    ? { ...scope, condition: `@media ${query}` }
    : { ...scope, scheme };
}

function contextsOf(rule: Rule, scope: Scope): ImportContext[] {
  const contexts = rule.selectors.flatMap((each): ImportContext[] => {
    const selector = each.trim();
    if (DARK.test(selector)) return ["dark"];
    return ROOT.test(selector) ? [scope.scheme ?? "base"] : [];
  });
  return [...new Set(contexts)];
}

/** A custom property a Tailwind theme declares, with the context it applies in. */
export interface Declared {
  readonly declaration: Declaration;
  readonly context: ImportContext;
  readonly theme: "inline" | "theme" | undefined;
}

function keyframes(collector: Collector, rule: AtRule): void {
  collector.skip(
    `@keyframes ${rule.params}`,
    undefined,
    "not-a-token",
    "animation keyframes: not a design token",
  );
}

function visit(
  container: Container,
  collector: Collector,
  found: Declared[],
  scope: Scope,
): void {
  if (scope.depth > MAX_DEPTH)
    throw new DesignError([
      {
        message: `nests more than ${MAX_DEPTH} rules deep, the most an import reads`,
      },
    ]);
  container.each((node) => {
    if (node instanceof AtRule) {
      if (node.name === "keyframes") keyframes(collector, node);
      else if (node.name === "theme") {
        const theme = /\binline\b/u.test(node.params) ? "inline" : "theme";
        node.each((child) => {
          if (child instanceof Declaration && child.prop.startsWith("--"))
            found.push({ declaration: child, context: "base", theme });
          if (child instanceof AtRule && child.name === "keyframes")
            keyframes(collector, child);
        });
      } else visit(node, collector, found, scopeIn(node, scope));
      return;
    }
    if (!(node instanceof Rule)) return;
    const contexts = contextsOf(node, scope);
    if (contexts.length === 0) return;
    node.each((child) => {
      if (!(child instanceof Declaration) || !child.prop.startsWith("--"))
        return;
      if (scope.condition !== undefined)
        collector.skip(
          `${scope.condition} ${child.prop}`,
          undefined,
          "no-context",
          "applies under a media query, which no DMS context stands for",
        );
      else
        for (const context of contexts)
          found.push({ declaration: child, context, theme: undefined });
    });
  });
}

/** The custom properties of `@theme`, `:root` and `.dark`, each once per theme its selectors and media queries name. */
export function declarations(root: Root, collector: Collector): Declared[] {
  const found: Declared[] = [];
  visit(root, collector, found, { depth: 0 });
  const darkNames = new Set(
    found
      .filter((each) => each.context === "dark")
      .map((each) => each.declaration.prop),
  );
  return found.map((each) =>
    each.context === "base" &&
    each.theme === undefined &&
    darkNames.has(each.declaration.prop)
      ? { ...each, context: "light" }
      : each,
  );
}
