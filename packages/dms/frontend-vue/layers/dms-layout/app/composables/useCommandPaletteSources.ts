import type { CommandPaletteGroup } from "@nuxt/ui";
import { hideSearchTextMatches } from "#dms-ui/app/utils/commandPaletteSearchText";
import { isFunction } from "#dms-core/app/utils/type-check";

/**
 * A contributor of command-palette (Ctrl/Cmd+K) groups. Like
 * {@link HeaderAction}, sources live in keyed DMS app state so any module's
 * layer can register one without a build-time dependency on this layer.
 *
 * Because sources carry callables (`groups`, item `onSelect`), they must be
 * registered from CLIENT context (a `.client` plugin or component setup):
 * function values are not part of the SSR payload, so a server-side
 * registration would arrive on the client stripped. `useCommandPaletteGroups`
 * defensively drops such entries, so a stray server-side registration
 * degrades to "commands not shown" rather than a runtime crash.
 */
export interface CommandPaletteSource {
  /** Unique key: dedup on `register` (upsert) and target of `unregister`. */
  id: string;
  /**
   * Position of this source's groups relative to other sources, ascending.
   * Defaults to `100`; sources sharing the same effective order preserve
   * registration order. Applies to the initial (empty-search) view — while
   * the user types, the palette reorders groups by match relevance.
   */
  order?: number;
  /**
   * Builds the groups this source contributes. Evaluated inside a `computed`,
   * so any reactive state read here updates the palette automatically.
   * Return `[]` when there is nothing to show. Prefix group ids with the
   * source id: ids are global to the palette and a collision silently merges
   * the colliding groups' items under the first group's header.
   */
  groups: () => CommandPaletteGroup[];
}

const COMMAND_PALETTE_SOURCES_STATE_KEY = "dms:command-palette-sources";
const DEFAULT_SOURCE_ORDER = 100;

function sourceOrder(source: CommandPaletteSource): number {
  return source.order ?? DEFAULT_SOURCE_ORDER;
}

function isSourceRenderable(source: CommandPaletteSource): boolean {
  return isFunction(source.groups);
}

function useCommandPaletteSourceState() {
  return useDmsState<CommandPaletteSource[]>(
    COMMAND_PALETTE_SOURCES_STATE_KEY,
    () => [],
  );
}

export function registerCommandPaletteSource(
  source: CommandPaletteSource,
): void {
  const sources = useCommandPaletteSourceState();
  const next = sources.value.filter((entry) => entry.id !== source.id);
  next.push(source);
  sources.value = next;
}

export function unregisterCommandPaletteSource(id: string): void {
  const sources = useCommandPaletteSourceState();
  sources.value = sources.value.filter((entry) => entry.id !== id);
}

function safeSourceGroups(source: CommandPaletteSource): CommandPaletteGroup[] {
  try {
    return source.groups();
  } catch (error) {
    console.error(
      `[command-palette] source "${source.id}" failed to build groups`,
      error,
    );
    return [];
  }
}

/**
 * Aggregated groups from every registered {@link CommandPaletteSource},
 * ordered by source `order`. A source whose `groups` getter throws is
 * skipped so it cannot take the other sources down with it. Every group goes
 * through {@link hideSearchTextMatches}, so a source can set
 * {@link COMMAND_PALETTE_SEARCH_TEXT_KEY} without minding the rendering. Fed to
 * `UDashboardSearch` by the DMS; consumers normally only need
 * `registerCommandPaletteSource`.
 */
export function useCommandPaletteGroups() {
  const sources = useCommandPaletteSourceState();

  const orderedSources = computed<CommandPaletteSource[]>(() =>
    sources.value
      .filter(isSourceRenderable)
      .sort((a, b) => sourceOrder(a) - sourceOrder(b)),
  );

  const groups = computed<CommandPaletteGroup[]>(() =>
    orderedSources.value.flatMap(safeSourceGroups).map(hideSearchTextMatches),
  );

  return { groups };
}
