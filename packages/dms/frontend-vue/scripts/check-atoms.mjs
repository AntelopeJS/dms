import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";

const CARD_FRAME_CLASS = /(?<![\w-])dms-card(?:--[a-z]+)?(?![\w-])/g;

/**
 * @param {{ layersDir: string, sources: { file: string, source: string }[] }} input
 * @returns {string[]} The `dms-card` classes written outside build/atoms/card.ts, as `file:class`.
 */
export function cardFramesOutsideAtom({ layersDir, sources }) {
  const cardAtom = join(layersDir, "dms-ui/app/build/atoms/card.ts");
  return sources.flatMap(({ file, source }) =>
    file === cardAtom
      ? []
      : [...source.matchAll(CARD_FRAME_CLASS)].map(
          (match) => `${relative(layersDir, file)}:${match[0]}`,
        ),
  );
}

/** @param {{ layersDir: string, sources: { file: string, source: string }[] }} input */
export function assertCardFrames(input) {
  assert.deepEqual(
    cardFramesOutsideAtom(input),
    [],
    "Draw a card frame with DMS_CARD from build/atoms/card.ts, which reads ui.card",
  );
}

/**
 * @param {string} source The text of build/atoms/atoms.ts.
 * @returns {ts.ObjectLiteralExpression | undefined} The object `DMS_ATOMS` is.
 */
function atomsLiteral(source) {
  const file = ts.createSourceFile("atoms.ts", source, ts.ScriptTarget.Latest);
  /** @type {ts.ObjectLiteralExpression | undefined} */
  let literal;
  /** @param {ts.Node} node */
  const visit = (node) => {
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.name.text === "DMS_ATOMS"
    ) {
      let value = node.initializer;
      while (
        value &&
        (ts.isSatisfiesExpression(value) || ts.isAsExpression(value))
      )
        value = value.expression;
      if (value && ts.isObjectLiteralExpression(value)) literal = value;
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return literal;
}

/**
 * @param {string} source The text of build/atoms/atoms.ts.
 * @returns {string[]} The keys of `DMS_ATOMS`.
 */
export function atomKeys(source) {
  return (atomsLiteral(source)?.properties ?? []).flatMap((property) =>
    property.name && ts.isIdentifier(property.name) ? [property.name.text] : [],
  );
}

/**
 * @param {string} source The text of build/atoms/atoms.ts.
 * @returns {Map<string, string[]>} The components each atom of `DMS_ATOMS` lists, by atom key.
 */
export function atomComponents(source) {
  /** @type {Map<string, string[]>} */
  const atoms = new Map();
  for (const property of atomsLiteral(source)?.properties ?? []) {
    if (
      !ts.isPropertyAssignment(property) ||
      !ts.isIdentifier(property.name) ||
      !ts.isObjectLiteralExpression(property.initializer)
    )
      continue;
    const components = property.initializer.properties.find(
      (member) =>
        ts.isPropertyAssignment(member) &&
        ts.isIdentifier(member.name) &&
        member.name.text === "components",
    );
    atoms.set(
      property.name.text,
      components &&
        ts.isPropertyAssignment(components) &&
        ts.isArrayLiteralExpression(components.initializer)
        ? components.initializer.elements.flatMap((element) =>
            ts.isStringLiteralLike(element) ? [element.text] : [],
          )
        : [],
    );
  }
  return atoms;
}

/**
 * @param {string[]} keys
 * @param {string} guide The text of the atoms and classes page.
 * @returns {string[]} The keys no row of the guide's tables names in its first column.
 */
export function undocumentedAtomKeys(keys, guide) {
  const firstCells = guide
    .split("\n")
    .filter((line) => line.startsWith("| `"))
    .map((line) => line.split("|")[1] ?? "");
  return keys.filter(
    (key) => !firstCells.some((cell) => cell.includes(`\`${key}\``)),
  );
}

/** @param {{ atoms: string, guide: string }} paths */
export function assertAtomKeysDocumented({ atoms, guide }) {
  const keys = atomKeys(readFileSync(atoms, "utf8"));
  assert.ok(keys.length > 0, "Read the keys of DMS_ATOMS");
  assert.deepEqual(
    undocumentedAtomKeys(keys, readFileSync(guide, "utf8")),
    [],
    "List every key of DMS_ATOMS in the atom markers table of the atoms and classes page",
  );
}
