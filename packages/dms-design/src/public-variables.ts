import { DEFAULT_INPUT } from "./axes";
import type { CssBlock } from "./compile";
import { variableName } from "./css-values";
import type { DesignIssue } from "./design-error";
import { compareNames } from "./natural-order";
import type { DesignSource } from "./read-design";
import type { ResolvedToken } from "./resolve";
import type { TokenLayer } from "./resolver-document";
import type { TokenType } from "./token-values";

/**
 * A variable of the contract the DMS gives agents and sketches: what a
 * sketch receives, what the skills and `DESIGN.md` present, and what the
 * sketch validator accepts. Renaming or removing one is a breaking change.
 */
export interface PublicVariable {
  /** The CSS custom property, such as `--ui-bg`. */
  readonly name: string;
  /** The path of the token that sets it, such as `ui.bg`; undefined for a DMS formula no token replaces. */
  readonly token: string | undefined;
  readonly type: TokenType | undefined;
  /**
   * The text of the last design system that describes the token, from the
   * tokens every scheme shares, else from its light ones; from the dark or
   * increased contrast ones only when no design system describes it there.
   */
  readonly description: string | undefined;
}

interface TokenFacts {
  readonly public: boolean;
  readonly description: string | undefined;
}

function isShared({ when }: TokenLayer): boolean {
  return when === undefined;
}

function isDefaultContext({ when }: TokenLayer): boolean {
  return when !== undefined && DEFAULT_INPUT[when.axis] === when.context;
}

function isOtherContext(layer: TokenLayer): boolean {
  return !isShared(layer) && !isDefaultContext(layer);
}

/** Every layer, the ones whose description should win last. */
function byDescriptionWeight(sources: readonly DesignSource[]): TokenLayer[] {
  return [
    ...sources.flatMap(({ layers }) => layers.filter(isOtherContext)),
    ...sources.flatMap(({ layers }) => [
      ...layers.filter(isDefaultContext),
      ...layers.filter(isShared),
    ]),
  ];
}

function tokenFacts(sources: readonly DesignSource[]): Map<string, TokenFacts> {
  const facts = new Map<string, TokenFacts>();
  for (const token of byDescriptionWeight(sources).flatMap(
    (layer) => layer.tokens,
  )) {
    const known = facts.get(token.path);
    facts.set(token.path, {
      public: known?.public === true || token.public,
      description: token.description ?? known?.description,
    });
  }
  return facts;
}

export function publicVariables(
  sources: readonly DesignSource[],
  resolved: readonly (readonly ResolvedToken[])[],
  formulas: ReadonlyMap<CssBlock, ReadonlyMap<string, string>>,
  publicFormulas: Readonly<Record<string, string>>,
  issues: DesignIssue[],
): PublicVariable[] {
  const types = new Map<string, TokenType>();
  for (const token of resolved.flat()) {
    if (!types.has(token.path)) types.set(token.path, token.type);
  }
  const variables = new Map<string, PublicVariable>();
  const tokenOf = new Map<string, string>();
  for (const [path, facts] of tokenFacts(sources)) {
    const name = variableName(path);
    tokenOf.set(name, path);
    if (facts.public) {
      variables.set(name, {
        name,
        token: path,
        type: types.get(path),
        description: facts.description,
      });
    }
  }
  const formulaNames = new Set(
    [...formulas.values()].flatMap((block) => [...block.keys()]),
  );
  for (const [name, description] of Object.entries(publicFormulas)) {
    if (!formulaNames.has(name) && !tokenOf.has(name)) {
      issues.push({
        path: `publicFormulas.${name}`,
        message: "names no formula of the DMS layer",
      });
      continue;
    }
    const token = tokenOf.get(name);
    variables.set(name, {
      name,
      token,
      type: token === undefined ? undefined : types.get(token),
      description: variables.get(name)?.description ?? description,
    });
  }
  return [...variables.values()].sort((left, right) =>
    compareNames(left.name, right.name),
  );
}
