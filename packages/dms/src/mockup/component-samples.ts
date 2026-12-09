import { Logging } from "@antelopejs/interface-core/logging";
import {
  type BlockTypeDescriptor,
  ListBlockTypes,
} from "@antelopejs/interface-dms/base/block-types";
import { compileSpec } from "./compile";
import { type FixtureBatch, readBatch } from "./fixture-batch";
import { type MockupNode, mockupNameSchema, slugOfText } from "./model";
import { parseSpec } from "./parse-spec";

/** One block type's card preview, compiled as a mockup page draws it. */
export interface ComponentSample {
  /** The block type, a key of the catalog. */
  type: string;
  /** The compiled block, in the tree format `DmsBlockPreview` draws (a `MockupNode`): what a mockup page's compiled tree holds for this one node. */
  tree: MockupNode;
  /** The fixtures the tree reads, keyed by their fixture route (`/api/mockup/<name>/pages/<page>/fixtures/<key>`), exactly what the page's batch route answers before it is serialized; `{}` when it reads none. */
  fixtures: FixtureBatch;
}

/** The mockup name the samples are compiled under: it stands in every fixture route of an answer. */
const SAMPLES_MOCKUP = mockupNameSchema.parse("component-samples");

/** The longest page id the spec accepts. */
const MAX_PAGE_ID = 64;

/** The id a type with no letter or digit takes. */
const FALLBACK_PAGE_ID = "block";

/** What was last logged for each type, so a card that stays broken is told once. */
const logged = new Map<string, string>();

/** `type` as a lowercase page id, `KpiCard` as `kpi-card`. */
function pageIdOf(type: string): string {
  const words = type.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase();
  return slugOfText(words, MAX_PAGE_ID) || FALLBACK_PAGE_ID;
}

/** A page id for each of `types`, in their order, no two alike: the second `kpi-card` is `kpi-card-2`. */
function pageIdsOf(types: readonly string[]): string[] {
  const taken = new Set<string>();
  return types.map((type) => {
    const base = pageIdOf(type);
    let id = base;
    for (let count = 2; taken.has(id); count += 1) {
      const suffix = `-${count}`;
      id = `${base.slice(0, MAX_PAGE_ID - suffix.length)}${suffix}`;
    }
    taken.add(id);
    return id;
  });
}

/** Says once that the card of `type` is left out, until what is wrong with it changes. */
function leaveOut(type: string, reasons: readonly string[]): undefined {
  const text = reasons.join("; ");
  if (logged.get(type) === text) return undefined;
  logged.set(type, text);
  Logging.Warn(
    `[DMS] the Components tab draws no card for block type "${type}": its sample does not compile`,
    reasons,
  );
  return undefined;
}

/** The one-page spec that draws `descriptor` on its sample, written as the spec file would be. */
function specOf(descriptor: BlockTypeDescriptor, pageId: string): string {
  const { sample } = descriptor;
  return JSON.stringify({
    version: 1,
    pages: [
      {
        id: pageId,
        title: descriptor.meta.name,
        ...(sample?.fixtures && { fixtures: sample.fixtures }),
        tree: [
          {
            type: descriptor.type,
            ...(sample?.options && { options: sample.options }),
            ...(sample?.children && { children: sample.children }),
          },
        ],
      },
    ],
  });
}

/** The card of `descriptor`, or undefined, and said so once, when its sample does not compile. */
function sampleOf(
  descriptor: BlockTypeDescriptor,
  pageId: string,
): ComponentSample | undefined {
  const read = parseSpec(specOf(descriptor, pageId));
  if (!read.ok) {
    return leaveOut(
      descriptor.type,
      read.issues.map(({ path, message }) => `${path}: ${message}`),
    );
  }
  const compiled = compileSpec(SAMPLES_MOCKUP, read.spec);
  const page = compiled.pages.find(({ id }) => id === pageId);
  if (compiled.issues.length > 0 || !page || page.tree.length !== 1) {
    return leaveOut(
      descriptor.type,
      compiled.issues.length > 0
        ? compiled.issues.map(({ path, message }) => `${path}: ${message}`)
        : ["the page compiled to no single block"],
    );
  }
  const { batch } = readBatch({ name: SAMPLES_MOCKUP }, compiled, page);
  return { type: descriptor.type, tree: page.tree[0], fixtures: batch };
}

/** The cards of one reading of the catalog, and the descriptors they were compiled from. */
interface Memo {
  descriptors: readonly BlockTypeDescriptor[];
  samples: ComponentSample[];
}

let memo: Memo | undefined;

/** Whether `a` and `b` list the very same descriptors: the registry hands out one frozen descriptor per type until the type registers again. */
function isSameCatalog(
  a: readonly BlockTypeDescriptor[],
  b: readonly BlockTypeDescriptor[],
): boolean {
  return a.length === b.length && a.every((entry, index) => entry === b[index]);
}

function compileSamples(
  catalog: readonly BlockTypeDescriptor[],
): ComponentSample[] {
  const descriptors = catalog.filter(({ sample }) => sample !== null);
  const ids = pageIdsOf(descriptors.map(({ type }) => type));
  return descriptors.flatMap((descriptor, index) => {
    try {
      const sample = sampleOf(descriptor, ids[index]);
      return sample ? [sample] : [];
    } catch (error) {
      leaveOut(descriptor.type, [
        error instanceof Error ? error.message : String(error),
      ]);
      return [];
    }
  });
}

/**
 * The card of every registered block type whose `sample` is not `null`, in
 * the order `ListBlockTypes` lists them: the block on its sample, compiled
 * through the compiler a mockup page goes through, with the fixtures it reads.
 * A type whose sample does not compile is left out, and logged once; a type
 * with no sample is drawn with its defaults. The cards are compiled again only
 * when a block type registers or registers again.
 */
export function componentSamples(): ComponentSample[] {
  const catalog = ListBlockTypes();
  if (memo && isSameCatalog(memo.descriptors, catalog)) return memo.samples;
  const samples = compileSamples(catalog);
  memo = { descriptors: catalog, samples };
  return samples;
}
