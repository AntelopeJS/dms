import {
  type ClassDeclaration,
  Node,
  type PropertyDeclaration,
  type PropertyDeclarationStructure,
  SyntaxKind,
} from "ts-morph";
import { isBlockInitializer } from "./chain";

/** The declaration a top-level block was written as, so a rewrite keeps it. */
type OriginalStatics = Map<string, PropertyDeclarationStructure>;

interface StaticText {
  name: string;
  initializer: string;
  isVerbatim: boolean;
  needsIndent: boolean;
}

/**
 * The statics `GetPageStructure` reports as blocks — exactly those, including
 * the ones it reports opaque.
 *
 * A static the reader lists but the writer skips can never be preserved: the
 * draft asks to keep it, the writer finds no original under that name and
 * refuses the whole save, so a page holding an imported or computed block
 * becomes unsavable. A static that resolves to something that is not a block at
 * all is not listed either side, and stays untouched.
 */
export function blockStatics(cls: ClassDeclaration): PropertyDeclaration[] {
  return cls
    .getStaticProperties()
    .filter((prop): prop is PropertyDeclaration =>
      Node.isPropertyDeclaration(prop),
    )
    .filter((prop) => !prop.getName().startsWith("_"))
    .filter((prop) => {
      const init = prop.getInitializer();
      return init !== undefined && isBlockInitializer(init);
    });
}

/**
 * Where a member goes to sit before `next`, above the comments about it. The
 * class editor counts a comment on lines of its own as a member.
 */
export function memberPosition(
  cls: ClassDeclaration,
  next: PropertyDeclaration | undefined,
): number {
  const members = cls.getMembersWithComments();
  let position = next ? members.indexOf(next) : members.length;
  while (next && Node.isCommentNode(members[position - 1])) {
    position -= 1;
  }
  return position;
}

function trailingComments(
  prop: PropertyDeclaration,
): { text: string; end: number } | undefined {
  const end = prop.getTrailingCommentRanges().at(-1)?.getEnd();
  return end === undefined
    ? undefined
    : {
        text: prop.getSourceFile().getFullText().slice(prop.getEnd(), end),
        end,
      };
}

/**
 * The declaration each block static was written as, with every comment above
 * it, and after it on its last line, carried verbatim and in order.
 *
 * `getStructure()` reports a doc block in `docs` and ignores a plain line or
 * block comment, which is trivia, so re-inserting from the structure alone
 * leaves the plain comment behind to drift to the bottom of the class. All the
 * comments are taken as `leadingTrivia` and `docs` is cleared: that keeps them
 * together and writes each exactly once, whereas carrying a doc block in both
 * places writes it twice, and again on every later save.
 */
function collectStatics(cls: ClassDeclaration): OriginalStatics {
  const statics: OriginalStatics = new Map();
  for (const prop of blockStatics(cls)) {
    const structure = prop.getStructure();
    const leading = prop
      .getLeadingCommentRanges()
      .map((range) => range.getText())
      .join("\n");
    if (leading) {
      structure.docs = [];
      structure.leadingTrivia = `${leading}\n`;
    }
    const trailing = trailingComments(prop);
    if (trailing) {
      structure.trailingTrivia = trailing.text;
    }
    statics.set(prop.getName(), structure);
  }
  return statics;
}

/**
 * Replace the page's block statics with `texts`, in place of the first one.
 *
 * A property's plain comments, above it or after it on its line, are trivia,
 * not part of the node, so each block and its comments are removed as one span;
 * otherwise they drift to the bottom of the class. Every span is measured
 * before anything is removed and they are removed last first, and nothing reads
 * a node in between, because removing text makes ts-morph forget the whole tree
 * (the class is found again by name).
 *
 * A block already on the page keeps how it was declared (comments, modifiers,
 * type annotation); only the value is replaced. A verbatim value is restored
 * through its raw text range after all printing, since structure printers
 * indent multiline strings.
 */
export function replaceStatics(
  cls: ClassDeclaration,
  texts: StaticText[],
): void {
  const statics = collectStatics(cls);
  const position = memberPosition(cls, blockStatics(cls)[0]);
  const className = cls.getName();
  const sourceFile = cls.getSourceFile();
  const spans = blockStatics(cls).map((prop) => {
    const comments = prop.getLeadingCommentRanges();
    const start = comments[0]?.getPos() ?? prop.getStart();
    return [start, trailingComments(prop)?.end ?? prop.getEnd()] as const;
  });
  for (const [start, end] of [...spans].reverse()) {
    sourceFile.removeText(start, end);
  }
  const written = () =>
    (className ? sourceFile.getClass(className) : undefined) ??
    sourceFile.getClasses()[0];
  const target = written();
  if (!target) {
    return;
  }
  const inserted = target.insertProperties(
    position,
    texts.map((entry) => ({
      ...(statics.get(entry.name) ?? { isStatic: true }),
      name: entry.name,
      initializer: entry.initializer,
    })),
  );
  for (const [index, property] of inserted.entries()) {
    if (!texts[index].isVerbatim) property.formatText();
  }
  const verbatim = inserted.flatMap((property, index) => {
    if (!texts[index].isVerbatim) return [];
    return [
      {
        start: property
          .getFirstChildByKindOrThrow(SyntaxKind.EqualsToken)
          .getEnd(),
        end: property
          .getLastChildByKindOrThrow(SyntaxKind.SemicolonToken)
          .getStart(),
        text: texts[index].initializer.replace(/^(?=\S)/, " "),
      },
    ];
  });
  sourceFile.applyTextChanges(
    verbatim.map((entry) => ({
      span: { start: entry.start, length: entry.end - entry.start },
      newText: entry.text,
    })),
  );
  for (const { name, isVerbatim, needsIndent } of texts) {
    if (isVerbatim && needsIndent) {
      written()?.getStaticPropertyOrThrow(name).formatText();
    }
  }
}
