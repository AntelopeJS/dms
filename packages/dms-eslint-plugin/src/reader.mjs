import { cardFrameDebts, cardFrameDeclarationDebts } from "./card-frame.mjs";
import { colourValueDebts } from "./colour-debt.mjs";
import { classDebt, debt, declarationDebts } from "./debt.mjs";
import { emailVariableMessage, isEmailFile } from "./email.mjs";
import { followsExpression } from "./exemptions.mjs";
import { createReporter } from "./reporter.mjs";
import { ringHaloDebts } from "./ring-halos.mjs";
import {
  blocksOf,
  surfaceShadowDebts,
  surfaceShadowDeclarationDebts,
} from "./surface-shadow.mjs";
import { parseStyleText } from "./declarations.mjs";
import { isApplyNode, isDeclarationNode } from "./css-language.mjs";
import { isMaskValue, styleStrings } from "./style-expressions.mjs";
import { writtenText } from "./written-text.mjs";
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
 * @typedef {import("./css-language.mjs").StylesheetNode} StylesheetNode
 * @typedef {{ found: Debt, start: number | undefined, length: number }} Finding
 * @typedef {{ property: string, value: string, start: number | undefined, block?: number }} Declared
 * @typedef {{ known: (name: string) => boolean, email: boolean }} Variables What a file's variable reads are measured against: the names it may read, or in an e-mail, none, because a mail client drops every one.
 */

const TOKEN = /\S+/g;
const CLASS_WRITERS = new Set([
  "no-raw-border-width",
  "no-full-radius",
  "no-mono-outside-code",
]);

/**
 * The rules that read a string or a rule block against the marks of a card or
 * a control: each reads the classes of a string, and the declarations and
 * `@apply` classes of a rule block.
 */
const SURFACE_READERS = [
  {
    classes: surfaceShadowDebts,
    declarations: surfaceShadowDeclarationDebts,
  },
  {
    classes: cardFrameDebts,
    declarations: cardFrameDeclarationDebts,
  },
];

/**
 * The surface findings of each stylesheet's declarations and `@apply`
 * classes, by node: a node reads the other nodes of its rule block.
 *
 * @type {WeakMap<object, Map<object, Finding[]>>}
 */
const stylesheetSurfaces = new WeakMap();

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
  const isCut = (/** @type {RegExpMatchArray} */ match) =>
    (leading && match.index === 0) ||
    (open && (match.index ?? 0) + match[0].length === text.length);
  for (const { index, found } of ringHaloDebts(
    matches.map((match) => match[0]),
  ))
    findings.push({
      found,
      start: startOf(matches[index]),
      length: matches[index][0].length,
    });
  const whole = matches.map((match) => (isCut(match) ? "" : match[0]));
  for (const { classes } of SURFACE_READERS)
    for (const { index, found } of classes(whole))
      findings.push({
        found,
        start: startOf(matches[index]),
        length: matches[index][0].length,
      });
  for (const match of matches) {
    const start = startOf(match);
    const found = classDebt(match[0]);
    const cut = isCut(match);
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
  const written = writtenText(sourceCode, node, text);
  const base = written.start;
  const seen = new Set();
  return colourValueDebts(written.text, variables.email).flatMap(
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
 * @returns {{ index: number, finding: Finding }[]} The surface findings of `declarations`, read with the others of their rule block.
 */
function surfaceDeclarationFindings(declarations) {
  return SURFACE_READERS.flatMap(({ declarations: debts }) =>
    debts(declarations).map(({ index, found }) => {
      const { start, value } = declarations[index];
      const { offset, length } = found.within ?? {
        offset: 0,
        length: value.length,
      };
      return {
        index,
        finding: {
          found,
          start: start === undefined ? undefined : start + offset,
          length,
        },
      };
    }),
  );
}

/**
 * @param {readonly { text: string, start: number, block: number }[]} applies
 * @returns {{ index: number, finding: Finding }[]} The surface findings among `applies`, read with the other classes of their rule block.
 */
function surfaceApplyFindings(applies) {
  return blocksOf(applies).flatMap((indices) => {
    const tokens = indices.map((index) => applies[index].text);
    return SURFACE_READERS.flatMap(({ classes }) =>
      classes(tokens).map(({ index, found }) => {
        const at = indices[index];
        return {
          index: at,
          finding: {
            found,
            start: applies[at].start,
            length: applies[at].text.length,
          },
        };
      }),
    );
  });
}

/**
 * @param {readonly import("./css-language.mjs").CssNode[]} body The declarations and `@apply` classes of a stylesheet, in order.
 * @returns {Map<object, Finding[]>} The surface findings of each node of `body`.
 */
function stylesheetSurfaceFindings(body) {
  /** @type {Map<object, Finding[]>} */
  const byNode = new Map();
  const declarations = body.filter(isDeclarationNode);
  const applies = body.filter(isApplyNode);
  const add = (/** @type {object} */ node, /** @type {Finding} */ finding) =>
    byNode.set(node, [...(byNode.get(node) ?? []), finding]);
  for (const { index, finding } of surfaceDeclarationFindings(declarations))
    add(declarations[index], finding);
  for (const { index, finding } of surfaceApplyFindings(
    applies.map(({ token, range, block }) => ({
      text: token,
      start: range[0],
      block,
    })),
  ))
    add(applies[index], finding);
  return byNode;
}

/**
 * @param {readonly Declared[]} declarations
 * @param {Variables} variables
 * @returns {Finding[]} The debts each of `declarations` has on its own.
 */
function valueFindings(declarations, variables) {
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
 * @param {readonly Declared[]} declarations Every declaration of the text, since a surface debt reads the others of its rule block.
 * @param {Variables} variables
 * @returns {Finding[]} The debts of `declarations`.
 */
function declarationFindings(declarations, variables) {
  return [
    ...valueFindings(declarations, variables),
    ...surfaceDeclarationFindings(declarations).map(({ finding }) => finding),
  ];
}

/**
 * @param {RuleContext} context
 * @param {DesignRule} rule
 * @param {ReadonlySet<object>} [positions] The strings of the script that hold classes, which a `style` key above them does not make CSS.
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
 *   cssDeclaration: (node: DeclarationNode, stylesheet: StylesheetNode) => void,
 *   cssApply: (node: ApplyNode, stylesheet: StylesheetNode) => void,
 * }} The readers that report `rule` for the strings of a file.
 */
export function createReader(context, rule, positions = new Set()) {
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
   * @param {import("./css-language.mjs").CssNode} node
   * @param {import("./css-language.mjs").StylesheetNode} stylesheet
   * @returns {Finding[]} The surface findings of `node`, read with the nodes of its rule block.
   */
  const surfacesOf = (node, stylesheet) => {
    let byNode = stylesheetSurfaces.get(stylesheet);
    if (!byNode) {
      byNode = stylesheetSurfaceFindings(stylesheet.body);
      stylesheetSurfaces.set(stylesheet, byNode);
    }
    return byNode.get(node) ?? [];
  };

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
      const written = writtenText(sourceCode, node, text);
      return declarationFindings(
        parseStyleText(written.text, written.start ?? 0).declarations.map(
          (declaration) => ({
            ...declaration,
            start: written.start === undefined ? undefined : declaration.start,
          }),
        ),
        variables,
      );
    });

  /**
   * @param {Spanned} node
   * @param {string} text
   * @param {string} property
   */
  const declared = (node, text, property) =>
    check("declarations", node, () => {
      const { text: value, start } = writtenText(sourceCode, node, text);
      return declarationFindings([{ property, value, start }], variables);
    });

  /**
   * @param {StyleNode | null | undefined} node
   * @param {string} [property] The property a string of `node` sets, when `node` is one property's value.
   */
  const styleExpression = (node, property) =>
    styleStrings(node, property, (name, value, string) => {
      if (positions.has(string)) return;
      readAsDeclarations.add(string);
      if (name === undefined) declarations(string, value);
      else declared(string, value, name);
    });

  return {
    classes: (node, text, open = false) => {
      if (readAsDeclarations.has(node)) return;
      check("classes", node, () => {
        const written = writtenText(sourceCode, node, text);
        return classFindings(
          written.text,
          written.start,
          variables,
          open,
          followsExpression(node),
        );
      });
    },
    variables: (node, text, open = false) => {
      if (rule !== "no-unknown-variable" || readAsDeclarations.has(node))
        return;
      check("variables", node, () => {
        const written = writtenText(sourceCode, node, text);
        return variableFindings(written.text, written.start, variables, open);
      });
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
          ...surfaceApplyFindings(applies).map(({ finding }) => finding),
        ];
      }),
    cssDeclaration: (node, stylesheet) =>
      check("declarations", node, () => [
        ...valueFindings(
          [{ property: node.property, value: node.value, start: node.start }],
          variables,
        ),
        ...surfacesOf(node, stylesheet),
      ]),
    cssApply: (node, stylesheet) =>
      check("classes", node, () => [
        ...classFindings(node.token, node.range[0], variables),
        ...surfacesOf(node, stylesheet),
      ]),
    styleBinding: (container) => styleExpression(container?.expression),
    styleExpression,
  };
}
