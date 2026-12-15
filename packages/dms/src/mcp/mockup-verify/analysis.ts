import {
  CUSTOM_PAGE_FIELDS,
  type CompiledSpec,
  compileSpecWithModules,
  defaultMockupsDir,
  type MockupIssue,
  type MockupName,
  type MockupNode,
  type MockupSpec,
  parseSpec,
  projectCompile,
  readSpecText,
} from "../../mockup";
import { SKETCH_TYPE } from "../../mockup/sketch";

/** A sketch the mockup compiler refused: where it sits in the spec, and why. */
export interface RefusedSketch {
  /** The JSON pointer of the sketch node, or of the custom page that is one sketch. */
  path: string;
  reason: string;
}

/** What the spec and its compile say of one page, before a browser draws it. */
export interface PageFacts {
  id: string;
  /** The compiled page holds a block, or a sketch, for the viewer to draw. */
  hasBlocks: boolean;
  /** The JSON pointer of each node, by the layout path the viewer draws it at. */
  paths: ReadonlyMap<string, string>;
  /** The JSON pointer of the page when it is one sketch, which has no node and no layout path. */
  customPointer?: string;
  /** The page draws a real block of a registered page, which reads the project's data API even on sample data. */
  drawsLiveBlocks: boolean;
  refusedSketches: RefusedSketch[];
}

function holdsLiveBlock(nodes: readonly MockupNode[]): boolean {
  return nodes.some(
    (node) => node.live !== undefined || holdsLiveBlock(node.children ?? []),
  );
}

function sketchPointers(
  nodes: readonly MockupNode[],
  pointer: string,
): string[] {
  return nodes.flatMap((node, index) => {
    const at = `${pointer}/${index}`;
    return [
      ...(node.type === SKETCH_TYPE ? [at] : []),
      ...sketchPointers(node.children ?? [], `${at}/children`),
    ];
  });
}

function issuesAt(
  issues: readonly MockupIssue[],
  inside: (path: string) => boolean,
): string | undefined {
  const messages = issues
    .filter((issue) => inside(issue.path))
    .map((issue) => issue.message);
  return messages.length === 0 ? undefined : [...new Set(messages)].join("; ");
}

/** What each page of `spec` holds that a browser needs to know, read from the spec and what compiling it issued. */
export function analyzePages(
  spec: MockupSpec,
  compiled: Pick<CompiledSpec, "pages" | "issues">,
): PageFacts[] {
  return spec.pages.map((page, index): PageFacts => {
    const built = compiled.pages.find(({ id }) => id === page.id);
    const pointer = `/pages/${index}`;
    const custom = page.custom === true;
    const sketches = custom
      ? [pointer]
      : sketchPointers(page.tree, `${pointer}/tree`);
    const refusedSketches = sketches.flatMap((at): RefusedSketch[] => {
      const reason = issuesAt(compiled.issues, (path) =>
        custom
          ? CUSTOM_PAGE_FIELDS.some(
              (field) =>
                path === `${at}/${field}` || path.startsWith(`${at}/${field}/`),
            )
          : path === at || path.startsWith(`${at}/`),
      );
      return reason === undefined ? [] : [{ path: at, reason }];
    });
    return {
      id: page.id,
      hasBlocks: (built?.tree.length ?? 0) > 0,
      paths: new Map(Object.entries(built?.paths ?? {})),
      ...(custom && { customPointer: pointer }),
      drawsLiveBlocks: holdsLiveBlock(built?.tree ?? []),
      refusedSketches,
    };
  });
}

/** What a run of `mockup_verify` draws, or why it cannot start. */
export type Preparation =
  | { ok: true; pages: PageFacts[]; single: boolean }
  | { ok: false; message: string };

function refused(message: string): Preparation {
  return { ok: false, message };
}

/**
 * The pages `mockup_verify` draws for `name`: the one `only` names, or each
 * page of the spec. Refuses, before any browser starts, a mockup with no
 * readable spec and a page id the spec does not have.
 */
export async function prepareVerification(
  name: MockupName,
  only?: string,
): Promise<Preparation> {
  const mockupsDir = defaultMockupsDir();
  const text = await readSpecText(mockupsDir, name).catch((error: unknown) =>
    error instanceof Error ? error : new Error(String(error)),
  );
  if (text instanceof Error) return refused(text.message);
  if (text === undefined) {
    return refused(
      `Mockup "${name}" has no spec.json to draw. Call mockup_write_spec to create it.`,
    );
  }
  const read = parseSpec(text);
  if (!read.ok) {
    const problems = read.issues
      .map(({ path, message }) => `${path || "(spec)"}: ${message}`)
      .join("; ");
    return refused(
      `mockups/${name}/spec.json is not a valid spec, so the Studio cannot draw it: ${problems}`,
    );
  }
  const ids = read.spec.pages.map(({ id }) => id);
  if (only !== undefined && !ids.includes(only)) {
    return refused(
      `Mockup "${name}" has no page "${only}". Its pages: ${ids.join(", ") || "none"}.`,
    );
  }
  if (ids.length === 0) {
    return refused(`Mockup "${name}" has no page to draw.`);
  }
  const compiled = await compileSpecWithModules(
    name,
    read.spec,
    undefined,
    undefined,
    await projectCompile(mockupsDir),
  );
  const pages = analyzePages(read.spec, compiled).filter(
    ({ id }) => only === undefined || id === only,
  );
  return { ok: true, pages, single: only !== undefined };
}
