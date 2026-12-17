import { colourValueDebts } from "./colour-debt.mjs";
import { classDebt, debt, declarationDebts } from "./debt.mjs";
import { emailVariableMessage, isEmailFile } from "./email.mjs";
import { followsExpression } from "./exemptions.mjs";
import { createReporter } from "./reporter.mjs";
import { ringHaloDebts } from "./ring-halos.mjs";
import { parseStyleText } from "./declarations.mjs";
import { isMaskValue, styleStrings } from "./style-expressions.mjs";
import { variableReferences } from "./values.mjs";
import {
  declaredVariables,
  knownVariable,
  variableSettings,
} from "./variables.mjs";

/**
 * @typedef {import("./debt.mjs").DesignRule} DesignRule
 * @typedef {import("./debt.mjs").Debt} Debt
 * @typedef {import("eslint").Rule.RuleContext} RuleContext
 * @typedef {import("./template-types.mjs").Spanned} Spanned
 * @typedef {import("./template-types.mjs").TemplateContainer} TemplateContainer
 * @typedef {import("./style-expressions.mjs").StyleNode} StyleNode
 * @typedef {import("./css-language.mjs").DeclarationNode} DeclarationNode
 * @typedef {import("./css-language.mjs").ApplyNode} ApplyNode
 * @typedef {{ found: Debt, start: number | undefined, length: number }} Finding
 * @typedef {{ property: string, value: string, start: number | undefined }} Declared
 * @typedef {{ known: (name: string) => boolean, email: boolean }} Variables What a file's variable reads are measured against: the names it may read, or in an e-mail, none, because a mail client drops every one.
 */

const TOKEN = /\S+/g;
const CLASS_WRITERS = new Set([
  "no-raw-border-width",
  "no-full-radius",
  "no-mono-outside-code",
]);

/**
 * The findings of each kind of reading of a node, which every rule reads
 * instead of reading the node again.
 *
 * @type {Readonly<Record<"classes" | "colour" | "declarations" | "variables", WeakMap<object, Finding[]>>>}
 */
const findingsSharedByRules = {
  classes: new WeakMap(),
  colour: new WeakMap(),
  declarations: new WeakMap(),
  variables: new WeakMap(),
};

/** The strings a declaration reader consumed, which the any-string colour reader leaves alone. */
const readAsDeclarations = new WeakSet();

/**
 * @param {import("eslint").SourceCode} sourceCode
 * @param {Spanned} node
 * @param {string} text
 * @returns {number | undefined} The offset in the file of `text`, when `node` writes it as is.
 */
function offsetOf(sourceCode, node, text) {
  const [from, to] = node.range ?? [0, 0];
  const offset = sourceCode.text.slice(from, to).indexOf(text);
  return offset < 0 ? undefined : from + offset;
}

/**
 * @param {string} text
 * @param {number | undefined} start The offset of `text` in the file.
 * @param {Variables} variables
 * @param {boolean} [open] Whether an expression of the template literal continues `text`, so a name that ends it is cut.
 * @returns {Finding[]} The debts of each variable `text` reads that nothing names, or in an e-mail each one it reads.
 */
function unknownVariables(text, start, variables, open = false) {
  return variableReferences(text)
    .filter(
      ({ name, index }) =>
        (variables.email || !variables.known(name)) &&
        !(open && index + name.length === text.length),
    )
    .map(({ name, index }) => ({
      found: debt(
        "no-unknown-variable",
        variables.email
          ? emailVariableMessage(name, text, index)
          : `'${name}' is no variable of the design: use a token such as --ui-primary, or add it to design/.`,
      ),
      start: start === undefined ? undefined : start + index,
      length: name.length,
    }));
}

/**
 * @param {string} text
 * @param {number | undefined} base The offset of `text` in the file.
 * @param {Variables} variables
 * @param {boolean} [open] Whether an expression of the template literal continues `text`.
 * @returns {Finding[]} The debts of each variable a word of `text` reads that nothing names.
 */
function variableFindings(text, base, variables, open = false) {
  return [...text.matchAll(TOKEN)].flatMap((match) => {
    const index = match.index ?? 0;
    return unknownVariables(
      match[0],
      base === undefined ? undefined : base + index,
      variables,
      open && index + match[0].length === text.length,
    );
  });
}

/**
 * @param {string} text
 * @param {number | undefined} base The offset of `text` in the file.
 * @param {Variables} variables
 * @param {boolean} [open] Whether an expression of the template literal continues `text`.
 * @param {boolean} [leading] Whether an expression of the template literal precedes `text`.
 * @returns {Finding[]} The class debts of `text`; a word an expression cuts is no class of the rules that write the class back.
 */
function classFindings(text, base, variables, open = false, leading = false) {
  /** @type {Finding[]} */
  const findings = [];
  const matches = [...text.matchAll(TOKEN)];
  const startOf = (/** @type {RegExpMatchArray} */ match) =>
    base === undefined ? undefined : base + (match.index ?? 0);
  for (const { index, found } of ringHaloDebts(
    matches.map((match) => match[0]),
  ))
    findings.push({
      found,
      start: startOf(matches[index]),
      length: matches[index][0].length,
    });
  for (const match of matches) {
    const start = startOf(match);
    const found = classDebt(match[0]);
    const cut =
      (leading && match.index === 0) ||
      (open && match.index + match[0].length === text.length);
    if (found && !(cut && CLASS_WRITERS.has(found.rule)))
      findings.push({ found, start, length: match[0].length });
    findings.push(
      ...unknownVariables(
        match[0],
        start,
        variables,
        open && match.index + match[0].length === text.length,
      ),
    );
  }
  return findings;
}

/**
 * @param {import("eslint").SourceCode} sourceCode
 * @param {Variables} variables
 * @param {Spanned} node
 * @param {string} text
 * @returns {Finding[]} One finding for each colour literal of `text`, at the literal when `node` writes `text` as is, otherwise on `node`, once per distinct literal.
 */
function colourFindings(sourceCode, variables, node, text) {
  const base = offsetOf(sourceCode, node, text);
  const seen = new Set();
  return colourValueDebts(text, variables.email).flatMap(
    ({ found, index, length }) => {
      if (base === undefined && seen.has(found.message)) return [];
      seen.add(found.message);
      return [
        {
          found,
          start: base === undefined ? undefined : base + index,
          length: base === undefined ? 0 : length,
        },
      ];
    },
  );
}

/**
 * @param {readonly Declared[]} declarations
 * @param {Variables} variables
 * @returns {Finding[]} The debts of `declarations`.
 */
function declarationFindings(declarations, variables) {
  /** @type {Finding[]} */
  const findings = [];
  for (const { property, value, start } of declarations) {
    findings.push(...unknownVariables(value, start, variables));
    for (const found of declarationDebts(property, value, variables.email)) {
      const { offset, length } = found.within ?? {
        offset: 0,
        length: value.length,
      };
      findings.push({
        found,
        start: start === undefined ? undefined : start + offset,
        length,
      });
    }
  }
  return findings;
}

/**
 * @param {RuleContext} context
 * @param {DesignRule} rule
 * @returns {{
 *   classes: (node: Spanned, text: string, open?: boolean) => void,
 *   variables: (node: Spanned, text: string, open?: boolean) => void,
 *   colour: (node: import("eslint").Rule.Node, text: string) => void,
 *   declarations: (node: Spanned, text: string) => void,
 *   declared: (node: Spanned, text: string, property: string) => void,
 *   literalColour: (node: Spanned, text: string) => void,
 *   styleBinding: (container: TemplateContainer | null) => void,
 *   styleExpression: (node: StyleNode | null | undefined, property?: string) => void,
 *   styleText: (node: Spanned, text: string, base: number, scss?: boolean) => void,
 *   cssDeclaration: (node: DeclarationNode) => void,
 *   cssApply: (node: ApplyNode) => void,
 * }} The readers that report `rule` for the strings of a file.
 */
export function createReader(context, rule) {
  const { sourceCode } = context;
  const fromSettings = knownVariable(variableSettings(context.settings));

  /**
   * @param {string} name
   * @returns {boolean} Whether the design, the settings or the file itself names the variable.
   */
  const known = (name) =>
    fromSettings(name) ||
    declaredVariables(sourceCode, sourceCode.text).has(name);
  const variables = { known, email: isEmailFile(context) };

  const report = createReporter(context, rule, variables.email);

  /**
   * @param {keyof typeof findingsSharedByRules} kind
   * @param {Spanned} node
   * @param {() => Finding[]} compute
   */
  const check = (kind, node, compute) => {
    let findings = findingsSharedByRules[kind].get(node);
    if (!findings) {
      findings = compute();
      findingsSharedByRules[kind].set(node, findings);
    }
    for (const finding of findings) report(node, finding);
  };

  /**
   * @param {Spanned} node
   * @param {string} text
   */
  const declarations = (node, text) =>
    check("declarations", node, () => {
      const base = offsetOf(sourceCode, node, text);
      return declarationFindings(
        parseStyleText(text, base ?? 0).declarations.map((declaration) => ({
          ...declaration,
          start: base === undefined ? undefined : declaration.start,
        })),
        variables,
      );
    });

  /**
   * @param {Spanned} node
   * @param {string} text
   * @param {string} property
   */
  const declared = (node, text, property) =>
    check("declarations", node, () =>
      declarationFindings(
        [{ property, value: text, start: offsetOf(sourceCode, node, text) }],
        variables,
      ),
    );

  /**
   * @param {StyleNode | null | undefined} node
   * @param {string} [property] The property a string of `node` sets, when `node` is one property's value.
   */
  const styleExpression = (node, property) =>
    styleStrings(node, property, (name, value, string) => {
      readAsDeclarations.add(string);
      if (name === undefined) declarations(string, value);
      else declared(string, value, name);
    });

  return {
    classes: (node, text, open = false) => {
      if (readAsDeclarations.has(node)) return;
      check("classes", node, () =>
        classFindings(
          text,
          offsetOf(sourceCode, node, text),
          variables,
          open,
          followsExpression(node),
        ),
      );
    },
    variables: (node, text, open = false) => {
      if (rule !== "no-unknown-variable" || readAsDeclarations.has(node))
        return;
      check("variables", node, () =>
        variableFindings(
          text,
          offsetOf(sourceCode, node, text),
          variables,
          open,
        ),
      );
    },
    colour: (node, text) => {
      if (rule !== "no-hard-colour" || readAsDeclarations.has(node)) return;
      check("colour", node, () =>
        isMaskValue(node)
          ? []
          : colourFindings(sourceCode, variables, node, text),
      );
    },
    declarations,
    declared,
    literalColour: (node, text) => {
      if (rule !== "no-hard-colour") return;
      check("colour", node, () =>
        colourFindings(sourceCode, variables, node, text),
      );
    },
    styleText: (node, text, base, scss = false) =>
      check("declarations", node, () => {
        const { declarations: written, applies } = parseStyleText(text, base, {
          scss,
        });
        return [
          ...declarationFindings(written, variables),
          ...applies.flatMap(({ text: token, start }) =>
            classFindings(token, start, variables),
          ),
        ];
      }),
    cssDeclaration: (node) =>
      check("declarations", node, () =>
        declarationFindings(
          [{ property: node.property, value: node.value, start: node.start }],
          variables,
        ),
      ),
    cssApply: (node) =>
      check("classes", node, () =>
        classFindings(node.token, node.range[0], variables),
      ),
    styleBinding: (container) => styleExpression(container?.expression),
    styleExpression,
  };
}
