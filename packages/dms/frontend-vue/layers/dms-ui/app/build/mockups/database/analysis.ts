import type { MappingProposal, OpenItem, ProposedResource } from "./types";

/** A table of the database to tick as a screen of the mockup. */
export interface ProposedScreen {
  relation: string;
  title: string;
  /** It starts ticked: a relation the analysis only asks about starts unticked. */
  ticked: boolean;
  /** How many of its columns a field type reads. */
  fields: number;
  /** The relations its columns refer to and those whose columns refer to it, sorted. */
  links: string[];
}

/** A relation to offer as a screen, and whether it starts ticked. */
interface Offered {
  resource: ProposedResource;
  ticked: boolean;
}

/** The relations the analysis asks a purpose question about, which start unticked. */
function askedResources(proposal: MappingProposal): ProposedResource[] {
  return proposal.open.flatMap((item) =>
    item.kind === "purpose" && item.resource ? [item.resource] : [],
  );
}

/** Every relation the analysis read: the ones it settled and the ones it asks about. */
function readBy(proposal: MappingProposal): ProposedResource[] {
  return [...proposal.resources, ...askedResources(proposal)];
}

/** How many tables the analysis read: the ones it settled and the ones it asks about. */
export function tableCount(proposal: MappingProposal): number {
  return readBy(proposal).length;
}

/**
 * The relations the catalog keeps from a page (no key, a link table): mapped
 * for stats as proposed, never offered as a screen. A stats-only verdict that
 * is a default is a screen.
 */
function keptFromPages(proposal: MappingProposal): Set<string> {
  return new Set(
    proposal.resources
      .filter(({ tableView }) => !tableView.value && tableView.kind === "fact")
      .map(({ relation }) => relation),
  );
}

/** Each relation's links: the relations its columns refer to, and those whose columns refer to it. */
function linksOf(
  resources: readonly ProposedResource[],
): Map<string, Set<string>> {
  const links = new Map<string, Set<string>>();
  const link = (from: string, to: string) => {
    if (from !== to) links.set(from, (links.get(from) ?? new Set()).add(to));
  };
  for (const { relation, fields } of resources) {
    for (const field of fields) {
      const target = field.relation?.value;
      if (target === undefined) continue;
      link(relation, target);
      link(target, relation);
    }
  }
  return links;
}

/** The offered relations as screens, each once; their links count every relation of `linked`. */
function screensFrom(
  offered: readonly Offered[],
  linked: readonly ProposedResource[],
): ProposedScreen[] {
  const links = linksOf(linked);
  const seen = new Set<string>();
  return offered.flatMap(({ resource, ticked }) => {
    const { relation } = resource;
    if (seen.has(relation)) return [];
    seen.add(relation);
    return [
      {
        relation,
        title: resource.title.value.trim() || relation,
        ticked,
        fields: resource.fields.length,
        links: [...(links.get(relation) ?? [])].sort(),
      },
    ];
  });
}

/** The relations the proposal offers as screens, the ones it proposes ticked, the ones it asks about not. */
function offeredBy(proposal: MappingProposal): Offered[] {
  const kept = keptFromPages(proposal);
  return [
    ...proposal.resources.map((resource) => ({ resource, ticked: true })),
    ...askedResources(proposal).map((resource) => ({
      resource,
      ticked: false,
    })),
  ].filter(({ resource }) => !kept.has(resource.relation));
}

/** The screens the analysis proposes, pre-ticked, then those it asks about, unticked. */
export function screensOf(proposal: MappingProposal): ProposedScreen[] {
  return screensFrom(offeredBy(proposal), readBy(proposal));
}

/**
 * The tables of a connection the project already has, every one ticked: the
 * relations its tables modules map, then those its latest analysis offers,
 * when it has one.
 */
export function connectionScreens(
  mapped: readonly ProposedResource[],
  proposal: MappingProposal | undefined,
): ProposedScreen[] {
  const analysed = proposal ? offeredBy(proposal) : [];
  return screensFrom(
    [...mapped, ...analysed.map(({ resource }) => resource)].map(
      (resource) => ({ resource, ticked: true }),
    ),
    [...mapped, ...(proposal ? readBy(proposal) : [])],
  );
}

/** The schemas a question pre-checks: `public`, or else the one with the most tables. */
export function preferredSchemas(item: OpenItem): string[] {
  const values = item.options.map((option) => String(option.value));
  if (values.includes("public")) return ["public"];
  const counted = item.options.map((option) => ({
    value: String(option.value),
    count: Number(/\((\d+)\)$/.exec(option.title)?.[1] ?? 0),
  }));
  const [largest] = counted.sort((a, b) => b.count - a.count);
  return largest ? [largest.value] : [];
}
