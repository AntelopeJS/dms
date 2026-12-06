import { expect, it, vi } from "vitest";
import { syncFromBuild } from "../layers/dms-ui/app/entries/mockups/resync";

const ENDPOINT = "/api/mockup/from-page";
const UNEXPECTED = "Unexpected answer from the mockup API";

/** What the route answers, or the text of a malformed answer. */
type Answer = string | { url?: string; stale?: boolean; digest?: string };

type Call = [string, { method: "POST"; body: unknown }];

/** A backend that answers each POST with the next of `answers`. */
function backend(...answers: Answer[]) {
  const fetch = vi.fn<(...call: Call) => Promise<Answer>>();
  for (const answer of answers) fetch.mockResolvedValueOnce(answer);
  return fetch;
}

it("replaces the page even when the first answer says it did not change, with the digest that answer gave, and answers the replaced page's URL (fails on stopping after the first answer when `stale` is false, or replacing without the digest)", async () => {
  const fetch = backend(
    { url: "/mockup?name=demo", stale: false, digest: "d1" },
    { url: "/mockup?name=demo&page=home" },
  );

  const url = await syncFromBuild(fetch, "demo", { pageRef: "home" });

  expect(url).toBe("/mockup?name=demo&page=home");
  expect(fetch.mock.calls).toEqual([
    [ENDPOINT, { method: "POST", body: { pageRef: "home", mockup: "demo" } }],
    [
      ENDPOINT,
      {
        method: "POST",
        body: { pageRef: "home", mockup: "demo", replace: true, digest: "d1" },
      },
    ],
  ]);
});

it("names the page by its path when it is given a path (fails on a target that only reads a page reference)", async () => {
  const fetch = backend(
    { url: "/mockup?name=demo", stale: true, digest: "d2" },
    { url: "/mockup?name=demo&page=bikes" },
  );

  await syncFromBuild(fetch, "demo", { path: "/bikes" });

  expect(fetch.mock.calls.map(([, options]) => options.body)).toEqual([
    { path: "/bikes", mockup: "demo" },
    { path: "/bikes", mockup: "demo", replace: true, digest: "d2" },
  ]);
});

it("refuses an unexpected answer of either step (fails on answering an undefined URL, or replacing without a digest)", async () => {
  const target = { pageRef: "home" };

  await expect(syncFromBuild(backend("ok"), "demo", target)).rejects.toThrow(
    UNEXPECTED,
  );
  await expect(
    syncFromBuild(
      backend(
        { url: "/mockup?name=demo", stale: false, digest: "d1" },
        { stale: true },
      ),
      "demo",
      target,
    ),
  ).rejects.toThrow(UNEXPECTED);
  await expect(
    syncFromBuild(
      backend({ url: "/mockup?name=demo", stale: false }),
      "demo",
      target,
    ),
  ).rejects.toThrow(UNEXPECTED);
});
