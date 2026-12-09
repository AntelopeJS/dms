import { isObject, isString } from "#dms-core/app/utils/type-check";

const SYNC_ENDPOINT = "/api/mockup/sync-from-build";

/** What `POST /api/mockup/sync-from-build` reads: the mockup, its page, and the viewer syncing. */
interface SyncRequest {
  mockup: string;
  page: string;
  viewer?: string;
}

type Fetch = (
  url: string,
  options: { method: "POST"; body: SyncRequest },
) => Promise<Parameters<typeof isObject>[0]>;

/**
 * Overwrites page `page` of `mockup` with the built page it copies or
 * extends, and answers the viewer URL of that page. Nothing is merged: the
 * blocks the mockup added or changed are lost. A refusal, such as a block
 * another viewer holds or a built page the builder cannot read, is thrown.
 * A `viewer` names the session syncing, whose own block locks do not refuse
 * it.
 */
export async function syncFromBuild(
  fetch: Fetch,
  mockup: string,
  page: string,
  viewer?: string,
): Promise<string> {
  const answer = await fetch(SYNC_ENDPOINT, {
    method: "POST",
    body: viewer === undefined ? { mockup, page } : { mockup, page, viewer },
  });
  if (
    !isObject(answer) ||
    answer === null ||
    !("url" in answer) ||
    !isString(answer.url)
  ) {
    throw new Error("Unexpected answer from the mockup API");
  }
  return answer.url;
}
