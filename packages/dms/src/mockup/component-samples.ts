import { Logging } from "@antelopejs/interface-core/logging";
import {
  type BlockSample,
  type BlockSampleVariant,
  type BlockTypeDescriptor,
  ListBlockTypes,
} from "@antelopejs/interface-dms/base/block-types";
import { getDeclaredComponentInfo } from "@antelopejs/interface-dms/page/internal/component-target";
import { compileSpec } from "./compile";
import { type FixtureBatch, readBatch } from "./fixture-batch";
import {
  type JsonObject,
  jsonObjectSchema,
  type MockupNode,
  mockupNameSchema,
  slugOfText,
} from "./model";
import {
  readRegisteredComponents,
  type ReusableComponent,
} from "./module-components";
import { parseSpec } from "./parse-spec";

/** What every tab of the Components tab holds, whatever it is the sample of. */
interface SampleTab {
  /** The tab's id on its card: {@link DEFAULT_SAMPLE_ID} for the card's own sample, the variant's `id` for each other tab. */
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

/** One tab of a block type's card, compiled as a mockup page draws it. */
export interface ComponentSample extends SampleTab {
  kind: "block";
  /** The block type, a key of the catalog. */
  type: string;
}

/** The tab of a module's custom component's card: its sample's options over its defaults, as a one-node page. Its tree names the component by `componentName`, never by a block `type`. */
export interface ModuleComponentSample extends SampleTab {
  kind: "component";
  /** The name the component is registered under, as its card's `componentName`. */
  component: string;
}

/** An entry of the samples answer: a block type's tab or a module component's, told apart by `kind`, so no block type and component name can be taken for each other. */
export type SampleEntry = ComponentSample | ModuleComponentSample;

/** The id of the tab a block type's own `sample` draws; no variant takes it. */
export const DEFAULT_SAMPLE_ID = "default";

const DEFAULT_SAMPLE_LABEL = "Default";

const VARIANT_ID = /^[\w-]{1,80}$/;

/** The mockup name the samples are compiled under: it stands in every fixture route of an answer. */
const SAMPLES_MOCKUP = mockupNameSchema.parse("component-samples");

/** The longest page id the spec accepts. */
const MAX_PAGE_ID = 64;

/** The id a type with no letter or digit takes. */
const FALLBACK_PAGE_ID = "block";

const WATCH_ACTIONS = "watchActions";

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

function warnOnce(key: string, message: string, reasons: readonly string[]) {
  const text = reasons.join("; ");
  if (logged.get(key) === text) return;
  logged.set(key, text);
  Logging.Warn(`[DMS] ${message}`, reasons);
}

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

type TabBody = Omit<BlockSample, "variants" | "label">;

interface Tab {
  id: string;
  label?: string;
  loading?: true;
  body: TabBody;
}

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

interface DrawnPage {
  tree: MockupNode;
  fixtures: FixtureBatch;
}

interface Refused {
  reasons: string[];
}

function compileOnePage(
  spec: string,
  pageId: string,
  moduleComponents?: ReadonlySet<string>,
): DrawnPage | Refused {
  const read = parseSpec(spec);
  if (!read.ok) {
    return {
      reasons: read.issues.map(({ path, message }) => `${path}: ${message}`),
    };
  }
  const compiled = compileSpec(SAMPLES_MOCKUP, read.spec, {
    ...(moduleComponents && { moduleComponents }),
  });
  const page = compiled.pages.find(({ id }) => id === pageId);
  if (compiled.issues.length > 0 || !page || page.tree.length !== 1) {
    return {
      reasons:
        compiled.issues.length > 0
          ? compiled.issues.map(({ path, message }) => `${path}: ${message}`)
          : ["the page compiled to no single block"],
    };
  }
  const { batch } = readBatch({ name: SAMPLES_MOCKUP }, compiled, page);
  return { tree: page.tree[0], fixtures: batch };
}

function sampleOf(
  descriptor: BlockTypeDescriptor,
  tab: Tab,
  pageId: string,
): ComponentSample | undefined {
  const { type } = descriptor;
  const drawn = compileOnePage(specOf(descriptor, tab, pageId), pageId);
  if ("reasons" in drawn) return leaveOut(type, tab.id, drawn.reasons);
  return {
    kind: "block",
    type,
    id: tab.id,
    ...(tab.label !== undefined && { label: tab.label }),
    ...(tab.loading && { loading: tab.loading }),
    ...drawn,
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

/** The options a module component's sample draws it with: what its declaration sets, bar its watch actions, with the sample's own options over them. */
function componentOptionsOf({ component }: ReusableComponent) {
  const declared = jsonObjectSchema.safeParse(
    getDeclaredComponentInfo(component).options,
  );
  const defaults = declared.success
    ? Object.entries(declared.data).filter(([key]) => key !== WATCH_ACTIONS)
    : [];
  return jsonObjectSchema.safeParse({
    ...Object.fromEntries(defaults),
    ...component.metadata.sample?.options,
  });
}

/** The one-page spec that draws the component of `reusable` on `options`, written as the spec file would be. */
function componentSpecOf(
  { entry }: ReusableComponent,
  options: JsonObject,
  pageId: string,
): string {
  return JSON.stringify({
    version: 1,
    pages: [
      {
        id: pageId,
        title: entry.name,
        tree: [{ componentName: entry.componentName, options }],
      },
    ],
  });
}

/** Says once that the tab of the component `name` is left out, until what is wrong with it changes. */
function leaveComponentOut(
  name: string,
  reasons: readonly string[],
): undefined {
  warnOnce(
    `component:${name}`,
    `the Components tab draws no sample for component "${name}": it does not compile`,
    reasons,
  );
  return undefined;
}

function componentSampleOf(
  reusable: ReusableComponent,
  pageId: string,
): ModuleComponentSample | undefined {
  const { componentName } = reusable.entry;
  const options = componentOptionsOf(reusable);
  if (!options.success) {
    return leaveComponentOut(
      componentName,
      options.error.issues.map(
        ({ path, message }) => `${path.join(".")}: ${message}`,
      ),
    );
  }
  const drawn = compileOnePage(
    componentSpecOf(reusable, options.data, pageId),
    pageId,
    new Set([componentName]),
  );
  if ("reasons" in drawn)
    return leaveComponentOut(componentName, drawn.reasons);
  return {
    kind: "component",
    component: componentName,
    id: DEFAULT_SAMPLE_ID,
    ...drawn,
  };
}

/**
 * The tab of the card of each reusable custom component of `components`, its
 * `sample`'s options over what its declaration sets, compiled as a one-node
 * page through the compiler a block's tab goes through. A component whose
 * sample does not compile is left out, and logged once. Compiled at each read,
 * as the registry may hold other components since the last.
 */
export function moduleComponentSamples(
  components: readonly ReusableComponent[],
): ModuleComponentSample[] {
  const ids = pageIdsOf(
    components.map(({ entry }) => `component ${entry.componentName}`),
  );
  return components.flatMap((reusable, index) => {
    try {
      const sample = componentSampleOf(reusable, ids[index]);
      return sample ? [sample] : [];
    } catch (error) {
      leaveComponentOut(reusable.entry.componentName, [
        error instanceof Error ? error.message : String(error),
      ]);
      return [];
    }
  });
}

/**
 * What the samples route answers: the tabs of every block type, then the tab
 * of every reusable custom component the modules register, each told apart by
 * its `kind`.
 */
export async function sampleEntries(): Promise<SampleEntry[]> {
  return [
    ...componentSamples(),
    ...moduleComponentSamples(await readRegisteredComponents()),
  ];
}
