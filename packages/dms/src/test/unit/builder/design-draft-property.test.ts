import { expect } from "chai";
import type {
  DesignOverlapChoices,
  DesignUpdate,
} from "@antelopejs/interface-dms-builder";
import {
  ApplyDesignDraft,
  GetDesign,
  UpdateDesign,
} from "../../../implementations/dms-builder";
import { expectOk } from "./harness";
import {
  createDesignFixture,
  destroyDesignFixture,
  OP_TIMEOUT,
} from "./helpers/design-harness";
import { createMockup, hasDraft } from "./helpers/design-draft-harness";
import {
  AREAS,
  changed,
  colour,
  colours,
  edit,
  entries,
  expectedOverlaps,
  isUnder,
  type Leaves,
  leavesOf,
  picker,
  random,
  START,
} from "./helpers/design-draft-oracle";

const SHOP = { mockup: "shop" };
const CASES = 60;

async function leaves(mockup?: string): Promise<Leaves> {
  const design = expectOk(
    await GetDesign(mockup === undefined ? undefined : { mockup }),
    "GetDesign",
  );
  if (!design.editable) throw new Error("design/ is not editable");
  return leavesOf(design.document);
}

interface Case {
  base: Leaves;
  draft: Leaves;
  project: Leaves;
  named: string[];
}

/** Builds case `seed` in a new project: a few draft edits, then a few edits of `design/`, some of them the draft's own, as another mockup's apply would make. */
async function scenario(seed: number): Promise<Case | undefined> {
  const next = random(seed);
  const pick = picker(next);
  const area = pick(AREAS);
  for (const change of START) expectOk(await UpdateDesign(change), "start");
  const base = await leaves();
  const drafted: DesignUpdate[][] = [];
  for (let step = 0; step < 2 + Math.floor(next() * 3); step += 1) {
    drafted.push(edit(next, area));
    for (const change of drafted.at(-1) ?? []) {
      await UpdateDesign(change, SHOP);
    }
  }
  const draft = await leaves("shop");
  for (let step = 0; step < 2 + Math.floor(next() * 3); step += 1) {
    const changes = next() < 0.3 ? pick(drafted) : edit(next, area);
    for (const change of changes) await UpdateDesign(change);
  }
  const project = await leaves();
  const shop = expectOk(await GetDesign(SHOP), "GetDesign shop");
  if (!shop.draft?.exists) return undefined;
  const named = shop.draft.overlaps.map(({ pointer }) => pointer).sort();
  return { base, draft, project, named };
}

interface Applied {
  refusal?: string;
  after: Leaves;
  isDraftKept: boolean;
}

/** Case `seed` built again in a new project, and its draft applied with `side(pointer)` on each overlap. */
async function applied(
  seed: number,
  side: (pointer: string) => "project" | "draft",
): Promise<Applied> {
  createDesignFixture();
  createMockup("shop");
  try {
    const built = await scenario(seed);
    const keep: DesignOverlapChoices = Object.fromEntries(
      (built?.named ?? []).map((pointer) => [pointer, side(pointer)]),
    );
    const result = await ApplyDesignDraft("shop", { keep });
    return {
      refusal: result.ok ? undefined : result.error.code,
      after: await leaves(),
      isDraftKept: hasDraft(),
    };
  } finally {
    destroyDesignFixture();
  }
}

async function built(seed: number): Promise<Case | undefined> {
  createDesignFixture();
  createMockup("shop");
  try {
    return await scenario(seed);
  } finally {
    destroyDesignFixture();
  }
}

const sorted = (pointers: Iterable<string>) => [...new Set(pointers)].sort();

/** Each way `design/`'s side lost a change `design/` made, or the apply changed what it should not have. */
function projectSideIssues(seen: Case, after: Leaves): string[] {
  const draftChanges = changed(seen.base, seen.draft);
  return [
    ...changed(seen.base, seen.project)
      .filter((pointer) => after.get(pointer) !== seen.project.get(pointer))
      .map((pointer) => `design/ change lost at ${pointer}`),
    ...draftChanges
      .filter((pointer) => !isUnder(pointer, seen.named))
      .filter((pointer) => after.get(pointer) !== seen.draft.get(pointer))
      .map((pointer) => `draft change outside the overlaps lost at ${pointer}`),
    ...changed(seen.project, after)
      .filter(
        (pointer) =>
          !draftChanges.includes(pointer) || isUnder(pointer, seen.named),
      )
      .map((pointer) => `unexpected change at ${pointer}`),
  ];
}

/** Each draft change the draft's side lost, and each change of `design/` it overwrote under no overlap. */
function draftSideIssues(seen: Case, after: Leaves): string[] {
  return [
    ...changed(seen.base, seen.draft)
      .filter((pointer) => after.get(pointer) !== seen.draft.get(pointer))
      .map((pointer) => `draft change lost at ${pointer}`),
    ...changed(seen.base, seen.project)
      .filter((pointer) => !isUnder(pointer, seen.named))
      .filter((pointer) => after.get(pointer) !== seen.project.get(pointer))
      .map((pointer) => `design/ change overwritten silently at ${pointer}`),
  ];
}

describe("keeping design/ on every overlap a draft names", function () {
  this.timeout(OP_TIMEOUT);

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
    const project = await leaves();
    const shop = expectOk(await GetDesign(SHOP), "GetDesign shop");
    const keep: DesignOverlapChoices = Object.fromEntries(
      (shop.draft?.overlaps ?? []).map(({ pointer }) => [pointer, "project"]),
    );

    expectOk(await ApplyDesignDraft("shop", { keep }), "ApplyDesignDraft");

    expect(entries(await leaves())).to.deep.equal(entries(project));
  });
});

describe("the overlaps a draft names, over random edits of roles, input roles, extensions, fonts, the vision and colours", function () {
  this.timeout(OP_TIMEOUT * 40);

  it(`names exactly the outer pointers both sides changed differently when the merge compiles, and loses no change on either side over ${CASES} cases (fails when a draft names an overlap too many, one both sides agree on, or a pointer above one)`, async () => {
    const counts = { overlapping: 0, agreeing: 0, uncompiled: 0, skipped: 0 };
    for (let seed = 1; seed <= CASES; seed += 1) {
      const seen = await built(seed);
      if (seen === undefined) {
        counts.skipped += 1;
        continue;
      }
      const expected = expectedOverlaps(seen.base, seen.draft, seen.project);
      const minimal = sorted(expected.overlaps);
      const everyChange = sorted([...expected.overlaps, ...expected.outside]);
      const context = `seed ${seed}: named ${JSON.stringify(seen.named)}, expected ${JSON.stringify(minimal)} draft ${JSON.stringify([...seen.draft])} project ${JSON.stringify([...seen.project])} base ${JSON.stringify([...seen.base])}`;
      const isMinimal = JSON.stringify(seen.named) === JSON.stringify(minimal);
      const mustCompile = isMinimal && expected.outside.length > 0;
      if (!isMinimal) {
        expect(seen.named, context).to.deep.equal(everyChange);
      }
      if (minimal.length > 0) counts.overlapping += 1;
      if (expected.roots.length > minimal.length) counts.agreeing += 1;

      const projectSide = await applied(seed, () => "project");
      expect(projectSide.refusal, context).to.equal(undefined);
      expect(projectSideIssues(seen, projectSide.after), context).to.deep.equal(
        [],
      );

      const draftSide = await applied(seed, () => "draft");
      if (draftSide.refusal === undefined) {
        expect(draftSideIssues(seen, draftSide.after), context).to.deep.equal(
          [],
        );
      } else {
        expect(
          mustCompile,
          `${context}: refused a merge that compiles`,
        ).to.equal(false);
        expect(draftSide.refusal, context).to.equal("invalid_config");
        expect(changed(seen.project, draftSide.after), context).to.deep.equal(
          [],
        );
        expect(draftSide.isDraftKept, context).to.equal(true);
      }
      if (isMinimal) continue;
      counts.uncompiled += 1;
      const mixed = await applied(seed, (pointer) =>
        minimal.includes(pointer) ? "project" : "draft",
      );
      expect(
        draftSide.refusal ?? mixed.refusal,
        `${context}: named every draft change, though the merge and design/'s side on its overlaps both compile`,
      ).to.equal("invalid_config");
    }
    expect(counts.overlapping, JSON.stringify(counts)).to.be.at.least(
      CASES / 5,
    );
    expect(counts.agreeing, JSON.stringify(counts)).to.be.at.least(1);
    expect(counts.uncompiled, JSON.stringify(counts)).to.be.at.least(1);
  });
});
