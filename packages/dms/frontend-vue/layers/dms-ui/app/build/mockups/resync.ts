import { isObject, isString } from "#dms-core/app/utils/type-check";

const FROM_PAGE_ENDPOINT = "/api/mockup/from-page";
const SYNC_EXTENSION_ENDPOINT = "/api/mockup/sync-extension";

/** What `POST /api/mockup/from-page` reads: the page, its mockup, and whether to replace the mockup's page. */
type FromPageRequest = SyncTarget & {
  mockup: string;
  replace?: boolean;
  digest?: string;
  viewer?: string;
};

type Fetch = (
  url: string,
  options: {
    method: "POST";
    body: FromPageRequest | { mockup: string; page: string };
  },
) => Promise<Parameters<typeof isObject>[0]>;

interface FromPageAnswer {
  url: string;
  stale: boolean;
  digest?: string;
}

function parseAnswer(
  value: Parameters<typeof isObject>[0],
): FromPageAnswer | undefined {
  if (!isObject(value) || value === null || Array.isArray(value)) {
    return undefined;
  }
  const { url, stale, digest } = value;
  if (!isString(url)) return undefined;
  return {
    url,
    stale: stale === true,
    digest: isString(digest) ? digest : undefined,
  };
}

/** The built page to read again: by its route path, or by the reference its mockup page links to. */
export type SyncTarget = { path: string } | { pageRef: string };

/**
 * Brings the page `page` of `mockup`, which extends a built page, in sync
 * with that page as built now. Only the version the extension records
 * changes: its blocks are drawn over the built page each time.
 */
export async function syncExtension(
  fetch: Fetch,
  mockup: string,
  page: string,
): Promise<void> {
  await fetch(SYNC_EXTENSION_ENDPOINT, {
    method: "POST",
    body: { mockup, page },
  });
}

/**
 * Converts the built page `target` names again over its linked page of
 * `mockup`, whether or not the built page changed since, and answers the
 * viewer URL of that page. Only that page of the mockup changes. A refusal
 * of the replace, such as a block another viewer holds, is thrown. A `viewer`
 * names the session converting, whose own block locks do not refuse the replace.
 */
export async function syncFromBuild(
  fetch: Fetch,
  mockup: string,
  target: SyncTarget,
  viewer?: string,
): Promise<string> {
  const opened = parseAnswer(
    await fetch(FROM_PAGE_ENDPOINT, {
      method: "POST",
      body: { ...target, mockup },
    }),
  );
  if (opened?.digest === undefined) {
    throw new Error("Unexpected answer from the mockup API");
  }
  const replaced = parseAnswer(
    await fetch(FROM_PAGE_ENDPOINT, {
      method: "POST",
      body: {
        ...target,
        mockup,
        replace: true,
        digest: opened.digest,
        viewer,
      },
    }),
  );
  if (!replaced) throw new Error("Unexpected answer from the mockup API");
  return replaced.url;
}
