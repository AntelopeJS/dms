import { ts } from "ts-morph";

interface Slot {
  node: ts.Node;
  start: number;
  end: number;
  comma?: number;
}

interface Sequence {
  source: string;
  open: number;
  close: number;
  slots: Slot[];
  separator: "," | "";
  gap: string;
}

interface Item {
  slot: Slot | undefined;
  text: string;
}

const CLOSING = new Set([")", "]", "}"]);

function tokensOf(node: ts.Node): ts.Node[] {
  const children = node.getChildren().filter((child) => !ts.isJSDoc(child));
  if (children.length > 0) return children.flatMap(tokensOf);
  return node.getText() === "" ? [] : [node];
}

function codeOf(...nodes: ts.Node[]): string {
  return nodes
    .flatMap(tokensOf)
    .map((token) =>
      ts.isStringLiteralLike(token)
        ? JSON.stringify(token.text)
        : token.getText(),
    )
    .filter(
      (token, index, all) =>
        token !== "," || !CLOSING.has(all[index + 1] ?? ""),
    )
    .join(" ");
}

/** Whether a comment sits on a token of `node`, before it or between two. */
export function hasComments(node: ts.Node): boolean {
  return tokensOf(node).some(
    (token) => token.getFullText().trim() !== token.getText(),
  );
}

function tailAfter(at: number, { source, close }: Sequence, isLast: boolean) {
  const comment = ts
    .getTrailingCommentRanges(source, at)
    ?.findLast(({ end }) => end <= close);
  if (!comment || !(isLast || /^[ \t]*\r?\n/.test(source.slice(comment.end)))) {
    return { end: at, endsInLineComment: false };
  }
  return {
    end: comment.end,
    endsInLineComment: comment.kind === ts.SyntaxKind.SingleLineCommentTrivia,
  };
}

function leadingSpace(text: string): string {
  return /^\s*/.exec(text)?.[0] ?? "";
}

function arrange(before: Sequence, items: Item[]): string {
  const { source, slots, separator } = before;
  let at = before.open;
  const spans = new Map(
    slots.map((slot, index) => {
      const from = at;
      const codeEnd = slot.comma === undefined ? slot.end : slot.comma + 1;
      const tail = tailAfter(codeEnd, before, index === slots.length - 1);
      at = tail.end;
      return [slot, { from, codeEnd, tail }] as const;
    }),
  );
  const [first, second] = slots.map((slot) =>
    leadingSpace(source.slice(spans.get(slot)?.from, slot.start)),
  );
  const firstLead = first ?? "";
  const nextLead = second ?? (firstLead || before.gap);
  const trailingComma = slots.at(-1)?.comma !== undefined;

  const pieces = items.map(({ slot, text }, index) => {
    const comma = index < items.length - 1 || trailingComma ? separator : "";
    const lead = index === 0 ? firstLead : nextLead;
    const span = slot && spans.get(slot);
    if (!span) {
      return { text: `${lead}${text}${comma}`, endsInLineComment: false };
    }
    const above = source.slice(span.from, slot.start);
    const crossed = (slot === slots[0]) !== (index === 0);
    const start = crossed
      ? lead + above.slice(leadingSpace(above).length)
      : above;
    const beforeComma = source.slice(slot.end, slot.comma ?? slot.end);
    const after = source.slice(span.codeEnd, span.tail.end);
    return {
      text: `${start}${text}${beforeComma}${comma}${after}`,
      endsInLineComment: span.tail.endsInLineComment,
    };
  });
  const rest = {
    text: source.slice(at, before.close),
    endsInLineComment: false,
  };
  return [...pieces, rest]
    .map((piece, index, all) =>
      piece.endsInLineComment &&
      !/^[ \t]*\r?\n/.test(all[index + 1]?.text ?? "")
        ? `${piece.text}\n`
        : piece.text,
    )
    .join("");
}

function listSlots(list: ts.NodeArray<ts.Node>): Slot[] {
  return list.map((node, index) => {
    const next = list[index + 1];
    const comma = next
      ? next.pos - 1
      : list.hasTrailingComma
        ? list.end - 1
        : undefined;
    return { node, start: node.getStart(), end: node.end, comma };
  });
}

type Partners = (
  slots: Slot[],
  after: readonly ts.Node[],
) => (Slot | undefined)[];

const byPosition: Partners = (slots, after) =>
  after.map((_, index) => slots[index]);

function byKey(keyOf: (node: ts.Node) => string): Partners {
  return (slots, after) => {
    const free = new Map(slots.map((slot) => [slot, keyOf(slot.node)]));
    return after.map((node) => {
      const key = keyOf(node);
      const slot = slots.find((entry) => free.get(entry) === key);
      if (slot) free.delete(slot);
      return slot;
    });
  };
}

function optionKey(property: ts.Node): string {
  const name = ts.isObjectLiteralElementLike(property)
    ? property.name
    : undefined;
  return name && (ts.isIdentifier(name) || ts.isStringLiteralLike(name))
    ? name.text
    : codeOf(name ?? property);
}

function sharedOptions(before: ts.Node, after: ts.Node): number {
  if (
    !ts.isObjectLiteralExpression(before) ||
    !ts.isObjectLiteralExpression(after)
  ) {
    return 0;
  }
  const options = new Set(before.properties.map((entry) => codeOf(entry)));
  return after.properties.filter((entry) => options.has(codeOf(entry))).length;
}

const byLikeness: Partners = (slots, after) => {
  const same = byKey((node) => codeOf(node))(slots, after);
  const free = new Set(slots.filter((slot) => !same.includes(slot)));
  return same.map((slot, index) => {
    if (slot) return slot;
    const [closest] = [...free]
      .map((entry) => ({
        entry,
        score:
          sharedOptions(entry.node, after[index]) +
          (entry === slots[index] ? 0.5 : 0),
      }))
      .filter(({ score }) => score > 0)
      .toSorted((a, b) => b.score - a.score);
    if (closest) free.delete(closest.entry);
    return closest?.entry;
  });
};

function mergeList(
  parent: ts.Node,
  before: ts.NodeArray<ts.Node>,
  after: ts.NodeArray<ts.Node>,
  partners: Partners,
): string {
  const slots = listSlots(before);
  const paired = partners(slots, after);
  return arrange(
    {
      source: parent.getSourceFile().text,
      open: before.pos,
      close: parent.end - 1,
      slots,
      separator: ",",
      gap: " ",
    },
    after.map((node, index) => {
      const slot = paired[index];
      return { slot, text: slot ? merge(slot.node, node) : node.getText() };
    }),
  );
}

interface CallWithArguments extends ts.Node {
  expression: ts.Expression;
  arguments: ts.NodeArray<ts.Expression>;
}

function isCallWithArguments(node: ts.Node): node is CallWithArguments {
  return (
    ts.isCallExpression(node) ||
    (ts.isNewExpression(node) && node.arguments !== undefined)
  );
}

/** What a call holds between its callee and its arguments, such as `<"id">(`: as `before` writes it, unless its code changed. */
function openingOf(before: CallWithArguments, after: CallWithArguments) {
  const [old, next] = [before, after].map((call) =>
    codeOf(
      ...call
        .getChildren()
        .filter(
          (child) =>
            child.pos >= call.expression.end && child.end <= call.arguments.pos,
        ),
    ),
  );
  const kept = old === next ? before : after;
  return kept
    .getSourceFile()
    .text.slice(kept.expression.end, kept.arguments.pos);
}

function mergeArguments(
  before: CallWithArguments,
  after: CallWithArguments,
): string {
  return `${mergeList(before, before.arguments, after.arguments, byPosition)})`;
}

interface Link extends ts.CallExpression {
  expression: ts.PropertyAccessExpression;
}

function isLink(node: ts.Node): node is Link {
  return (
    ts.isCallExpression(node) &&
    ts.isPropertyAccessExpression(node.expression) &&
    ts.isCallExpression(node.expression.expression)
  );
}

interface Chain {
  root: ts.Node;
  links: Link[];
}

function chainOf(node: ts.Node): Chain {
  const links: Link[] = [];
  let root = node;
  while (isLink(root)) {
    links.unshift(root);
    root = root.expression.expression;
  }
  return { root, links };
}

function dotOf(link: Link): number {
  return link.expression.getChildAt(1).getStart();
}

const byMethodAndId = byKey((node) =>
  isLink(node)
    ? codeOf(node.expression.name, ...node.arguments.slice(0, 1))
    : codeOf(node),
);

function mergeChain(before: ts.Node, after: ts.Node): string {
  const { root, links } = chainOf(before);
  const next = chainOf(after);
  const source = before.getSourceFile().text;
  const slots = links.map((node) => ({
    node,
    start: dotOf(node),
    end: node.end,
  }));
  const paired = byMethodAndId(slots, next.links);
  const calls = arrange(
    {
      source,
      open: root.end,
      close: before.end,
      slots,
      separator: "",
      gap: "",
    },
    next.links.map((link, index) => {
      const slot = paired[index];
      const text =
        slot && isLink(slot.node)
          ? source.slice(slot.start, slot.node.expression.end) +
            openingOf(slot.node, link) +
            mergeArguments(slot.node, link)
          : after.getSourceFile().text.slice(dotOf(link), link.end);
      return { slot, text };
    }),
  );
  return merge(root, next.root) + calls;
}

function isWrapper(
  node: ts.Node,
): node is
  | ts.ParenthesizedExpression
  | ts.AsExpression
  | ts.SatisfiesExpression {
  return (
    ts.isParenthesizedExpression(node) ||
    ts.isAsExpression(node) ||
    ts.isSatisfiesExpression(node)
  );
}

function withPart(node: ts.Node, part: ts.Node, text: string): string {
  const source = node.getSourceFile().text;
  return (
    source.slice(node.getStart(), part.getStart()) +
    text +
    source.slice(part.end, node.end)
  );
}

function merge(before: ts.Node, after: ts.Node): string {
  if (codeOf(before) === codeOf(after)) return before.getText();
  if (isWrapper(before) && before.expression.kind === after.kind) {
    return withPart(before, before.expression, merge(before.expression, after));
  }
  if (
    ts.isObjectLiteralExpression(before) &&
    ts.isObjectLiteralExpression(after)
  ) {
    return `{${mergeList(before, before.properties, after.properties, byKey(optionKey))}}`;
  }
  if (
    ts.isArrayLiteralExpression(before) &&
    ts.isArrayLiteralExpression(after)
  ) {
    return `[${mergeList(before, before.elements, after.elements, byLikeness)}]`;
  }
  if (ts.isPropertyAssignment(before) && ts.isPropertyAssignment(after)) {
    return withPart(
      before,
      before.initializer,
      merge(before.initializer, after.initializer),
    );
  }
  if (isLink(before) || isLink(after)) return mergeChain(before, after);
  if (
    before.kind === after.kind &&
    isCallWithArguments(before) &&
    isCallWithArguments(after)
  ) {
    const callee = merge(before.expression, after.expression);
    const source = before.getSourceFile().text;
    return (
      source.slice(before.getStart(), before.expression.getStart()) +
      callee +
      openingOf(before, after) +
      mergeArguments(before, after)
    );
  }
  return after.getText();
}

function parse(text: string): ts.SourceFile {
  return ts.createSourceFile("code.ts", text, ts.ScriptTarget.Latest, true);
}

function parseExpression(text: string): ts.Expression {
  const [statement] = parse(`(${text}\n)`).statements;
  if (
    !statement ||
    !ts.isExpressionStatement(statement) ||
    !ts.isParenthesizedExpression(statement.expression)
  ) {
    throw new Error("Expected an expression");
  }
  return statement.expression.expression;
}

function parseField(text: string): ts.PropertyDeclaration {
  const [statement] = parse(`class Fields {${text}\n}`).statements;
  const member =
    statement && ts.isClassDeclaration(statement)
      ? statement.members[0]
      : undefined;
  if (!member || !ts.isPropertyDeclaration(member)) {
    throw new Error("Expected a field");
  }
  return member;
}

const byDecoratorName = byKey((node) =>
  ts.isDecorator(node) && ts.isCallExpression(node.expression)
    ? codeOf(node.expression.expression)
    : codeOf(node),
);

function splitField(field: ts.PropertyDeclaration) {
  const decorators = ts.getDecorators(field) ?? [];
  const stackEnd = decorators.at(-1)?.end ?? field.getStart();
  const declaration = tokensOf(field).filter(
    (token) => token.getStart() >= stackEnd,
  );
  return [decorators, declaration] as const;
}

/**
 * The expression `after`, written with the comments and the layout `before` has
 * around the code they share, the comments above it included. A comment goes
 * only with the option, element or call it is about. An expression without
 * comments is replaced by `after` as is.
 */
export function keepComments(before: string, after: string): string {
  const old = parseExpression(before);
  if (!hasComments(old)) return after;
  const above = old.getFullText().slice(0, old.getLeadingTriviaWidth());
  return `${above.trim() && above}${merge(old, parseExpression(after))}`;
}

/** What {@link keepComments} does, for the declaration of a class field and its decorators. */
export function keepFieldComments(before: string, after: string): string {
  const old = parseField(before);
  if (!hasComments(old)) return after;
  const next = parseField(after);
  const [decorators, declaration] = splitField(old);
  const [nextDecorators, nextDeclaration] = splitField(next);
  const slots = decorators.map((node) => ({
    node,
    start: node.getStart(),
    end: node.end,
  }));
  const paired = byDecoratorName(slots, nextDecorators);
  const source = old.getSourceFile().text;
  const stack = arrange(
    {
      source,
      open: old.getStart(),
      close: declaration[0].getStart(),
      slots,
      separator: "",
      gap: " ",
    },
    nextDecorators.map((node, index) => {
      const slot = paired[index];
      const text =
        slot && ts.isDecorator(slot.node)
          ? withPart(
              slot.node,
              slot.node.expression,
              merge(slot.node.expression, node.expression),
            )
          : node.getText();
      return { slot, text };
    }),
  );
  const [kept, start] =
    codeOf(...declaration) === codeOf(...nextDeclaration)
      ? [old, declaration[0].getStart()]
      : [next, nextDeclaration[0].getStart()];
  return (
    source.slice(old.pos, old.getStart()) +
    stack +
    kept.getSourceFile().text.slice(start, kept.end)
  );
}

function namedImportsIn(text: string): [ts.Statement, ts.NamedImports] {
  const [statement] = parse(text).statements;
  const names =
    statement && ts.isImportDeclaration(statement)
      ? statement.importClause?.namedBindings
      : undefined;
  if (!names || !ts.isNamedImports(names)) {
    throw new Error("Expected an import of names");
  }
  return [statement, names];
}

/** What {@link keepComments} does, for the names an import declaration lists; the rest of `before` stays. */
export function keepImportComments(before: string, after: string): string {
  const [declaration, names] = namedImportsIn(before);
  const [, next] = namedImportsIn(after);
  const list = mergeList(
    names,
    names.elements,
    next.elements,
    byKey((node) => codeOf(node)),
  );
  return withPart(declaration, names, `{${list}}`);
}
