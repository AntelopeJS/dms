import { z } from "zod";
import {
  compileSpecWithModules,
  defaultMockupsDir,
  mockupNameSchema,
  mockupViewerPath,
  parseSpec,
  parseSpecObject,
  projectCompile,
  readSpecText,
} from "../../mockup";
import type { BrowserContext, Frame, Page } from "./playwright";
import { type ProbedBlock, probePage } from "./page-probe";
import type {
  MockupBlockComparison,
  MockupComparison,
  RenderedBlock,
  Viewport,
} from "./report";

const PREVIEW_PATH = "/dms-preview";
const FRAME_TIMEOUT_MS = 20_000;
const POLL_MS = 500;
/** The custom component `/dms-preview` draws the previewed tree in. */
const PREVIEW_HOST = "DmsBlockPreview";
const HTTP_NOT_FOUND = 404;

/** The mockup page a run compares the page with. */
export interface MockupTarget {
  name: string;
  /** The mockup page id; the mockup's first page when absent. */
  page?: string;
}

const firstPageSchema = z.object({
  pages: z.array(z.object({ id: z.string() })).min(1),
});

/**
 * `target` with its page named: the first page of the mockup's spec in
 * `mockupsDir` when the caller named none, since the viewer opens its
 * Overview, not a page, when its URL names none. Unchanged when the spec
 * cannot be read.
 */
export async function namedPageTarget(
  mockupsDir: string,
  target: MockupTarget,
): Promise<MockupTarget> {
  if (target.page !== undefined) return target;
  const name = mockupNameSchema.safeParse(target.name);
  if (!name.success) return target;
  const text = await readSpecText(mockupsDir, name.data);
  const spec = text === undefined ? undefined : parseSpecObject(text);
  const first = firstPageSchema.safeParse(spec).data?.pages[0];
  return first ? { ...target, page: first.id } : target;
}

/**
 * Why the viewer draws no page of the id `target` names, which it would answer
 * with the mockup's first page: none when it draws that page, when `target`
 * names none, or when the spec cannot be read.
 */
export async function undrawnPage(
  mockupsDir: string,
  target: MockupTarget,
): Promise<string | undefined> {
  const name = mockupNameSchema.safeParse(target.name);
  if (target.page === undefined || !name.success) return undefined;
  const text = await readSpecText(mockupsDir, name.data);
  const read = text === undefined ? undefined : parseSpec(text);
  if (!read?.ok) return undefined;
  const { pages } = await compileSpecWithModules(
    name.data,
    read.spec,
    undefined,
    undefined,
    await projectCompile(mockupsDir),
  );
  const ids = pages.map(({ id }) => id);
  return ids.includes(target.page)
    ? undefined
    : `The viewer draws no page "${target.page}" of mockup "${target.name}". The pages it draws: ${ids.join(", ") || "none"}.`;
}

function viewerUrl(origin: string, target: MockupTarget): string {
  const url = new URL(mockupViewerPath(target.name), origin);
  url.searchParams.set("width", "desktop");
  if (target.page !== undefined) url.searchParams.set("page", target.page);
  return url.href;
}

/** The blocks of the preview frame, the frame's own host component left out. */
async function frameBlocks(frame: Frame): Promise<ProbedBlock[]> {
  const probe = await probePage(frame).catch(() => undefined);
  return (probe?.blocks ?? []).filter(
    (block) => block.componentName !== PREVIEW_HOST,
  );
}

/** The frame of the `/studio` viewer that draws the previewed page, once it exists. */
export function previewFrameOf(page: Page): Frame | undefined {
  return page.frames().find((frame) => frame.url().includes(PREVIEW_PATH));
}

/**
 * Waits until the preview frame draws the mockup and its blocks stop
 * changing: nested blocks mount after their parents, once their own
 * components have loaded.
 */
export async function drawnPreview(
  page: Page,
): Promise<ProbedBlock[] | undefined> {
  const deadline = Date.now() + FRAME_TIMEOUT_MS;
  let previous = "";
  while (Date.now() < deadline) {
    const frame = previewFrameOf(page);
    const blocks = frame ? await frameBlocks(frame) : [];
    const drawn = blocks.map((block) => block.path).join(" ");
    if (frame && blocks.length > 0 && drawn === previous) return blocks;
    previous = drawn;
    await page.waitForTimeout(POLL_MS);
  }
  return undefined;
}

function expectedComponent(mockup: ProbedBlock): string | undefined {
  return mockup.builtBy ?? mockup.componentName;
}

/**
 * Pairs each mockup block with a page block: the one at the same layout
 * path drawing the same component, else the first unpaired one drawing it,
 * in page order. A mockup Composition built by a custom component pairs
 * with a block drawing that component; a block the dashboard could not
 * resolve draws nothing to pair.
 */
export function pairBlocks(
  mockupBlocks: ProbedBlock[],
  pageBlocks: RenderedBlock[],
): Map<string, RenderedBlock> {
  const paired = new Map<string, RenderedBlock>();
  const taken = new Set<string>();
  const take = (
    mockup: ProbedBlock,
    block: RenderedBlock | undefined,
  ): void => {
    if (block === undefined) return;
    paired.set(mockup.path, block);
    taken.add(block.path);
  };
  const drawing = pageBlocks.filter((block) => block.unresolved !== true);
  for (const mockup of mockupBlocks) {
    take(
      mockup,
      drawing.find(
        (block) =>
          block.path === mockup.path &&
          block.component === expectedComponent(mockup),
      ),
    );
  }
  for (const mockup of mockupBlocks) {
    if (paired.has(mockup.path)) continue;
    take(
      mockup,
      drawing.find(
        (block) =>
          !taken.has(block.path) &&
          block.component === expectedComponent(mockup),
      ),
    );
  }
  return paired;
}

function unavailable(target: MockupTarget, reason: string): MockupComparison {
  return {
    mockup: target.name,
    page: target.page ?? "",
    blocks: [],
    extraPageBlocks: [],
    unavailable: reason,
  };
}

/**
 * Pairs the blocks the viewer drew with the page's. The viewer draws the
 * target of an extension as its real blocks, which the built page has too, so
 * they pair like the mockup's own and a block the page lacks is `missing`.
 */
export function compareDrawn(
  drawn: ProbedBlock[],
  target: MockupTarget,
  pageBlocks: RenderedBlock[],
): MockupComparison {
  const paired = pairBlocks(drawn, pageBlocks);
  const blocks = drawn.map((mockup): MockupBlockComparison => {
    const match = paired.get(mockup.path);
    return {
      mockupPath: mockup.path,
      type: mockup.componentName ?? mockup.issue ?? "",
      ...(mockup.builtBy !== undefined && { builtBy: mockup.builtBy }),
      status: match ? "matched" : "missing",
      ...(match && { pagePath: match.path }),
    };
  });
  const pairedPaths = new Set([...paired.values()].map((block) => block.path));
  return {
    mockup: target.name,
    page: target.page ?? "",
    blocks,
    extraPageBlocks: pageBlocks
      .filter((block) => !pairedPaths.has(block.path))
      .map((block) => block.path),
  };
}

/**
 * Draws the mockup page in the dashboard's `/studio` viewer at the desktop
 * width and pairs its blocks with the page's, read from the DOM. Neither is
 * screenshotted: a mockup block can read a live route, and the page shows
 * the values of its rows. The viewer is owner-only, so `context` is signed
 * in as the platform owner whatever role the page was opened as.
 */
export async function compareWithMockup(
  context: BrowserContext,
  origin: string,
  asked: MockupTarget,
  pageBlocks: RenderedBlock[],
  viewport: Viewport,
): Promise<MockupComparison> {
  const target = await namedPageTarget(defaultMockupsDir(), asked);
  const undrawn = await undrawnPage(defaultMockupsDir(), target);
  if (undrawn !== undefined) return unavailable(target, undrawn);
  const page = await context.newPage();
  try {
    await page.setViewportSize({
      width: viewport.width,
      height: viewport.height,
    });
    const response = await page.goto(viewerUrl(origin, target), {
      waitUntil: "load",
    });
    if (response?.status() === HTTP_NOT_FOUND) {
      return unavailable(
        target,
        "The dashboard serves no /studio viewer: it ships with the mockup engine, in development only.",
      );
    }
    const drawn = await drawnPreview(page);
    if (drawn === undefined) {
      return unavailable(
        target,
        `The mockup "${target.name}" drew no block within ${FRAME_TIMEOUT_MS / 1000} s: check its name, its page id and its spec issues.`,
      );
    }
    return compareDrawn(drawn, target, pageBlocks);
  } finally {
    await page.close();
  }
}
