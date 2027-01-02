import { mkdir, readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  describePicture,
  historyDirectory,
  keepPicture,
  type MockupName,
  type MockupView,
  parseFsError,
  parseMockupName,
  type PictureDigest,
  pictureFiles,
  projectRootOf,
  pruneViews,
  readIdentifiedVersions,
  readPictures,
  readViews,
  removeUnusedPictures,
  type ViewPicture,
  writeView,
} from "../../mockup";
import type { BrowserContext, Page } from "../page-verify/playwright";
import {
  type CaptureBrowser,
  type CaptureControl,
  type CaptureRequest,
  captureScreens,
} from "./capture";
import { type ServedProject, servesAsRead } from "./page-keys";

/** Where a project keeps the pictures drawn ahead of its mockups when no staging shows them, a folder per mockup, out of git. */
const AHEAD_FOLDER = [".antelope", "mockup-pictures"];
/** What that folder's own `.gitignore` holds, so git leaves it out of a project whose `.gitignore` names no `.antelope`. */
const IGNORE_ALL = "*\n";
/** The code of a write refused because its file exists. */
const EXISTS = "EEXIST";
/** How many versions of a mockup keep their pictures in that folder: the newest ones of its history. */
const KEPT_VERSIONS = 3;

/** The two images of a page's picture as the viewer encodes them, each a data URL, and the height the diagram draws it at. */
export interface EncodedPicture {
  thumbnail: string;
  full: string;
  height: number;
}

declare global {
  interface Window {
    /** The viewer's encoder of a page's picture from the PNG drawn of it, in base64: the two images the customer file holds. */
    dmsPictureImages?: (png: string) => Promise<EncodedPicture>;
  }
}

/** An image of a picture: its bytes and their type. */
export interface PictureImage {
  bytes: Buffer;
  type: string;
}

/** A picture drawn: its digests, and the bytes of its two images by digest. */
interface DescribedPicture {
  picture: ViewPicture;
  images: Map<PictureDigest, PictureImage>;
}

/** The picture `encoded` holds, with the bytes of its images; throws when they are no WebP or JPEG. */
function describeEncoded(encoded: EncodedPicture): DescribedPicture {
  const images = new Map<PictureDigest, PictureImage>();
  const digestOf = (url: string): PictureDigest => {
    const bytes = Buffer.from(url.slice(url.indexOf(",") + 1), "base64");
    const described = describePicture(bytes);
    if (!described) throw new Error("the viewer encoded no WebP or JPEG");
    images.set(described.digest, { bytes, type: described.type });
    return described.digest;
  };
  const picture = {
    thumbnail: digestOf(encoded.thumbnail),
    full: digestOf(encoded.full),
    height: encoded.height,
  };
  return { picture, images };
}

/** The picture each input key shows in one of `views`. */
function picturesByKey(
  views: Iterable<MockupView>,
): Map<PictureDigest, ViewPicture> {
  const byKey = new Map<PictureDigest, ViewPicture>();
  for (const view of views) {
    const keys = new Map(Object.entries(view.keys));
    for (const page of view.pages) {
      for (const drawn of [page, ...(page.states ?? [])]) {
        const key = keys.get(drawn.id);
        if (key && drawn.picture) byKey.set(key, drawn.picture);
      }
    }
  }
  return byKey;
}

/**
 * Where the pictures drawn ahead of the mockups of a project are kept, by
 * the input key of the page each shows ({@link pageKeys}): in each
 * mockup's committed `history/` when a staging shows them, else in
 * `.antelope/mockup-pictures/<mockup>/`, which ignores itself in git. Either
 * folder holds a view per version drawn and the images the views show. A
 * picture drawn in this process counts from the moment it is kept, before
 * any view shows it.
 */
export interface PictureStore {
  mockupsDir: string;
  /** Whether a staging shows the pictures, so each version of a mockup keeps its view in its history. */
  staging: boolean;
  /** The views kept of `name`'s versions, by the id of each version. */
  views: (name: MockupName) => Promise<Map<number, MockupView>>;
  /** The picture each input key of `name` shows, of a view or drawn in this process, whose two images are kept. */
  known: (name: MockupName) => Promise<Map<PictureDigest, ViewPicture>>;
  /** Keeps `encoded`, drawn of the page whose input key is `key`, among the pictures of `name`. */
  keep: (
    name: MockupName,
    key: PictureDigest,
    encoded: EncodedPicture,
  ) => Promise<DescribedPicture>;
  /** Forgets the pictures drawn in this process of the input keys `keys` of `name`, which no later drawing reuses. */
  forget: (name: MockupName, keys: Iterable<PictureDigest>) => void;
  /** Writes `view` as the view of its version of `name`. */
  writeView: (name: MockupName, view: MockupView) => Promise<void>;
  /** The bytes of each image of `digests` kept of `name`. */
  read: (
    name: MockupName,
    digests: Iterable<PictureDigest>,
  ) => Promise<Map<PictureDigest, PictureImage>>;
  /** Deletes what no later drawing needs of `name`: out of a staging, the views but those of the newest versions of its history; then each picture no view or sending names, but those of the input keys `keep`, which stay known in this process, as a drawing that failed keeps what it drew and reused for the next. Call it only while nothing draws `name`. */
  clean: (name: MockupName, keep: ReadonlySet<PictureDigest>) => Promise<void>;
  /** Deletes the folder kept of each mockup not in `names`, out of a staging. */
  forgetGone: (names: readonly MockupName[]) => Promise<void>;
}

/** The pictures of the mockups of `mockupsDir`, kept as {@link PictureStore} says, with a staging or without one. */
export function pictureStore(
  mockupsDir: string,
  staging: boolean,
): PictureStore {
  const root = join(projectRootOf(mockupsDir), ...AHEAD_FOLDER);
  const drawn = new Map<MockupName, Map<PictureDigest, ViewPicture>>();
  const folderOf = (name: MockupName) =>
    staging ? historyDirectory(mockupsDir, name) : join(root, name);
  const drawnOf = (name: MockupName) => {
    const pictures = drawn.get(name) ?? new Map<PictureDigest, ViewPicture>();
    drawn.set(name, pictures);
    return pictures;
  };
  let ignored: Promise<void> | undefined;
  const ignoreFolder = async () => {
    if (staging) return;
    ignored ??= mkdir(root, { recursive: true })
      .then(() =>
        writeFile(join(root, ".gitignore"), IGNORE_ALL, { flag: "wx" }),
      )
      .catch((error: unknown) => {
        if (parseFsError(error).code === EXISTS) return;
        ignored = undefined;
        throw error;
      });
    await ignored;
  };
  const known = async (name: MockupName) => {
    const folder = folderOf(name);
    const byKey = picturesByKey((await readViews(folder)).values());
    for (const [key, picture] of drawn.get(name) ?? []) {
      byKey.set(key, picture);
    }
    const files = await pictureFiles(folder);
    for (const [key, { thumbnail, full }] of byKey) {
      if (!files.has(thumbnail) || !files.has(full)) byKey.delete(key);
    }
    return byKey;
  };
  return {
    mockupsDir,
    staging,
    views: (name) => readViews(folderOf(name)),
    known,
    async keep(name, key, encoded) {
      const described = describeEncoded(encoded);
      await ignoreFolder();
      for (const { bytes } of described.images.values()) {
        await keepPicture(folderOf(name), bytes);
      }
      drawnOf(name).set(key, described.picture);
      return described;
    },
    forget(name, keys) {
      for (const key of keys) drawn.get(name)?.delete(key);
    },
    async writeView(name, view) {
      await ignoreFolder();
      await writeView(folderOf(name), view);
    },
    read: (name, digests) => readPictures(folderOf(name), digests),
    async clean(name, keep) {
      const folder = folderOf(name);
      const kept = new Map(
        [...(await known(name))].filter(([key]) => keep.has(key)),
      );
      drawn.set(name, kept);
      if (!staging) {
        const versions = await readIdentifiedVersions(mockupsDir, name);
        await pruneViews(
          folder,
          new Set(versions.slice(-KEPT_VERSIONS).map(({ id }) => id)),
        );
      }
      await removeUnusedPictures(
        folder,
        new Set(
          [...kept.values()].flatMap(({ thumbnail, full }) => [
            thumbnail,
            full,
          ]),
        ),
      );
    },
    async forgetGone(names) {
      if (staging) return;
      const kept = new Set<string>(names);
      const entries = await readdir(root).catch(() => []);
      for (const entry of entries) {
        if (parseMockupName(entry) && !kept.has(entry)) {
          await rm(join(root, entry), { recursive: true, force: true });
        }
      }
    },
  };
}

/** The picture the viewer in `page` encodes of `png`. */
async function encodedIn(page: Page, png: Buffer): Promise<EncodedPicture> {
  return await page.evaluate(async (base64) => {
    const encode = window.dmsPictureImages;
    if (!encode) throw new Error("the viewer encodes no picture");
    return encode(base64);
  }, png.toString("base64"));
}

/** What drawing the pictures of a mockup takes. */
export interface PictureDraw {
  store: PictureStore;
  request: CaptureRequest & { name: MockupName };
  /** The input key of each page and state of `request`: a page whose key has a picture is not drawn again, and each page drawn is kept for later drawings. Without keys every page is drawn and none is kept. */
  keys?: ReadonlyMap<string, PictureDigest>;
  /** Where the input key of each page drawn is added as soon as its picture is kept, so a caller whose drawing stopped knows what it kept. */
  drawnKeys: PictureDigest[];
  /** What the project served when `keys` were computed: once it serves something else by the end of the drawing, no later drawing reuses a picture drawn now. */
  served?: Pick<ServedProject, "modules" | "frontend">;
  control: Pick<CaptureControl, "onDrawn" | "signal">;
  open?: (origin: string) => Promise<CaptureBrowser>;
}

/** The pictures of a drawing: of each page and state drawn, by its id, and the images of the pictures drawn now, by digest. */
export interface DrawnPictures {
  pictures: Map<string, ViewPicture>;
  images: Map<PictureDigest, PictureImage>;
}

/**
 * Draws each page and state of `draw.request` whose input key has no
 * picture in the store, in the viewer, and encodes its picture in the tab
 * that drew it, keeping it in the store as soon as it is drawn; reuses the
 * picture of every other. Reports each page through `control.onDrawn`,
 * counting the pictures ready from the start. Launches no browser when every
 * picture is ready and there is no `use`, else answers what `use` makes of
 * the pictures in the same browser once every page was drawn. A page the
 * viewer does not draw has no picture. When the project no longer serves
 * what `draw.served` read by the end, the pictures drawn now may show another
 * project than their keys say, so no later drawing reuses them.
 */
export async function drawPictures<Result>(
  { store, request, keys, drawnKeys, served, control, open }: PictureDraw,
  use?: (
    context: BrowserContext,
    pictures: ReadonlyMap<string, ViewPicture>,
  ) => Promise<Result>,
): Promise<DrawnPictures & { result?: Result }> {
  const pictures = new Map<string, ViewPicture>();
  const known = keys
    ? await store.known(request.name)
    : new Map<PictureDigest, ViewPicture>();
  for (const [target, key] of keys ?? []) {
    const picture = known.get(key);
    if (picture) pictures.set(target, picture);
  }
  const ready = pictures.size;
  control.onDrawn(ready);
  const missing = request.pages.filter(({ id }) => !pictures.has(id));
  const drawn: DrawnPictures = { pictures, images: new Map() };
  if (!missing.length && !use) return drawn;
  try {
    const result = await captureScreens(
      { ...request, pages: missing },
      {
        signal: control.signal,
        onDrawn: (finished) => control.onDrawn(ready + finished),
        async onShot(target, png, page) {
          const encoded = await encodedIn(page, png);
          const key = keys?.get(target.id);
          const kept = key
            ? await store.keep(request.name, key, encoded)
            : describeEncoded(encoded);
          if (key) drawnKeys.push(key);
          for (const [digest, image] of kept.images) {
            drawn.images.set(digest, image);
          }
          pictures.set(target.id, kept.picture);
        },
      },
      async (_drawn, context) => use?.(context, pictures),
      open,
    );
    return { ...drawn, ...(result !== undefined && { result }) };
  } finally {
    if (served && !(await servesAsRead(served))) {
      store.forget(request.name, drawnKeys);
    }
  }
}
