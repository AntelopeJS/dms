import { z } from "zod";
import type { JsonValue } from "../../../../dms-core/app/types/json";
import type { AtomMark } from "../atoms/marker";

const nodeSchema = z.looseObject({
  component: z.string(),
  props: z.record(z.string(), z.json()).optional().catch(undefined),
  children: z.array(z.json()).optional().catch(undefined),
  slots: z.record(z.string(), z.array(z.json())).optional().catch(undefined),
});

type Props = Readonly<Record<string, JsonValue>>;

const word = (value: JsonValue | undefined, fallback: string): string =>
  z.string().catch(fallback).parse(value);

/** The atom mark each composition atom gives its root, from its props; the other atoms of the composition contract mark nothing. */
const MARKS = new Map<string, (props: Props) => AtomMark | undefined>([
  [
    "DmsCardPanel",
    (props) => ({ atom: "card", variant: word(props.variant, "default") }),
  ],
  [
    "DmsStatusPill",
    (props) => ({ atom: "badge", variant: word(props.variant, "soft") }),
  ],
  ["DmsStatGroup", () => ({ atom: "card", variant: "default" })],
]);

/**
 * The atom marks the composition `tree` draws, each once, sorted by atom then
 * variant.
 */
export function compositionMarks(tree: JsonValue | undefined): AtomMark[] {
  const found = new Map<string, AtomMark>();
  const pending: (JsonValue | undefined)[] = [tree];
  for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
    const node = nodeSchema.safeParse(next).data;
    if (!node) continue;
    const mark = MARKS.get(node.component)?.(node.props ?? {});
    if (mark) found.set(`${mark.atom}:${mark.variant}`, mark);
    for (const child of node.children ?? []) pending.push(child);
    for (const slot of Object.values(node.slots ?? {})) {
      for (const child of slot) pending.push(child);
    }
  }
  return [...found]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, mark]) => mark);
}
