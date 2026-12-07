import type {
  DesignDocument,
  DesignJson,
  DesignUpdate,
} from "@antelopejs/interface-dms-builder";
import { z } from "zod";

/** A design document as the values it sets, by JSON pointer, each as canonical JSON. */
export type Leaves = ReadonlyMap<string, string>;

const OBJECT = z.record(z.string(), z.json());
const ARRAY = z.array(z.json());

/** JSON with the keys of every object sorted, so two equal values read the same. */
function canonical(value: DesignJson): string {
  const object = OBJECT.safeParse(value);
  if (object.success) {
    const keys = Object.keys(object.data).sort();
    return `{${keys.map((key) => `${JSON.stringify(key)}:${canonical(object.data[key] ?? null)}`).join(",")}}`;
  }
  const array = ARRAY.safeParse(value);
  if (array.success) return `[${array.data.map(canonical).join(",")}]`;
  return JSON.stringify(value);
}

function walk(
  leaves: Map<string, string>,
  pointer: string,
  value: DesignJson,
  where: { tokenTree: boolean; extension: boolean },
): void {
  const object = OBJECT.safeParse(value);
  const entries = object.success ? Object.entries(object.data) : [];
  if (
    !object.success ||
    (where.tokenTree && "$value" in object.data) ||
    (where.extension && entries.length === 0)
  ) {
    leaves.set(pointer, canonical(value));
    return;
  }
  for (const [key, child] of entries) {
    walk(
      leaves,
      `${pointer}/${key.replaceAll("~", "~0").replaceAll("/", "~1")}`,
      child,
      {
        tokenTree: where.tokenTree && !key.startsWith("$"),
        extension: where.extension || key === "$extensions",
      },
    );
  }
}

/** The leaves of a document: an empty object sets nothing, but at or under an `$extensions` key, where it is vendor data. */
export function leavesOf(document: DesignDocument): Leaves {
  const leaves = new Map<string, string>();
  walk(leaves, "/theme", document.theme, {
    tokenTree: false,
    extension: false,
  });
  for (const file of ["base", "light", "dark"] as const) {
    walk(leaves, `/tokens/${file}`, document.tokens[file], {
      tokenTree: true,
      extension: false,
    });
  }
  if (document.vision !== undefined) {
    leaves.set("/vision", canonical(document.vision));
  }
  return leaves;
}

/** The leaves in pointer order. */
export function entries(leaves: Leaves): [string, string][] {
  return [...leaves].sort(([left], [right]) => left.localeCompare(right));
}

export function changed(from: Leaves, to: Leaves): string[] {
  return [...new Set([...from.keys(), ...to.keys()])]
    .filter((pointer) => from.get(pointer) !== to.get(pointer))
    .sort();
}

export function within(pointer: string, root: string): boolean {
  return pointer === root || pointer.startsWith(`${root}/`);
}

export function isUnder(pointer: string, roots: readonly string[]): boolean {
  return roots.some((root) => within(pointer, root));
}

function subtree(leaves: Leaves, root: string): string {
  return JSON.stringify(
    entries(leaves).filter(([pointer]) => within(pointer, root)),
  );
}

export interface Expected {
  /** The outer pointer of each pair of related changes, one of the draft's and one of `design/`'s. */
  roots: string[];
  /** The roots where the two sides differ: what an apply asks a side for when the merge compiles. */
  overlaps: string[];
  /** The draft's changes under no root: named too when the merge does not compile. */
  outside: string[];
}

export function expectedOverlaps(
  base: Leaves,
  draft: Leaves,
  project: Leaves,
): Expected {
  const draftChanges = changed(base, draft);
  const projectChanges = changed(base, project);
  const related = new Set<string>();
  for (const left of draftChanges) {
    for (const right of projectChanges) {
      if (within(left, right)) related.add(right);
      else if (within(right, left)) related.add(left);
    }
  }
  const roots = [...related]
    .filter(
      (root) =>
        ![...related].some((other) => other !== root && within(root, other)),
    )
    .sort();
  return {
    roots,
    overlaps: roots.filter(
      (root) => subtree(project, root) !== subtree(draft, root),
    ),
    outside: draftChanges.filter((pointer) => !isUnder(pointer, roots)),
  };
}

/** A seeded generator, so a failing case can be run again. */
export function random(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function update(change: Omit<DesignUpdate, "action">): DesignUpdate {
  return { action: "Property", ...change };
}

export function colour(seed: number): DesignJson {
  return {
    $type: "color",
    $value: { colorSpace: "srgb", components: [seed / 10, 0.5, 0.2] },
  };
}

export function colours(tree: DesignJson): DesignUpdate {
  return update({ tokens: { base: { color: tree } } });
}

const COLOUR_EDITS = [
  "set",
  "drop",
  "token",
  "group",
  "remove",
  "alias",
] as const;
const THEME_EDITS = [
  "role",
  "roleNull",
  "input",
  "extension",
  "extensionNull",
] as const;
const OTHER_EDITS = [
  "groupExtension",
  "font",
  "fontNull",
  "vision",
  "light",
  "lightNull",
] as const;

type Edit =
  | (typeof COLOUR_EDITS)[number]
  | (typeof THEME_EDITS)[number]
  | (typeof OTHER_EDITS)[number];

/** The edits a case draws both sides from: one part of the design system, so that they meet, or all of it. */
export const AREAS: readonly (readonly Edit[])[] = [
  COLOUR_EDITS,
  THEME_EDITS,
  OTHER_EDITS,
  [...COLOUR_EDITS, ...THEME_EDITS, ...OTHER_EDITS],
];

const FONTS: DesignJson[] = [
  ["Georgia", "serif"],
  ["Arial", "sans-serif"],
  ["Arial"],
  ["Georgia"],
];

export function picker(next: () => number) {
  return <T>(values: readonly T[]): T => {
    const value = values[Math.floor(next() * values.length)];
    if (value === undefined) throw new Error("picked from no values");
    return value;
  };
}

type Pick = ReturnType<typeof picker>;

/** One edit of the theme's roles, input roles or `$extensions`. */
function themeEdit(
  kind: (typeof THEME_EDITS)[number],
  pick: Pick,
  value: number,
): DesignUpdate[] {
  switch (kind) {
    case "role":
      return [
        update({
          theme: {
            roles: {
              [pick(["info", "secondary", "primary"])]: pick([
                "teal",
                "rose",
                "violet",
              ]),
            },
          },
        }),
      ];
    case "roleNull":
      return [
        update({ theme: { roles: { [pick(["info", "secondary"])]: null } } }),
      ];
    case "input":
      return [
        update({
          theme: {
            inputRoles: { assistant: pick(["info", "secondary", null]) },
          },
        }),
      ];
    case "extension":
      return [
        update({
          theme: {
            $extensions: {
              foo: pick<DesignJson>([
                "x",
                { bar: value },
                { bar: value, baz: 1 },
                [value, 1],
                {},
                { bar: {} },
              ]),
            },
          },
        }),
      ];
    case "extensionNull":
      return [
        update({
          theme: {
            $extensions: { foo: pick<DesignJson>([null, { bar: null }]) },
          },
        }),
      ];
  }
}

/** One edit of `area` in a small design system, as the updates that make it. */
export function edit(
  next: () => number,
  area: readonly Edit[],
): DesignUpdate[] {
  const pick = picker(next);
  const group = pick(["a", "b"]);
  const key = pick(["100", "200", "300"]);
  const value = Math.floor(next() * 10);
  const choice = pick(area);
  switch (choice) {
    case "set":
      return [colours({ [group]: { [key]: colour(value) } })];
    case "drop":
      return [colours({ [group]: { [key]: null } })];
    case "token":
      return [colours({ [group]: null }), colours({ [group]: colour(value) })];
    case "group":
      return [
        colours({ [group]: null }),
        colours({ [group]: { [key]: colour(value) } }),
      ];
    case "remove":
      return [colours({ [group]: null })];
    case "alias":
      return [
        colours({
          [group]: {
            [key]: {
              $type: "color",
              $value: pick(["{color.b.100}", "{color.a.200}"]),
            },
          },
        }),
      ];
    case "groupExtension":
      return [
        colours({
          [group]: {
            $extensions: {
              "org.x": pick<DesignJson>([{}, { v: value }, null]),
            },
          },
        }),
      ];
    case "role":
    case "roleNull":
    case "input":
    case "extension":
    case "extensionNull":
      return themeEdit(choice, pick, value);
    case "font":
      return [
        update({
          tokens: {
            base: {
              font: {
                [pick(["sans", "display"])]: {
                  $type: "fontFamily",
                  $value: pick(FONTS),
                },
              },
            },
          },
        }),
      ];
    case "fontNull":
      return [
        update({
          tokens: { base: { font: { [pick(["sans", "display"])]: null } } },
        }),
      ];
    case "vision":
      return [update({ vision: pick(["Calm", "Bold", null]) })];
    case "light":
      return [
        update({
          tokens: {
            light: {
              color: {
                surface: pick<DesignJson>([
                  colour(value),
                  { $type: "color", $value: "{color.a.100}" },
                ]),
              },
            },
          },
        }),
      ];
    case "lightNull":
      return [update({ tokens: { light: { color: { surface: null } } } })];
  }
}

/** The design system every case starts from: roles, input roles, colours and a font. */
export const START: readonly DesignUpdate[] = [
  update({
    theme: {
      roles: { primary: "emerald" },
      inputRoles: { assistant: "info" },
    },
  }),
  colours({ a: { 100: colour(1), 200: colour(2) }, b: { 100: colour(3) } }),
  update({
    tokens: {
      base: {
        font: { sans: { $type: "fontFamily", $value: ["Georgia", "serif"] } },
      },
    },
  }),
];
