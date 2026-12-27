import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const INTERFACE_BASE = join(ROOT, "../../interface-dms/src/base");
const LAYER_APP = join(ROOT, "layers/dms-ui/app");
const PACKAGE_DOC = " * @packageDocumentation";

/**
 * Each file of interface-dms's `base/` the layer keeps a copy of, the layer
 * never importing the package. `replace` lists the `[from, to]` texts of the
 * source that the layer reads another way, each found once.
 *
 * A file that holds runtime code beside its types sets `typesOnly`: the copy
 * keeps its imports as `import type` declarations (pruned to the names the copy
 * still uses), its interfaces and type aliases, its exported `as const` arrays
 * and its `export *` of a sibling, each with its TSDoc, and drops the rest.
 * `omit` names the interfaces and type aliases the layer has no use for.
 *
 * @type {{ source: string, copy: string, replace: [string, string][], typesOnly?: { omit: string[] } }[]}
 */
const COPIES = [
  {
    source: "composition-atoms.ts",
    copy: "build/composition/compositionAtoms.generated.ts",
    replace: [],
  },
  {
    source: "block-save.ts",
    copy: "types/block-save.generated.ts",
    replace: [
      [
        'from "./types/composed-text"',
        'from "#dms-core/app/types/composed-text"',
      ],
    ],
  },
  {
    source: "calendar-views.ts",
    copy: "types/calendar-views.generated.ts",
    replace: [
      [
        'from "./types/composed-text"',
        'from "#dms-core/app/types/composed-text"',
      ],
    ],
  },
  {
    source: "calendar-types.ts",
    copy: "types/calendar-types.generated.ts",
    replace: [
      ['from "./block-save"', 'from "./block-save.generated"'],
      [
        'export * from "./calendar-views";',
        'export * from "./calendar-views.generated";',
      ],
      [
        'from "./types/composed-text"',
        'from "#dms-core/app/types/composed-text"',
      ],
      ['from "./types/json"', 'from "#dms-core/app/types/json"'],
      ['from "./types/tone"', 'from "#dms-core/app/types/tone"'],
    ],
  },
  {
    source: "calendar.ts",
    copy: "types/calendar.generated.ts",
    typesOnly: {
      omit: ["CalendarProps", "CalendarEventAction", "CalendarCustomButton"],
    },
    replace: [
      ['from "./block-save"', 'from "./block-save.generated"'],
      ['from "./form-types"', 'from "../composables/form/types/field"'],
      [
        'import type { ActionTargetSerialized } from "./types/action-target";',
        'import type { ActionTarget as ActionTargetSerialized } from "../composables/table-view/types/action-target";',
      ],
      [
        'from "./types/composed-text"',
        'from "#dms-core/app/types/composed-text"',
      ],
      ['from "./types/tone"', 'from "#dms-core/app/types/tone"'],
      [
        'export * from "./calendar-types";',
        'export * from "./calendar-types.generated";',
      ],
      ['} from "./calendar-types";', '} from "./calendar-types.generated";'],
    ],
  },
  {
    source: "internal/field-condition.ts",
    copy: "build/composables/form/fieldCondition.generated.ts",
    replace: [
      [
        'from "../../component-options/form-field"',
        'from "../../../composables/form/types/field"',
      ],
      [
        'from "../../utils/internal/type-check"',
        'from "#dms-core/app/utils/type-check"',
      ],
    ],
  },
  {
    source: "matrix-types.ts",
    copy: "types/matrix.generated.ts",
    replace: [
      ['from "./block-save"', 'from "./block-save.generated"'],
      ['from "./types/json"', 'from "#dms-core/app/types/json"'],
    ],
  },
];

/**
 * @param {string} text
 * @param {string} from
 * @param {string} to
 * @param {string} source
 * @returns {string} `text` with `from` written as `to`.
 * @throws When `from` is not found exactly once.
 */
function replaceOnce(text, from, to, source) {
  const found = text.split(from).length - 1;
  if (found !== 1)
    throw new Error(`${source} holds ${found} matches of ${from}, expected 1`);
  return text.replace(from, () => to);
}

/**
 * @param {ts.Node} node
 * @returns {boolean} Whether `node` is `[...] as const`.
 */
function isConstTuple(node) {
  return (
    ts.isAsExpression(node) &&
    ts.isTypeReferenceNode(node.type) &&
    node.type.typeName.getText() === "const"
  );
}

/**
 * @param {ts.Statement} statement
 * @returns {boolean} Whether `statement` is `export const NAME = ... as const`.
 */
function isExportedConstArray(statement) {
  return (
    ts.isVariableStatement(statement) &&
    !!statement.modifiers?.some(
      (modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword,
    ) &&
    statement.declarationList.declarations.every(
      (declaration) =>
        declaration.initializer !== undefined &&
        isConstTuple(declaration.initializer),
    )
  );
}

/**
 * @param {ts.Statement} statement
 * @returns {boolean} Whether `statement` is `export * from "./sibling"`.
 */
function isReexportOfSibling(statement) {
  return (
    ts.isExportDeclaration(statement) &&
    statement.moduleSpecifier !== undefined &&
    ts.isStringLiteral(statement.moduleSpecifier) &&
    statement.moduleSpecifier.text.startsWith("./")
  );
}

/**
 * @param {ts.ImportDeclaration} declaration
 * @param {Set<string>} used
 * @returns {string | undefined} The `import type` of `declaration` pruned to the names in `used`, none when no name is left.
 */
function prunedImport(declaration, used) {
  const bindings = declaration.importClause?.namedBindings;
  if (!bindings || !ts.isNamedImports(bindings)) return;
  const names = bindings.elements
    .filter((element) => used.has(element.name.text))
    .map((element) => element.getText().replace(/^type /, ""));
  if (!names.length) return;
  const source = declaration.moduleSpecifier.getText();
  if (names.length === 1) return `import type { ${names[0]} } from ${source};`;
  return `import type {\n${names.map((name) => `  ${name},`).join("\n")}\n} from ${source};`;
}

/**
 * @param {string} sourceText
 * @param {string[]} omit
 * @returns {string} The types of `sourceText`: its package doc, the `import type` declarations its kept declarations use, and those declarations with their TSDoc.
 */
export function typesOf(sourceText, omit) {
  const file = ts.createSourceFile(
    "source.ts",
    sourceText,
    ts.ScriptTarget.Latest,
    true,
  );
  const kept = file.statements.filter(
    (statement) =>
      ((ts.isInterfaceDeclaration(statement) ||
        ts.isTypeAliasDeclaration(statement)) &&
        !omit.includes(statement.name.text)) ||
      isExportedConstArray(statement) ||
      isReexportOfSibling(statement),
  );
  /** @type {Set<string>} */
  const used = new Set();
  const collect = (/** @type {ts.Node} */ node) => {
    if (ts.isIdentifier(node)) used.add(node.text);
    ts.forEachChild(node, collect);
  };
  kept.forEach(collect);
  const imports = file.statements
    .filter(ts.isImportDeclaration)
    .map((declaration) => prunedImport(declaration, used))
    .filter((text) => text !== undefined);
  const header = sourceText.slice(0, file.statements[0]?.getStart(file) ?? 0);
  const declarations = kept.map((statement) =>
    sourceText.slice(statement.getFullStart(), statement.getEnd()).trim(),
  );
  return (
    [header.trimEnd(), imports.join("\n"), ...declarations].join("\n\n") + "\n"
  );
}

/**
 * @param {{ source: string, replace: [string, string][], typesOnly?: { omit: string[] } }} entry
 * @param {string} baseDirectory The interface-dms `base/` folder the sources are read from.
 * @returns {string} The text the layer's copy of `entry.source` must hold.
 */
export function expected({ source, replace, typesOnly }, baseDirectory) {
  const header = [
    ` * Copied from interface-dms's \`base/${source}\` by \`pnpm interface-copies\`: edit that file.`,
    " *",
    PACKAGE_DOC,
  ].join("\n");
  const sourceText = readFileSync(join(baseDirectory, source), "utf8");
  const text = typesOnly ? typesOf(sourceText, typesOnly.omit) : sourceText;
  return replace.reduce(
    (copied, [from, to]) => replaceOnce(copied, from, to, source),
    replaceOnce(text, PACKAGE_DOC, header, source),
  );
}

/**
 * Throws when a layer copy differs from the interface-dms file it copies.
 *
 * @param {typeof COPIES} copies
 * @param {{ base: string, app: string }} directories The interface-dms `base/` folder and the layer's `app/` folder.
 */
export function assertInterfaceCopies(
  copies = COPIES,
  directories = { base: INTERFACE_BASE, app: LAYER_APP },
) {
  for (const entry of copies) {
    const copy = join(directories.app, entry.copy);
    if (
      !existsSync(copy) ||
      readFileSync(copy, "utf8") !== expected(entry, directories.base)
    )
      throw new Error(
        `${relative(ROOT, copy)} is out of date: run pnpm interface-copies`,
      );
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const entry of COPIES)
    writeFileSync(join(LAYER_APP, entry.copy), expected(entry, INTERFACE_BASE));
}
