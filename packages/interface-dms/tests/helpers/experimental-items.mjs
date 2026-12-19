import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";

const TAG = "experimental";

const TAG_LINE_START = /^\s*(\/\*\*|\*)?\s*$/;

/**
 * @param {ts.Node} node
 * @returns {boolean} Whether the TSDoc of `node` has an `@experimental` tag that starts a line of the comment.
 */
function isTagged(node) {
  const file = node.getSourceFile();
  return ts.getJSDocTags(node).some((tag) => {
    if (tag.tagName.text !== TAG) return false;
    const start = tag.getStart(file);
    const { line } = file.getLineAndCharacterOfPosition(start);
    const lineStart = file.getPositionOfLineAndCharacter(line, 0);
    return TAG_LINE_START.test(file.text.slice(lineStart, start));
  });
}

/**
 * @param {ts.ClassElement | ts.TypeElement | ts.EnumMember} member
 * @returns {string | undefined} The name of an interface, class or enum member, when it has a plain one.
 */
function memberName(member) {
  const { name } = member;
  return name !== undefined &&
    (ts.isIdentifier(name) || ts.isStringLiteral(name))
    ? name.text
    : undefined;
}

/**
 * @param {ts.Statement} statement
 * @returns {string[]} The names a top-level statement declares.
 */
function declaredNames(statement) {
  if (ts.isVariableStatement(statement)) {
    return statement.declarationList.declarations.flatMap((declaration) =>
      ts.isIdentifier(declaration.name) ? [declaration.name.text] : [],
    );
  }
  return (ts.isInterfaceDeclaration(statement) ||
    ts.isTypeAliasDeclaration(statement) ||
    ts.isClassDeclaration(statement) ||
    ts.isFunctionDeclaration(statement) ||
    ts.isEnumDeclaration(statement)) &&
    statement.name
    ? [statement.name.text]
    : [];
}

/**
 * @param {ts.Statement} statement
 * @returns {(ts.ClassElement | ts.TypeElement | ts.EnumMember)[]} The members of an interface, a class or an enum.
 */
function membersOf(statement) {
  if (
    ts.isInterfaceDeclaration(statement) ||
    ts.isClassDeclaration(statement)
  ) {
    return [...statement.members];
  }
  return ts.isEnumDeclaration(statement) ? [...statement.members] : [];
}

/**
 * The declarations and members that carry an `@experimental` TSDoc tag. A
 * declaration is named by its identifier (`CalendarYearView`), a member by its
 * declaration and its own name (`CalendarEvent.resourceIds`).
 *
 * @param {string} text
 * @param {string} fileName
 * @returns {string[]}
 */
export function experimentalItemsIn(text, fileName = "source.ts") {
  const file = ts.createSourceFile(
    fileName,
    text,
    ts.ScriptTarget.Latest,
    true,
  );
  const items = [];
  for (const statement of file.statements) {
    const [name] = declaredNames(statement);
    if (name === undefined) continue;
    if (isTagged(statement)) items.push(name);
    for (const member of membersOf(statement)) {
      const own = memberName(member);
      if (own !== undefined && isTagged(member)) items.push(`${name}.${own}`);
    }
  }
  return items;
}

/**
 * @param {string} directory
 * @returns {string[]} The `.ts` files under `directory`, `.d.ts` left out.
 */
function sourceFiles(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return entry.name.endsWith(".ts") && !entry.name.endsWith(".d.ts")
      ? [path]
      : [];
  });
}

/**
 * @param {string} directory
 * @returns {string[]} Every experimental item of the sources under `directory`, sorted.
 */
export function experimentalItemsOf(directory) {
  return sourceFiles(directory)
    .flatMap((path) => experimentalItemsIn(readFileSync(path, "utf8"), path))
    .toSorted();
}

/**
 * @param {string} path
 * @returns {string[]} The items a list file holds, one per line.
 */
export function experimentalItemList(path) {
  return readFileSync(path, "utf8").split("\n").filter(Boolean);
}
