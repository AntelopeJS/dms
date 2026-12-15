import { Logging } from "@antelopejs/interface-core/logging";
import {
  type BlockSample,
  type BlockSampleVariant,
  type BlockTypeDescriptor,
  ListBlockTypes,
} from "@antelopejs/interface-dms/base/block-types";
import { compileSpec } from "./compile";
import { type FixtureBatch, readBatch } from "./fixture-batch";
import { type MockupNode, mockupNameSchema, slugOfText } from "./model";
import { parseSpec } from "./parse-spec";

/** One tab of a block type's card, compiled as a mockup page draws it. */
export interface ComponentSample {
  /** The block type, a key of the catalog. */
  type: string;
  /** The tab's id on its card: {@link DEFAULT_SAMPLE_ID} for the type's own sample, the variant's `id` for each other tab. */
  id: string;
  /** The tab label, on every tab of a type that has variants and on none of a type that has not. */
  label?: string;
  /** Set on a tab drawn while its data loads: the preview answers none of its fixtures. */
  loading?: true;
  /** The compiled tab, in the tree format `DmsBlockPreview` draws (a `MockupNode`): what a mockup page's compiled tree holds for this one root, the block itself or, when the sample names a `parent`, the parent that holds it. */
  tree: MockupNode;
  /** The fixtures the tree reads, keyed by their fixture route (`/api/mockup/<name>/pages/<page>/fixtures/<key>`), exactly what the page's batch route answers before it is serialized; `{}` when it reads none. */
  fixtures: FixtureBatch;
}

/** The id of the tab a block type's own `sample` draws; no variant takes it. */
export const DEFAULT_SAMPLE_ID = "default";

/** The label of the tab of a block type's own `sample` that sets none, when the type has variants. */
const DEFAULT_SAMPLE_LABEL = "Default";

/** What a variant `id` is made of: it reaches the URL of the Components tab. */
const VARIANT_ID = /^[\w-]{1,80}$/;

/** The mockup name the samples are compiled under: it stands in every fixture route of an answer. */
const SAMPLES_MOCKUP = mockupNameSchema.parse("component-samples");

/** The longest page id the spec accepts. */
const MAX_PAGE_ID = 64;

/** The id a type with no letter or digit takes. */
const FALLBACK_PAGE_ID = "block";

/** What was last logged for each tab, so one that stays broken is told once. */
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

/** Warns with `message` and `reasons`, once for `key` until what is wrong with it changes. */
function warnOnce(key: string, message: string, reasons: readonly string[]) {
  const text = reasons.join("; ");
  if (logged.get(key) === text) return;
  logged.set(key, text);
  Logging.Warn(`[DMS] ${message}`, reasons);
}

/** Says once that the tab `id` of `type` is left out, until what is wrong with it changes. */
function leaveOut(
  type: string,
  id: string,
  reasons: readonly string[],
): undefined {
  warnOnce(
    `${type}/${id}`,
    `the Components tab draws no "${id}" sample for block type "${type}": it does not compile`,
    reasons,
  );
  return undefined;
}

/** What a tab is drawn from: the part of a sample that is the same on a variant. */
type TabBody = Omit<BlockSample, "variants" | "label">;

/** One tab of a block type's card, before it is compiled. */
interface Tab {
  id: string;
  label?: string;
  loading?: true;
  body: TabBody;
}

/** The variants of `type` that keep an id of their own, and the ones that do not, told once. */
function ownVariants(
  type: string,
  variants: readonly BlockSampleVariant[],
): BlockSampleVariant[] {
  const taken = new Set([DEFAULT_SAMPLE_ID]);
  const reasons: string[] = [];
  const kept = variants.filter(({ id }) => {
    const problem = !VARIANT_ID.test(id)
      ? "is not made of letters, digits, _ and -"
      : id === DEFAULT_SAMPLE_ID
        ? "names the sample itself"
        : taken.has(id)
          ? "is the id of an earlier variant"
          : undefined;
    taken.add(id);
    if (problem) reasons.push(`variant "${id}" ${problem}`);
    return problem === undefined;
  });
  if (reasons.length > 0) {
    warnOnce(
      `${type}/variants`,
      `the Components tab leaves out variants of the sample of block type "${type}"`,
      reasons,
    );
  }
  return kept;
}

/** The tabs of `descriptor`'s card: its own sample first, then each variant in order. */
function tabsOf(descriptor: BlockTypeDescriptor): Tab[] {
  const sample = descriptor.sample ?? {};
  const variants = ownVariants(descriptor.type, sample.variants ?? []);
  return [
    {
      id: DEFAULT_SAMPLE_ID,
      ...(variants.length > 0 && {
        label: sample.label ?? DEFAULT_SAMPLE_LABEL,
      }),
      body: sample,
    },
    ...variants.map((variant): Tab => ({
      id: variant.id,
      label: variant.label,
      ...(variant.loading && { loading: variant.loading }),
      body: variant,
    })),
  ];
}

/** The one-page spec that draws `tab` of `descriptor`, written as the spec file would be. */
function specOf(
  descriptor: BlockTypeDescriptor,
  tab: Tab,
  pageId: string,
): string {
  const { body } = tab;
  const block = {
    type: descriptor.type,
    ...(body.options && { options: body.options }),
    ...(body.children && { children: body.children }),
  };
  const { parent } = body;
  const root = parent
    ? {
        type: parent.type,
        ...(parent.options && { options: parent.options }),
        children: [...(parent.before ?? []), block, ...(parent.after ?? [])],
      }
    : block;
  return JSON.stringify({
    version: 1,
    pages: [
      {
        id: pageId,
        title: descriptor.meta.name,
        ...(body.fixtures && { fixtures: body.fixtures }),
        tree: [root],
      },
    ],
  });
}

/** The compiled `tab` of `descriptor`, or undefined, and said so once, when it does not compile. */
function sampleOf(
  descriptor: BlockTypeDescriptor,
  tab: Tab,
  pageId: string,
): ComponentSample | undefined {
  const { type } = descriptor;
  const read = parseSpec(specOf(descriptor, tab, pageId));
  if (!read.ok) {
    return leaveOut(
      type,
      tab.id,
      read.issues.map(({ path, message }) => `${path}: ${message}`),
    );
  }
  const compiled = compileSpec(SAMPLES_MOCKUP, read.spec);
  const page = compiled.pages.find(({ id }) => id === pageId);
  if (compiled.issues.length > 0 || !page || page.tree.length !== 1) {
    return leaveOut(
      type,
      tab.id,
      compiled.issues.length > 0
        ? compiled.issues.map(({ path, message }) => `${path}: ${message}`)
        : ["the page compiled to no single block"],
    );
  }
  const { batch } = readBatch({ name: SAMPLES_MOCKUP }, compiled, page);
  return {
    type,
    id: tab.id,
    ...(tab.label !== undefined && { label: tab.label }),
    ...(tab.loading && { loading: tab.loading }),
    tree: page.tree[0],
    fixtures: batch,
  };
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
  const tabs = catalog
    .filter(({ sample }) => sample !== null)
    .flatMap((descriptor) =>
      tabsOf(descriptor).map((tab) => ({ descriptor, tab })),
    );
  const ids = pageIdsOf(tabs.map(({ descriptor }) => descriptor.type));
  return tabs.flatMap(({ descriptor, tab }, index) => {
    try {
      const sample = sampleOf(descriptor, tab, ids[index]);
      return sample ? [sample] : [];
    } catch (error) {
      leaveOut(descriptor.type, tab.id, [
        error instanceof Error ? error.message : String(error),
      ]);
      return [];
    }
  });
}

/**
 * The tabs of the card of every registered block type whose `sample` is not
 * `null`, in the order `ListBlockTypes` lists the types, a type's own sample
 * first and then each of its variants: each compiled through the compiler a
 * mockup page goes through, on a page of its own, with the fixtures it reads.
 * A tab that does not compile is left out, and logged once, as is a variant
 * whose id repeats or names the sample itself; a type with no sample is drawn
 * with its defaults. The cards are compiled again only when a block type
 * registers or registers again.
 */
export function componentSamples(): ComponentSample[] {
  const catalog = ListBlockTypes();
  if (memo && isSameCatalog(memo.descriptors, catalog)) return memo.samples;
  const samples = compileSamples(catalog);
  memo = { descriptors: catalog, samples };
  return samples;
}
