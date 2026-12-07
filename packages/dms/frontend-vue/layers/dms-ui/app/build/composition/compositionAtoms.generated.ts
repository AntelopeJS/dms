/**
 * The atoms a composition draws, and the contract of each: the props it
 * takes with the values each one allows, and the slots it may fill. A
 * composition is data a page or a mockup carries, so this contract is closed:
 * a name outside it, a prop it does not list, a value outside a prop's rule or
 * a slot it does not declare is refused, node by node, as is a prop value
 * nested more than {@link MAX_COMPOSITION_DEPTH} levels deep, and a composition of
 * more than {@link MAX_COMPOSITION_NODES} atoms, or nested more than
 * {@link MAX_COMPOSITION_DEPTH} levels deep, is refused whole.
 *
 * No prop names a tag, a URL, a style or a handler: spacing is a step of a
 * scale, colours are tones, icons are icon names.
 *
 * This module imports zod alone, so the dashboard's renderer runs the same
 * checks on what it draws.
 *
 * Copied from interface-dms's `base/composition-atoms.ts` by `pnpm composition-atoms`: edit that file.
 *
 * @packageDocumentation
 */
import { z } from "zod";

/** How many atoms one composition draws at most. */
export const MAX_COMPOSITION_NODES = 500;

/** How many levels deep one composition nests its atoms at most. */
export const MAX_COMPOSITION_DEPTH = 100;

/** How many characters a text prop or a text child holds at most. */
export const MAX_COMPOSITION_TEXT = 500;

const TONES = [
  "neutral",
  "primary",
  "secondary",
  "success",
  "warning",
  "error",
  "info",
] as const;

const text = z.string().max(MAX_COMPOSITION_TEXT);
const icon = z
  .string()
  .regex(/^i-[a-z0-9]+(?:-[a-z0-9]+)*$/, 'an icon name such as "i-ph-star"')
  .describe("icon name, such as i-ph-star");
const figure = z.union([text, z.number()]);
const tone = z.enum(TONES);
const wellTone = z.enum([...TONES, "muted"]);
const stackAlignment = z.enum(["start", "center", "end", "stretch"]);
const stackDistribution = z.enum([
  "start",
  "center",
  "end",
  "space-between",
  "space-around",
  "space-evenly",
]);
const stackSpacing = z.enum([
  "0px",
  "4px",
  "8px",
  "12px",
  "16px",
  "24px",
  "32px",
]);
const meterTone = z.enum([
  "primary",
  "soft",
  "neutral",
  "secondary",
  "success",
  "warning",
  "error",
  "info",
]);

/**
 * The atoms a composition draws, by registered name: what each one is, the
 * props it takes, every one optional, and the slots it fills. Each name is a
 * public component of the dashboard, so a project that registers its own
 * component under the name reaches every composition.
 */
export const COMPOSITION_ATOMS = {
  DmsCardPanel: {
    description:
      "Card surface: border, radius, optional title bar. The frame of any panel.",
    props: {
      title: text,
      count: figure,
      variant: z.enum(["default", "elevated"]),
      padded: z.boolean(),
    },
    slots: ["default", "header", "actions", "footer"],
  },
  DmsHStack: {
    description: "Row layout.",
    props: {
      alignment: stackAlignment,
      distribution: stackDistribution,
      spacing: stackSpacing,
      wrap: z.boolean(),
    },
    slots: ["default"],
  },
  DmsVStack: {
    description: "Column layout.",
    props: {
      alignment: stackAlignment,
      distribution: stackDistribution,
      spacing: stackSpacing,
    },
    slots: ["default"],
  },
  DmsEyebrowLabel: {
    description: "Small uppercase mono label above a title.",
    props: {
      label: text,
      tone: z.enum(["dimmed", "muted", "primary", "error"]),
      size: z.enum(["xs", "sm"]),
      truncate: z.boolean(),
    },
    slots: ["default"],
  },
  DmsSectionHeader: {
    description: "Section title with an optional count and description line.",
    props: {
      title: text,
      count: figure,
      description: text,
      size: z.enum(["section", "card"]),
      danger: z.boolean(),
    },
    slots: ["badge", "trailing"],
  },
  DmsIconWell: {
    description:
      "An icon in a tinted rounded well; the illustration of a panel.",
    props: {
      icon,
      tone: wellTone,
      size: z.enum(["2xs", "xs", "sm", "md", "lg", "xl", "2xl"]),
      label: text,
    },
    slots: [],
  },
  DmsStatusPill: {
    description: "Small status pill, with an optional dot or icon.",
    props: {
      label: text,
      tone,
      dot: z.enum(["none", "static", "live"]),
      size: z.enum(["sm", "md"]),
      mono: z.boolean(),
      uppercase: z.boolean(),
      icon,
      variant: z.enum(["soft", "outline", "text"]),
    },
    slots: [],
  },
  DmsStatGroup: {
    description:
      "A row of figures: each item an eyebrow, a value and a detail line.",
    props: {
      items: z
        .array(
          z.strictObject({
            id: text.optional(),
            icon: icon.optional(),
            tone: wellTone.optional(),
            eyebrow: text,
            value: figure,
            detail: text.optional(),
            detailTone: tone.optional(),
          }),
        )
        .max(12),
      layout: z.enum(["joined", "cards"]),
      columns: z.number().int().min(1).max(6),
      label: text,
    },
    slots: [],
  },
  DmsMeterBar: {
    description:
      "A horizontal bar; with segments, a distribution with an optional legend.",
    props: {
      label: text,
      hint: text,
      value: z.number(),
      max: z.number().min(0),
      segments: z
        .array(
          z.strictObject({
            value: z.number().min(0),
            tone: meterTone.optional(),
            label: text.optional(),
          }),
        )
        .max(8),
      legend: z.boolean(),
      format: z.enum(["fraction", "percent", "value", "none"]),
      valueLabel: text,
      tone: meterTone,
      size: z.enum(["xs", "sm", "md"]),
    },
    slots: [],
  },
} as const satisfies Record<
  string,
  {
    description: string;
    props: Record<string, z.ZodType>;
    slots: readonly string[];
  }
>;

interface AtomContract {
  props: z.ZodType;
  propNames: readonly string[];
  slots: readonly string[];
}

const CONTRACTS: ReadonlyMap<string, AtomContract> = new Map(
  Object.entries(COMPOSITION_ATOMS).map(([name, { props, slots }]) => [
    name,
    {
      props: z.strictObject(props).partial(),
      propNames: Object.keys(props),
      slots,
    },
  ]),
);

/** Why a composition, or one of its nodes, is refused. */
export type CompositionIssueKey =
  | "invalid_node"
  | "unknown_component"
  | "invalid_prop"
  | "invalid_slot"
  | "too_many_nodes"
  | "too_deep";

const REFUSAL_PARAM = "composition";

function refuse(
  context: z.RefinementCtx,
  key: CompositionIssueKey,
  path: PropertyKey[],
  message: string,
): void {
  context.addIssue({
    code: "custom",
    path,
    message,
    params: { [REFUSAL_PARAM]: key },
  });
}

interface ParsedNode<Child> {
  component: string;
  props?: Record<string, z.core.util.JSONType>;
  children?: Child[];
  slots?: Record<string, Child[]>;
}

function checkProps(
  atom: string,
  contract: AtomContract,
  props: ParsedNode<unknown>["props"],
  context: z.RefinementCtx,
): void {
  for (const issue of contract.props.safeParse(props ?? {}).error?.issues ??
    []) {
    if (issue.code === "unrecognized_keys") {
      refuse(
        context,
        "invalid_prop",
        ["props", ...issue.keys.slice(0, 1)],
        `${atom} takes no prop "${issue.keys.join('", "')}": its props are ${contract.propNames.join(", ")}`,
      );
      continue;
    }
    refuse(
      context,
      "invalid_prop",
      ["props", ...issue.path],
      `${atom}.${issue.path.join(".")}: ${issue.message}`,
    );
  }
}

function checkSlots(
  atom: string,
  { slots: declared }: AtomContract,
  node: ParsedNode<unknown>,
  context: z.RefinementCtx,
): void {
  const filled: [slot: string, path: string[]][] = [
    ...(node.children === undefined
      ? []
      : [["default", ["children"]] satisfies [string, string[]]]),
    ...Object.keys(node.slots ?? {}).map((slot): [string, string[]] => [
      slot,
      ["slots", slot],
    ]),
  ];
  const known = declared.length
    ? `its slots are ${declared.join(", ")}`
    : "it has no slot";
  for (const [slot, path] of filled) {
    if (declared.includes(slot)) continue;
    refuse(
      context,
      "invalid_slot",
      path,
      `${atom} has no slot "${slot}": ${known}`,
    );
  }
}

function checkAtom(node: ParsedNode<unknown>, context: z.RefinementCtx): void {
  const atom = node.component;
  const contract = CONTRACTS.get(atom);
  if (!contract) {
    refuse(
      context,
      "unknown_component",
      ["component"],
      `"${atom}" is no composition atom: the atoms are ${[...CONTRACTS.keys()].join(", ")}`,
    );
    return;
  }
  checkProps(atom, contract, jsonPropsOf(node.props, context), context);
  checkSlots(atom, contract, node, context);
}

function nestsPastTheCap<Value>(
  value: Value,
  under: (value: Value) => Value[],
): boolean {
  let level = [value];
  for (let depth = 1; level.length > 0; depth += 1) {
    if (depth > MAX_COMPOSITION_DEPTH) return true;
    level = level.flatMap(under);
  }
  return false;
}

const nestingNode = z.looseObject({
  children: z.array(z.unknown()).optional(),
  slots: z.record(z.string(), z.array(z.unknown())).optional(),
});

function nodesUnder(value: unknown): unknown[] {
  const node = nestingNode.safeParse(value);
  if (!node.success) return [];
  const { children = [], slots = {} } = node.data;
  return [...children, ...Object.values(slots).flat()].filter(
    (child) => nestingNode.safeParse(child).success,
  );
}

/**
 * Whether `tree` nests its atoms more than {@link MAX_COMPOSITION_DEPTH}
 * levels deep, read level by level so that no depth overflows the stack.
 */
export function nestsTooDeep(
  tree: CompositionChild | z.core.util.JSONType,
): boolean {
  return nestsPastTheCap(tree, nodesUnder);
}

const jsonContainer = z.union([
  z.array(z.unknown()),
  z.record(z.string(), z.unknown()),
]);

function containersUnder(value: unknown): unknown[] {
  const container = jsonContainer.safeParse(value);
  if (!container.success) return [];
  return Object.values(container.data).filter(
    (child) => jsonContainer.safeParse(child).success,
  );
}

const json = z.json();

function jsonPropsOf(
  props: ParsedNode<unknown>["props"],
  context: z.RefinementCtx,
): ParsedNode<unknown>["props"] {
  const read = Object.entries(props ?? {}).filter(([prop, value]) => {
    if (nestsPastTheCap(value, containersUnder)) {
      refuse(
        context,
        "invalid_prop",
        ["props", prop],
        `a prop value nests ${MAX_COMPOSITION_DEPTH} levels deep at most`,
      );
      return false;
    }
    const issues = json.safeParse(value).error?.issues ?? [];
    for (const issue of issues)
      refuse(
        context,
        "invalid_prop",
        ["props", prop, ...issue.path],
        issue.message,
      );
    return issues.length === 0;
  });
  return Object.fromEntries(read);
}

function nodeSchema<Child extends z.ZodType>(child: Child) {
  return z
    .strictObject({
      component: z.string(),
      props: z.record(z.string(), z.custom<z.core.util.JSONType>()).optional(),
      children: z.array(child).optional(),
      slots: z.record(z.string(), z.array(child)).optional(),
    })
    .superRefine(checkAtom);
}

/**
 * One node of a composition, its children left unchecked: its atom, its props
 * and the slots it fills. The renderer reads a composition node by node with
 * it, to draw an issue in place of each node it refuses.
 */
export const compositionNodeSchema = nodeSchema(z.unknown());

/** A node of a composition: an atom with its props and its slots' children. */
export type CompositionNode = ParsedNode<CompositionChild>;

/** A child of a composition node: another node, or a line of text. */
export type CompositionChild = CompositionNode | string;

const compositionChildSchema: z.ZodType<CompositionChild, CompositionChild> =
  z.lazy(() => z.union([text, compositionDeepSchema]));

const compositionDeepSchema: z.ZodType<CompositionNode, CompositionNode> =
  z.lazy(() => nodeSchema(compositionChildSchema));

function isNode(child: CompositionChild): child is CompositionNode {
  return !text.safeParse(child).success;
}

function countNodes(node: CompositionNode): number {
  return [...(node.children ?? []), ...Object.values(node.slots ?? {}).flat()]
    .filter(isNode)
    .reduce((count, child) => count + countNodes(child), 1);
}

/**
 * A whole composition: each node within its atom's contract, at most
 * {@link MAX_COMPOSITION_NODES} atoms nested at most
 * {@link MAX_COMPOSITION_DEPTH} levels deep. The depth is checked before any
 * node is read.
 */
export const compositionTreeSchema = z.preprocess(
  (tree: CompositionNode, context) => {
    if (nestsTooDeep(tree))
      refuse(
        context,
        "too_deep",
        [],
        `a composition nests its atoms ${MAX_COMPOSITION_DEPTH} levels deep at most: flatten it, or draw the rest with a sketch`,
      );
    return tree;
  },
  compositionDeepSchema.superRefine((tree, context) => {
    if (countNodes(tree) <= MAX_COMPOSITION_NODES) return;
    refuse(
      context,
      "too_many_nodes",
      [],
      `a composition draws ${MAX_COMPOSITION_NODES} atoms at most: split it, or draw the rest with a sketch`,
    );
  }),
);

/** A refused composition node, as the renderer names it. */
export interface CompositionIssue {
  key: CompositionIssueKey;
  /** The atom refused, or the atom whose prop or slot is refused. */
  name: string;
  /**
   * The prop or the slot refused, the most atoms a composition draws, or the
   * deepest it nests them.
   */
  value?: string;
}

const REFUSALS: ReadonlySet<string> = new Set<CompositionIssueKey>([
  "invalid_node",
  "unknown_component",
  "invalid_prop",
  "invalid_slot",
  "too_many_nodes",
  "too_deep",
]);

function isRefusal(key: unknown): key is CompositionIssueKey {
  return REFUSALS.has(String(key));
}

function keyOf(issue: z.core.$ZodIssue): CompositionIssueKey {
  const refusal: unknown =
    issue.code === "custom" ? issue.params?.[REFUSAL_PARAM] : undefined;
  if (isRefusal(refusal)) return refusal;
  const [field] = issue.path;
  if (field === "props") return "invalid_prop";
  if (field === "children" || field === "slots") return "invalid_slot";
  return "invalid_node";
}

/**
 * What the renderer shows of `issue`, raised by the node that names the atom
 * `component`: why it is refused, and the prop or the slot refused.
 */
export function compositionIssueOf(
  component: string,
  issue: z.core.$ZodIssue,
): CompositionIssue {
  const key = keyOf(issue);
  const [field, detail] = issue.path;
  const value = field === "children" ? "default" : detail;
  return {
    key,
    name: component,
    ...((key === "invalid_prop" || key === "invalid_slot") &&
      value !== undefined && { value: String(value) }),
  };
}
