import { readFileSync, writeFileSync } from "node:fs";
import { isAbsolute, join, relative, sep } from "node:path";
import type { DmsVitePluginEntry } from "#dms/frontend-build";

type VitePlugin = Extract<DmsVitePluginEntry, { name: string }>;

/** What the grouping reads of Rolldown's module graph. */
export interface ModuleGraph {
  getModuleInfo(id: string): {
    readonly importedIds: readonly string[];
    readonly dynamicImporters: readonly string[];
  } | null;
}

/** A Vite manifest entry, as far as the grouping reads and writes it. */
interface ManifestEntry {
  file: string;
  src?: string;
}

type Manifest = Map<string, ManifestEntry>;

/**
 * Lazy components that always load together, and the chunk the code only
 * they load goes to: the mockup page's component and layout, and the preview
 * frame's. A surface `within` another is a part the other loads on demand:
 * the code it shares with that surface stays in that surface's chunk.
 */
const SURFACES = [
  {
    chunk: "mockup-viewer",
    roots:
      /[\\/]layers[\\/]dms-(?:ui[\\/]app[\\/]components[\\/]block-preview[\\/]MockupViewer|layout[\\/]app[\\/]custom-layouts[\\/]MockupLayout)\.vue$/,
  },
  {
    chunk: "mockup-viewer-components",
    within: "mockup-viewer",
    roots:
      /[\\/]block-preview[\\/]design-system[\\/]components[\\/]ComponentsMode\.vue$/,
  },
  {
    chunk: "mockup-viewer-design",
    within: "mockup-viewer",
    roots: /[\\/]block-preview[\\/]design-system[\\/]MockupDesignMode\.vue$/,
  },
  {
    chunk: "mockup-viewer-database",
    within: "mockup-viewer",
    roots: /[\\/]block-preview[\\/]MockupDatabase\.vue$/,
  },
  {
    chunk: "mockup-viewer-design-start",
    within: "mockup-viewer",
    roots: /[\\/]design-system[\\/]start[\\/]DesignStartModal\.vue$/,
  },
  {
    chunk: "mockup-viewer-inspector-controls",
    within: "mockup-viewer",
    roots: /[\\/]block-preview[\\/]MockupInspectorRangeOrSwitch\.vue$/,
  },
  {
    chunk: "block-preview",
    roots:
      /[\\/]layers[\\/]dms-(?:ui[\\/]app[\\/]components[\\/]block-preview[\\/]BlockPreview|layout[\\/]app[\\/]custom-layouts[\\/]PreviewLayout)\.vue$/,
  },
] as const;

type SurfaceChunk = (typeof SURFACES)[number]["chunk"];

const SURFACE_CHUNKS = new Set<string>(SURFACES.map(({ chunk }) => chunk));

/**
 * The SFC export helper every component imports. Left to Rolldown it lands in
 * the chunk of one component, and each page that draws any component then
 * loads that component's script and stylesheet with it.
 */
const EXPORT_HELPER = /plugin-vue:export-helper/;

const QUERY_OR_HASH = /[?#].*$/;

/** Every module `roots` import statically, directly or not, the roots included. */
function staticClosure(
  graph: ModuleGraph,
  roots: readonly string[],
): Set<string> {
  const reached = new Set<string>();
  const pending = [...roots];
  for (let id = pending.pop(); id !== undefined; id = pending.pop()) {
    if (reached.has(id)) continue;
    reached.add(id);
    pending.push(...(graph.getModuleInfo(id)?.importedIds ?? []));
  }
  return reached;
}

/**
 * The chunk of each module of `ids` that only one surface loads: reached
 * statically from that surface's roots and not from the surface it is a part
 * of, nor from a lazily loaded module the surface and its parts do not reach.
 * A module any other page or surface also loads is left out, so a page loads
 * a surface's chunk only when it loads that surface, and then loads all of it
 * anyway.
 */
export function surfaceChunks(
  ids: readonly string[],
  graph: ModuleGraph,
): Map<string, SurfaceChunk> {
  const lazy = ids.filter(
    (id) => (graph.getModuleInfo(id)?.dynamicImporters.length ?? 0) > 0,
  );
  const rootsOf = (chunk: SurfaceChunk) =>
    SURFACES.filter((surface) => surface.chunk === chunk).flatMap(({ roots }) =>
      ids.filter((id) => roots.test(id)),
    );
  const chunks = new Map<string, SurfaceChunk>();
  for (const surface of SURFACES) {
    const parent =
      "within" in surface
        ? staticClosure(graph, rootsOf(surface.within))
        : new Set<string>();
    const parts = SURFACES.filter(
      (part) => "within" in part && part.within === surface.chunk,
    ).flatMap(({ chunk }) => rootsOf(chunk));
    const own = new Set(
      [...staticClosure(graph, rootsOf(surface.chunk))].filter(
        (id) => !parent.has(id),
      ),
    );
    const reached = staticClosure(graph, [...own, ...parts]);
    const elsewhere = staticClosure(
      graph,
      lazy.filter((id) => !reached.has(id)),
    );
    for (const id of own) if (!elsewhere.has(id)) chunks.set(id, surface.chunk);
  }
  return chunks;
}

/**
 * `manifest` with an entry for each source file of a surface's chunk that has
 * none, a copy of the chunk's own entry. Vite keys a chunk by the module it
 * was made for, and a group has none, so the server, which links the
 * stylesheets of each component it rendered by its key, would find no
 * stylesheet for the surface's components.
 */
export function withSurfaceModules(
  manifest: Manifest,
  chunk: { fileName: string; moduleIds: readonly string[] },
  root: string,
): Manifest {
  const own = [...manifest.values()].find(
    (entry) => entry.file === chunk.fileName,
  );
  if (!own) return manifest;
  const next = new Map(manifest);
  for (const id of chunk.moduleIds) {
    const file = id.replace(QUERY_OR_HASH, "");
    if (!isAbsolute(file)) continue;
    const key = relative(root, file).split(sep).join("/");
    if (!next.has(key)) next.set(key, { ...own, src: key });
  }
  return next;
}

/**
 * Puts the code only the mockup viewer loads in one chunk, and the code only
 * its preview frame loads in another, in place of the dozens of small chunks
 * Rolldown would make of it, since every component of the registry is a lazy
 * entry of its own. Code another page also loads keeps Rolldown's splitting.
 */
export function viewerChunks(): VitePlugin {
  let root = "";
  return {
    name: "dms-viewer-chunks",
    configResolved(config) {
      root = config.root;
    },
    configEnvironment(name) {
      if (name !== "client") return;
      const candidates: string[] = [];
      let chunks: Map<string, SurfaceChunk> | undefined;
      return {
        build: {
          rolldownOptions: {
            output: {
              codeSplitting: {
                groups: [
                  {
                    name: "vue-export-helper",
                    test: EXPORT_HELPER,
                    priority: 2,
                  },
                  {
                    name: (id: string, graph: ModuleGraph) => {
                      chunks ??= surfaceChunks(candidates, graph);
                      return chunks.get(id) ?? null;
                    },
                    test: (id: string) => {
                      candidates.push(id);
                      return true;
                    },
                    includeDependenciesRecursively: false,
                  },
                ],
              },
            },
          },
        },
      };
    },
    writeBundle(options, bundle) {
      if (this.environment.name !== "client" || !options.dir) return;
      const path = join(options.dir, ".vite/manifest.json");
      let manifest: Manifest = new Map(
        Object.entries(
          // SAFETY: Vite wrote this file in this build, a manifest keyed by source path.
          JSON.parse(readFileSync(path, "utf8")) as Record<
            string,
            ManifestEntry
          >,
        ),
      );
      for (const output of Object.values(bundle)) {
        if (output.type === "chunk" && SURFACE_CHUNKS.has(output.name)) {
          manifest = withSurfaceModules(manifest, output, root);
        }
      }
      writeFileSync(
        path,
        JSON.stringify(Object.fromEntries(manifest), null, 2),
      );
    },
  };
}
