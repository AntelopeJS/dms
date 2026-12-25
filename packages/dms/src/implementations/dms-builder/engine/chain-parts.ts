import { type CallExpression, type Node, SyntaxKind } from "ts-morph";
import type { BlockTarget } from "./block-target";
import { unwrapExpression } from "./expression";

interface ChainPart {
  text: string;
  child: boolean;
  endsInLineComment: boolean;
}

type ChainSource = Pick<BlockTarget, "chainExpr" | "childCalls">;

function endWithLineComments(node: Node, chain: Node) {
  const comment =
    node.getEnd() < chain.getEnd()
      ? node.getTrailingCommentRanges().at(-1)
      : undefined;
  return {
    end: comment?.getEnd() ?? node.getEnd(),
    endsInLineComment:
      comment?.getKind() === SyntaxKind.SingleLineCommentTrivia,
  };
}

function receiverOf(call: CallExpression): Node {
  return unwrapExpression(call.getExpression())
    .asKindOrThrow(SyntaxKind.PropertyAccessExpression)
    .getExpression();
}

function splitAtChildren({ chainExpr, childCalls }: ChainSource): ChainPart[] {
  const source = chainExpr.getSourceFile().getFullText();
  const parts: ChainPart[] = [];
  let start = chainExpr.getStart();
  const cut = (node: Node, child: boolean) => {
    const { end, endsInLineComment } = endWithLineComments(node, chainExpr);
    parts.push({ text: source.slice(start, end), child, endsInLineComment });
    start = end;
  };
  for (const call of childCalls) {
    cut(receiverOf(call), false);
    cut(call, true);
  }
  cut(chainExpr, false);
  return parts;
}

function joinOutsideComments(parts: ChainPart[]): string {
  return parts
    .filter((part) => part.text !== "")
    .map(({ text, endsInLineComment }, index, kept) =>
      endsInLineComment && !/^[ \t]*\r?\n/.test(kept[index + 1]?.text ?? "")
        ? `${text}\n`
        : text,
    )
    .join("");
}

export class ContainerChildren {
  private readonly parts: ChainPart[];

  constructor(private readonly target: ChainSource) {
    this.parts = splitAtChildren(target);
  }

  public get count(): number {
    return this.positions().length;
  }

  public take(index: number): ChainPart {
    return this.parts.splice(this.positions()[index], 1)[0];
  }

  public put(index: number, part: ChainPart): void {
    const positions = this.positions();
    const position =
      positions[index] ?? (positions.at(-1) ?? this.parts.length - 1) + 1;
    this.parts.splice(position, 0, part);
  }

  public add(index: number, args: string): void {
    const positions = this.positions();
    const neighbour = this.parts[positions[index] ?? positions.at(-1) ?? -1];
    const lead = /^\s*/.exec(neighbour?.text ?? "")?.[0] ?? "";
    this.put(index, {
      text: `${lead}.child(${args})`,
      child: true,
      endsInLineComment: false,
    });
  }

  public write(): void {
    this.target.chainExpr.replaceWithText((writer) => {
      writer.queueIndentationLevel(0);
      writer.write(joinOutsideComments(this.parts));
    });
  }

  private positions(): number[] {
    return this.parts.flatMap((part, at) => (part.child ? [at] : []));
  }
}
