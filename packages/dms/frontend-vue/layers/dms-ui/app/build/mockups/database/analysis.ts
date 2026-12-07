import type { MappingProposal, OpenItem, ProposedResource } from "./types";

/** A screen the analysis proposes for a table of the database. */
export interface ProposedScreen {
  relation: string;
  title: string;
  /** The analysis proposes it; a relation it only asks about starts unticked. */
  ticked: boolean;
}

/** The relations the analysis asks a purpose question about, which start unticked. */
function askedResources(proposal: MappingProposal): ProposedResource[] {
  return proposal.open.flatMap((item) =>
    item.kind === "purpose" && item.resource ? [item.resource] : [],
  );
}

/** How many tables the analysis read: the ones it settled and the ones it asks about. */
export function tableCount(proposal: MappingProposal): number {
  return proposal.resources.length + askedResources(proposal).length;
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

/** The screens the analysis proposes, pre-ticked, then those it asks about, unticked. */
export function screensOf(proposal: MappingProposal): ProposedScreen[] {
  const kept = keptFromPages(proposal);
  return [
    ...proposal.resources.map((resource) => ({ resource, ticked: true })),
    ...askedResources(proposal).map((resource) => ({
      resource,
      ticked: false,
    })),
  ]
    .filter(({ resource }) => !kept.has(resource.relation))
    .map(({ resource, ticked }) => ({
      relation: resource.relation,
      title: resource.title.value.trim() || resource.relation,
      ticked,
    }));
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
