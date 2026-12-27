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

function schemeOf(name: string, query: string): "light" | "dark" | undefined {
  if (name === "variant") return query === "dark" ? "dark" : undefined;
  const match = COLOR_SCHEME.exec(query);
  if (match === null) return undefined;
  return match[1] === undefined ? "light" : "dark";
}

function scopeIn(rule: AtRule, outer: Scope): Scope {
  const scope = { ...outer, depth: outer.depth + 1 };
  const query = rule.params.trim();
  if (rule.name !== "media" && rule.name !== "variant") return scope;
  if (rule.name === "media" && ANY_SCREEN.test(query)) return scope;
  const scheme = schemeOf(rule.name, query);
  return scheme === undefined || (outer.scheme ?? scheme) !== scheme
    ? { ...scope, condition: `@${rule.name} ${query}` }
    : { ...scope, scheme };
}

function isThemeSelector(selector: string): boolean {
  return ROOT.test(selector) || DARK.test(selector);
}

function selectorsOf(rule: Rule, outer: readonly string[]): string[] {
  const selectors = rule.selectors.flatMap((each) => {
    const selector = each.trim();
    if (outer.length === 0) return [selector];
    return outer.map((parent) =>
      selector.includes("&")
        ? selector.replaceAll("&", parent)
        : `${parent} ${selector}`,
    );
  });
  return [...new Set(selectors)].filter(isThemeSelector);
}

function contextsOf(
  selectors: readonly string[],
  scope: Scope,
): ImportContext[] {
  const contexts = selectors.flatMap((selector): ImportContext[] => {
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

function refuseDeep({ depth }: Scope): void {
  if (depth > MAX_DEPTH)
    throw new DesignError([
      {
        message: `nests more than ${MAX_DEPTH} rules deep, the most an import reads`,
      },
    ]);
}

function readRule(
  rule: Container,
  selectors: readonly string[],
  collector: Collector,
  found: Declared[],
  scope: Scope,
): void {
  refuseDeep(scope);
  const contexts = contextsOf(selectors, scope);
  if (contexts.length === 0) return;
  rule.each((child) => {
    if (child instanceof AtRule)
      readRule(child, selectors, collector, found, scopeIn(child, scope));
    if (child instanceof Rule)
      readRule(child, selectorsOf(child, selectors), collector, found, {
        ...scope,
        depth: scope.depth + 1,
      });
    if (!(child instanceof Declaration) || !child.prop.startsWith("--")) return;
    if (scope.condition !== undefined)
      collector.skip(
        `${scope.condition} ${child.prop}`,
        undefined,
        "no-context",
        "applies under a condition, which no DMS context stands for",
      );
    else
      for (const context of contexts)
        found.push({ declaration: child, context, theme: undefined });
  });
}

function visit(
  container: Container,
  collector: Collector,
  found: Declared[],
  scope: Scope,
): void {
  refuseDeep(scope);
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
    if (node instanceof Rule)
      readRule(node, selectorsOf(node, []), collector, found, scope);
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
  const themed = found.filter((each) => each.theme !== undefined);
  const rooted = found.filter((each) => each.theme === undefined);
  return [
    ...themed,
    ...rooted.map((each): Declared =>
      each.context === "base" && darkNames.has(each.declaration.prop)
        ? { ...each, context: "light" }
        : each,
    ),
  ];
}
