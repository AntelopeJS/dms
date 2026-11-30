import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { z } from "zod";
import { isPng, isWebp } from "../utils/image-signatures";
import { MISSING_FILE, parseFsError, writeAtomically } from "./files";
import { type MockupName, pageIdSchema } from "./model";

/** The largest image a page's capture keeps. */
export const MAX_PAGE_CAPTURE_BYTES = 4 * 1024 * 1024;

/** The longest key a capture keeps: a digest of what drew the page, which the browser computes. */
const MAX_KEY_LENGTH = 128;

/** The most blocks a capture lists: a page of a mockup holds a few dozen. */
const MAX_BLOCKS = 2_000;

/** The tallest page a capture records, in CSS pixels. */
const MAX_HEIGHT = 1_000_000;

/** What the request's JSON may hold besides the image: the data URL of a 4 MiB image is a third larger than it. */
const BODY_OVERHEAD_BYTES = 1024 * 1024;

/** The size a request body of a capture may reach, its image as a base64 data URL. */
export const MAX_PAGE_CAPTURE_BODY_BYTES =
  Math.ceil((MAX_PAGE_CAPTURE_BYTES * 4) / 3) + BODY_OVERHEAD_BYTES;

const IMAGE_FORMATS = [
  { contentType: "image/webp", matches: isWebp },
  { contentType: "image/png", matches: isPng },
] as const;

type ImageType = (typeof IMAGE_FORMATS)[number]["contentType"];

const rectSchema = z.object({
  x: z.number(),
  y: z.number(),
  width: z.number(),
  height: z.number(),
});

const blockSchema = z.object({
  path: z.string().max(MAX_KEY_LENGTH * 4),
  rect: rectSchema,
});

/**
 * What a browser says of the image it drew of one page: the key of what drew
 * it, the page's height, and where each block sat, as its preview reported
 * them.
 */
const captureFieldsSchema = z.object({
  key: z
    .string()
    .max(MAX_KEY_LENGTH)
    .regex(/^[\w.~-]+$/),
  height: z.number().min(0).max(MAX_HEIGHT).optional(),
  blocks: z.array(blockSchema).max(MAX_BLOCKS).optional(),
});

const captureBodySchema = captureFieldsSchema.extend({ image: z.string() });

/** One page's capture as the server keeps it. */
export interface PageCapture extends z.infer<typeof captureFieldsSchema> {
  contentType: ImageType;
  bytes: Buffer;
}

/** A capture as the server answers it: the image as a data URL. */
export interface PageCaptureView extends z.infer<typeof captureFieldsSchema> {
  src: string;
}

/** What `GET /captures` answers: every page's capture by page id, and the entity tag of that answer. */
export interface PageCapturesView {
  /** The strong entity tag of {@link json}: it changes with any capture it holds. */
  etag: string;
  /** The answer's body, serialised once per change. */
  json: string;
}

const DATA_URL_HEADS = new Map<string, ImageType>(
  IMAGE_FORMATS.map(({ contentType }) => [
    `data:${contentType};base64,`,
    contentType,
  ]),
);

/**
 * A capture read from a request body: its key, height and blocks, and its
 * image from a WebP or PNG data URL of at most {@link MAX_PAGE_CAPTURE_BYTES}
 * whose first bytes are the type's own. Undefined when any of it is wrong.
 */
export function parsePageCapture(body: unknown): PageCapture | undefined {
  const parsed = captureBodySchema.safeParse(body);
  if (!parsed.success) return undefined;
  const { image, ...fields } = parsed.data;
  const head = [...DATA_URL_HEADS.keys()].find((prefix) =>
    image.startsWith(prefix),
  );
  const contentType = head === undefined ? undefined : DATA_URL_HEADS.get(head);
  if (head === undefined || contentType === undefined) return undefined;
  const base64 = image.slice(head.length);
  if (Math.ceil((base64.length * 3) / 4) > MAX_PAGE_CAPTURE_BYTES + 2) {
    return undefined;
  }
  const bytes = Buffer.from(base64, "base64");
  const format = IMAGE_FORMATS.find(
    (entry) => entry.contentType === contentType,
  );
  if (
    bytes.length === 0 ||
    bytes.length > MAX_PAGE_CAPTURE_BYTES ||
    !format?.matches(bytes)
  ) {
    return undefined;
  }
  return { ...fields, contentType, bytes };
}

/** What a capture is, down to its image: two captures with one digest are the same. */
function digestOf({ key, height, blocks, bytes }: PageCapture): string {
  return createHash("sha1")
    .update(JSON.stringify([key, height, blocks]))
    .update(bytes)
    .digest("hex");
}

/** What is written beside a capture's image: all of it but the image. */
const storedFieldsSchema = captureFieldsSchema.extend({
  contentType: z.enum(["image/webp", "image/png"]),
});

interface Kept extends PageCapture {
  digest: string;
}

/** The captures of one mockup, and the answer to a read of all of them while none changed. */
interface Entries {
  pages: Map<string, Kept>;
  view?: PageCapturesView;
}

/** The folder a project keeps the captures of its mockups in: its dependency cache, which is never committed, and never `mockups/`, which is. */
export function pageCaptureCacheDir(mockupsDir: string): string {
  return join(
    dirname(mockupsDir),
    "node_modules",
    ".cache",
    "dms",
    "mockup-captures",
  );
}

/**
 * The image each page of each mockup was last captured as, as the viewer's
 * Overview draws them: the browser captures a page from its own live preview
 * and sends it, and the next browser draws the page from it without booting a
 * preview. Held in memory, and on disk under `root` so they outlive the
 * server. A capture is kept by the key of what drew it, so a page that
 * changed is told apart from its old image; nothing is evicted but the
 * capture of a page its mockup no longer has.
 */
export class PageCaptureStore {
  private readonly mockups = new Map<MockupName, Promise<Entries>>();
  private readonly queues = new Map<MockupName, Promise<unknown>>();

  constructor(private readonly root: string) {}

  /**
   * Keeps `capture` as the image of `page` of the mockup `name`, replacing
   * the one it had. Keeping a capture the store already holds changes
   * nothing, and writes nothing.
   */
  put(name: MockupName, page: string, capture: PageCapture): Promise<void> {
    return this.exclusive(name, async () => {
      const entries = await this.entriesOf(name);
      const kept = { ...capture, digest: digestOf(capture) };
      if (entries.pages.get(page)?.digest === kept.digest) return;
      const { bytes, ...fields } = capture;
      await mkdir(this.folder(name), { recursive: true });
      await writeAtomically(this.imageFile(name, page), bytes);
      await writeAtomically(
        this.fieldsFile(name, page),
        JSON.stringify(fields),
      );
      entries.pages.set(page, kept);
      entries.view = undefined;
    });
  }

  /**
   * Every capture of the mockup `name` whose page is one of `pages`. A
   * capture of another page is dropped, from memory and from disk. With no
   * `pages`, which is a mockup whose spec cannot be read for now, every
   * capture is served and none dropped.
   */
  view(
    name: MockupName,
    pages?: ReadonlySet<string>,
  ): Promise<PageCapturesView> {
    return this.exclusive(name, async () => {
      const entries = await this.entriesOf(name);
      const gone = [...entries.pages.keys()].filter(
        (page) => pages !== undefined && !pages.has(page),
      );
      for (const page of gone) {
        entries.pages.delete(page);
        entries.view = undefined;
        await Promise.all([
          rm(this.imageFile(name, page), { force: true }),
          rm(this.fieldsFile(name, page), { force: true }),
        ]);
      }
      entries.view ??= answerOf(entries.pages);
      return entries.view;
    });
  }

  private folder(name: MockupName): string {
    return join(this.root, name);
  }

  private imageFile(name: MockupName, page: string): string {
    return join(this.folder(name), `${page}.img`);
  }

  private fieldsFile(name: MockupName, page: string): string {
    return join(this.folder(name), `${page}.json`);
  }

  /** Runs `task` after every task of the mockup `name` queued before it. */
  private exclusive<Result>(
    name: MockupName,
    task: () => Promise<Result>,
  ): Promise<Result> {
    const run = (this.queues.get(name) ?? Promise.resolve()).then(task);
    this.queues.set(
      name,
      run.catch(() => undefined),
    );
    return run;
  }

  private entriesOf(name: MockupName): Promise<Entries> {
    const known = this.mockups.get(name);
    if (known) return known;
    const loading = this.load(name);
    this.mockups.set(name, loading);
    return loading;
  }

  /** What the mockup's folder holds: a capture whose files are not both there and whole is left out. */
  private async load(name: MockupName): Promise<Entries> {
    const pages = new Map<string, Kept>();
    let files: string[];
    try {
      files = await readdir(this.folder(name));
    } catch (error) {
      if (parseFsError(error).code === MISSING_FILE) return { pages };
      throw error;
    }
    for (const file of files) {
      const page = pageIdSchema.safeParse(file.replace(/\.json$/, ""));
      if (!file.endsWith(".json") || !page.success) continue;
      const kept = await this.read(name, page.data);
      if (kept) pages.set(page.data, kept);
    }
    return { pages };
  }

  private async read(
    name: MockupName,
    page: string,
  ): Promise<Kept | undefined> {
    try {
      const fields = storedFieldsSchema.safeParse(
        JSON.parse(await readFile(this.fieldsFile(name, page), "utf8")),
      );
      const bytes = await readFile(this.imageFile(name, page));
      if (!fields.success) return undefined;
      const format = IMAGE_FORMATS.find(
        (entry) => entry.contentType === fields.data.contentType,
      );
      if (!format?.matches(bytes)) return undefined;
      const capture = { ...fields.data, bytes };
      return { ...capture, digest: digestOf(capture) };
    } catch {
      return undefined;
    }
  }
}

/** The answer to a read of every capture in `pages`, its tag taken from what each holds. */
function answerOf(pages: ReadonlyMap<string, Kept>): PageCapturesView {
  const sorted = [...pages].sort(([left], [right]) =>
    left < right ? -1 : left > right ? 1 : 0,
  );
  const tag = createHash("sha1");
  const body: Record<string, PageCaptureView> = {};
  for (const [page, kept] of sorted) {
    tag.update(`${page}:${kept.digest};`);
    body[page] = {
      key: kept.key,
      ...(kept.height !== undefined && { height: kept.height }),
      ...(kept.blocks !== undefined && { blocks: kept.blocks }),
      src: `data:${kept.contentType};base64,${kept.bytes.toString("base64")}`,
    };
  }
  return { etag: `"${tag.digest("hex")}"`, json: JSON.stringify(body) };
}

/**
 * Whether the `If-None-Match` header of a request names `etag`, which makes
 * its copy current: a list of tags, any of them weak, or `*`.
 */
export function matchesEtag(header: string | undefined, etag: string): boolean {
  if (header === undefined) return false;
  return header
    .split(",")
    .map((tag) => tag.trim().replace(/^W\//, ""))
    .some((tag) => tag === "*" || tag === etag);
}
