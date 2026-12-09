import { expect, it, vi } from "vitest";
import { syncFromBuild } from "../layers/dms-ui/app/entries/mockups/resync";

const ENDPOINT = "/api/mockup/sync-from-build";
const UNEXPECTED = "Unexpected answer from the mockup API";

/** What the route answers, or the text of a malformed answer. */
type Answer = string | { url?: string; stale?: boolean };

type Call = [string, { method: "POST"; body: unknown }];

/** A backend that answers the POST with `answer`. */
function backend(answer: Answer) {
  const fetch = vi.fn<(...call: Call) => Promise<Answer>>();
  fetch.mockResolvedValueOnce(answer);
  return fetch;
}

it("syncs a page of a mockup in one request, whatever it copies or extends, and answers the synced page's URL (fails on a client that picks its endpoint by the page's fields)", async () => {
  const fetch = backend({ url: "/mockup?name=demo&page=home" });

  const url = await syncFromBuild(fetch, "demo", "home", "viewer-1");

  expect(url).toBe("/mockup?name=demo&page=home");
  expect(fetch.mock.calls).toEqual([
    [
      ENDPOINT,
      {
        method: "POST",
        body: { mockup: "demo", page: "home", viewer: "viewer-1" },
      },
    ],
  ]);
});

it("refuses an answer that names no URL (fails on answering an undefined URL)", async () => {
  await expect(syncFromBuild(backend("ok"), "demo", "home")).rejects.toThrow(
    UNEXPECTED,
  );
  await expect(
    syncFromBuild(backend({ stale: true }), "demo", "home"),
  ).rejects.toThrow(UNEXPECTED);
});
