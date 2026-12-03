import { expect } from "chai";
import { z } from "zod";
import type {
  DesignJson,
  DesignUpdate,
} from "@antelopejs/interface-dms-builder";
import {
  ApplyDesignDraft,
  DiscardDesignDraft,
  GetDesign,
  UpdateDesign,
} from "../../../implementations/dms-builder";
import { expectOk } from "./harness";
import {
  createDesignFixture,
  destroyDesignFixture,
  OP_TIMEOUT,
} from "./helpers/design-harness";
import { createMockup } from "./helpers/design-draft-harness";

const SHOP = { mockup: "shop" };
const CASES = 40;
const GROUPS = ["a", "b"] as const;
const KEYS = ["100", "200", "300"] as const;
const EDITS = ["set", "drop", "token", "group", "remove", "alias"] as const;
const GROUP = z.record(z.string(), z.json());

type Leaves = Map<string, string>;

const entries = (leaves: Leaves) =>
  [...leaves].sort(([a], [b]) => a.localeCompare(b));

function colour(seed: number): DesignJson {
  return {
    $type: "color",
    $value: { colorSpace: "srgb", components: [seed / 10, 0.5, 0.2] },
  };
}

function colours(tree: DesignJson): DesignUpdate {
  return { action: "Property", tokens: { base: { color: tree } } };
}

/** A seeded generator, so a failing case can be run again. */
function random(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** One edit of the small colour tree, as the updates that make it. */
function edit(next: () => number): DesignUpdate[] {
  const at = (count: number) => Math.floor(next() * count);
  const group = GROUPS[at(GROUPS.length)] ?? "a";
  const key = KEYS[at(KEYS.length)] ?? "100";
  const value = at(10);
  switch (EDITS[at(EDITS.length)] ?? "set") {
    case "alias":
      return [
        colours({
          [group]: { [key]: { $type: "color", $value: "{color.b.100}" } },
        }),
      ];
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
  }
}

function addLeaves(leaves: Leaves, pointer: string, node: DesignJson): void {
  const group = GROUP.safeParse(node);
  if (!group.success || "$value" in group.data) {
    leaves.set(pointer, JSON.stringify(node));
    return;
  }
  for (const [key, child] of Object.entries(group.data)) {
    addLeaves(leaves, `${pointer}/${key}`, child);
  }
}

async function colourLeaves(mockup?: string): Promise<Leaves> {
  const design = expectOk(
    await GetDesign(mockup === undefined ? undefined : { mockup }),
    "GetDesign",
  );
  const leaves: Leaves = new Map();
  const tokens = design.editable ? design.document.tokens.base : {};
  addLeaves(leaves, "", tokens.color ?? {});
  return leaves;
}

function changed(from: Leaves, to: Leaves): string[] {
  return [...new Set([...from.keys(), ...to.keys()])].filter(
    (pointer) => from.get(pointer) !== to.get(pointer),
  );
}

function related(left: string, right: string): boolean {
  return (
    left === right ||
    left.startsWith(`${right}/`) ||
    right.startsWith(`${left}/`)
  );
}

function isUnder(pointer: string, named: readonly string[]): boolean {
  return named.some(
    (root) => pointer === root || pointer.startsWith(`${root}/`),
  );
}

/** `design/` now, with each draft change applied that lies under no named overlap. */
function expected(
  base: Leaves,
  draft: Leaves,
  project: Leaves,
  named: readonly string[],
): Leaves {
  const leaves = new Map(project);
  for (const pointer of changed(base, draft)) {
    if (isUnder(pointer, named)) continue;
    const value = draft.get(pointer);
    if (value === undefined) leaves.delete(pointer);
    else leaves.set(pointer, value);
  }
  return leaves;
}

/** The draft changes `design/` touched, at, above or under them, to another value, that no named overlap covers: each one resolved without the user. */
function unnamed(
  base: Leaves,
  draft: Leaves,
  project: Leaves,
  named: readonly string[],
): string[] {
  const projectChanges = changed(base, project);
  return changed(base, draft).filter(
    (pointer) =>
      draft.get(pointer) !== project.get(pointer) &&
      projectChanges.some((moved) => related(pointer, moved)) &&
      !isUnder(pointer, named),
  );
}

async function applyAll(updates: readonly DesignUpdate[], mockup?: string) {
  for (const update of updates) {
    await UpdateDesign(update, mockup === undefined ? undefined : { mockup });
  }
}

/** Applies the draft with `design/`'s side on every overlap it names, and answers the pointers of those overlaps, each relative to `color`. */
async function keepProjectEverywhere(): Promise<string[]> {
  const shop = expectOk(await GetDesign(SHOP), "GetDesign shop");
  const overlaps = shop.draft?.overlaps ?? [];
  const keep = Object.fromEntries(
    overlaps.map(({ pointer }) => [pointer, "project" as const]),
  );
  if (shop.draft?.exists) {
    expectOk(await ApplyDesignDraft("shop", { keep }), "ApplyDesignDraft");
  }
  return overlaps.map(({ pointer }) =>
    pointer.replace(/^\/tokens\/base\/color/u, ""),
  );
}

describe("keeping design/ on every overlap a draft names", function () {
  this.timeout(OP_TIMEOUT * 10);

  beforeEach(() => {
    createDesignFixture();
    createMockup("shop");
  });

  afterEach(() => {
    destroyDesignFixture();
  });

  it("gives back every change design/ made, when the merge does not compile (fails when a group design/ turned into a token comes back)", async () => {
    expectOk(
      await UpdateDesign(
        colours({ accent: { 500: colour(1) }, brand: { 500: colour(2) } }),
      ),
      "p0",
    );
    expectOk(
      await UpdateDesign(
        colours({
          accent: { 600: colour(3) },
          brand: { 600: { $type: "color", $value: "{color.brand.500}" } },
        }),
        SHOP,
      ),
      "shop",
    );
    expectOk(
      await UpdateDesign(
        colours({ accent: null, brand: { 500: null, 400: colour(4) } }),
      ),
      "p null",
    );
    expectOk(await UpdateDesign(colours({ accent: colour(9) })), "p token");
    const project = await colourLeaves();

    await keepProjectEverywhere();

    expect(entries(await colourLeaves())).to.deep.equal(entries(project));
  });

  it(`keeps every change of design/, and each draft change design/ did not touch, over ${CASES} random edits (fails when a named overlap and the applied document disagree)`, async () => {
    for (let index = 0; index < CASES; index += 1) {
      const next = random(index + 1);
      await DiscardDesignDraft("shop");
      await applyAll([
        colours(null),
        colours({
          a: { 100: colour(1), 200: colour(2) },
          b: { 100: colour(3) },
        }),
      ]);
      const base = await colourLeaves();
      for (let step = 0; step < 1 + Math.floor(next() * 3); step += 1) {
        await applyAll(edit(next), "shop");
      }
      const draft = await colourLeaves("shop");
      for (let step = 0; step < 1 + Math.floor(next() * 3); step += 1) {
        await applyAll(edit(next));
      }
      const project = await colourLeaves();

      const named = await keepProjectEverywhere();
      const context = `case ${index + 1}: named ${JSON.stringify(named)}`;

      expect(
        unnamed(base, draft, project, named),
        `${context} base ${JSON.stringify(entries(base))} draft ${JSON.stringify(entries(draft))} project ${JSON.stringify(entries(project))}`,
      ).to.deep.equal([]);
      expect(
        entries(await colourLeaves()),
        `${context} base ${JSON.stringify(entries(base))} draft ${JSON.stringify(entries(draft))} project ${JSON.stringify(entries(project))}`,
      ).to.deep.equal(entries(expected(base, draft, project, named)));
    }
  });
});
