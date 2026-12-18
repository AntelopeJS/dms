import type {
  CalendarResource,
  CalendarResourceGroup,
} from "../../../types/calendar.generated";
import type { CalendarOccurrence } from "./calendarModel";

/** What decides the resources a view shows. */
export interface CalendarResourceChoice {
  /** The resources the sidebar hid. Read by a view without `resourcesAtOnce`. */
  hidden: ReadonlySet<string>;
  /** The resources picked in the view, the oldest first. Read by a view with `resourcesAtOnce`. */
  picked: readonly string[];
  /** The view's `resourcesAtOnce`. */
  limit: number | undefined;
}

/**
 * The picked ids of `resources` a view with `resourcesAtOnce` shows: the
 * listed ones of `picked`, the newest `limit` at most, else the first
 * `limit` resources.
 */
export function pickedAmong(
  resources: readonly CalendarResource[],
  picked: readonly string[],
  limit: number,
): string[] {
  const listed = new Set(resources.map((resource) => resource.id));
  const kept = picked.filter((id) => listed.has(id));
  if (kept.length) return kept.slice(-limit);
  return resources.slice(0, limit).map((resource) => resource.id);
}

/**
 * The pick after a click on `id` in a view with `resourcesAtOnce`: a click on
 * a resource not picked adds it and drops the oldest ones past `limit`, so
 * with 1 it acts as a radio; a click on a picked one unpicks it unless it is
 * the only one.
 */
export function togglePickedResource(
  picked: readonly string[],
  resources: readonly CalendarResource[],
  limit: number,
  id: string,
): string[] {
  const current = pickedAmong(resources, picked, limit);
  if (current.includes(id))
    return current.length > 1 ? current.filter((held) => held !== id) : current;
  return [...current, id].slice(-limit);
}

/**
 * The listed ids of `hidden`, none when that would hide every resource, so
 * a column or a row always stays.
 */
export function hiddenAmong(
  resources: readonly CalendarResource[],
  hidden: ReadonlySet<string>,
): Set<string> {
  const listed = resources
    .map((resource) => resource.id)
    .filter((id) => hidden.has(id));
  return listed.length < resources.length ? new Set(listed) : new Set();
}

/** The hidden ids after a click on `id`: the last resource shown cannot be hidden. */
export function toggleHiddenResource(
  hidden: ReadonlySet<string>,
  resources: readonly CalendarResource[],
  id: string,
): Set<string> {
  const current = hiddenAmong(resources, hidden);
  if (current.has(id)) {
    current.delete(id);
    return current;
  }
  const next = new Set(current).add(id);
  return hiddenAmong(resources, next).has(id) ? next : current;
}

/** The resources a view shows, in the order they are declared. */
export function shownAmong(
  resources: readonly CalendarResource[],
  choice: CalendarResourceChoice,
): CalendarResource[] {
  if (choice.limit === undefined) {
    const hidden = hiddenAmong(resources, choice.hidden);
    return resources.filter((resource) => !hidden.has(resource.id));
  }
  const picked = new Set(pickedAmong(resources, choice.picked, choice.limit));
  return resources.filter((resource) => picked.has(resource.id));
}

/** A run of resources under one group; `group` is `null` for the ones of no group. */
export interface CalendarResourceSection {
  group: CalendarResourceGroup | null;
  resources: CalendarResource[];
}

/**
 * The resources by group: the ones of no group (or of a group nobody
 * declared a label for) first, then each declared group that holds some, in
 * the order declared.
 */
export function groupResources(
  resources: readonly CalendarResource[],
  groups: readonly CalendarResourceGroup[],
): CalendarResourceSection[] {
  const declared = new Set(groups.map((group) => group.id));
  const loose = resources.filter(
    (resource) => !resource.group || !declared.has(resource.group),
  );
  const sections: CalendarResourceSection[] = loose.length
    ? [{ group: null, resources: loose }]
    : [];
  for (const group of groups) {
    const members = resources.filter((resource) => resource.group === group.id);
    if (members.length) sections.push({ group, resources: members });
  }
  return sections;
}

/** The occurrences planned on each resource of `shown`, by resource id; an event on no shown resource is in none. */
export function occurrencesByResource(
  occurrences: readonly CalendarOccurrence[],
  shown: readonly CalendarResource[],
): Map<string, CalendarOccurrence[]> {
  const byResource = new Map<string, CalendarOccurrence[]>(
    shown.map((resource) => [resource.id, []]),
  );
  for (const occurrence of occurrences)
    for (const id of new Set(occurrence.resourceIds))
      byResource.get(id)?.push(occurrence);
  return byResource;
}
