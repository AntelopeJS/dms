import { PREVIEW_POST_MAX_WAIT_MS } from "../../layers/dms-ui/app/entries/composables/block-preview/useMockupWorkbench";
import { flush } from "./mockup-runtime";

/** Flushes five microtask/tick rounds for mockup viewer updates to settle. */
export async function settle(): Promise<void> {
  for (let round = 0; round < 5; round += 1) await flush();
}

/** Polls until `done()` returns true (up to 2 s), settling after each poll. */
export async function until(done: () => boolean): Promise<void> {
  for (let tries = 0; tries < 100 && !done(); tries += 1) {
    await new Promise((resolve) => setTimeout(resolve, 20));
    await settle();
  }
  if (!done()) throw new Error("the condition never held");
  await settle();
}

/** Waits for the workbench preview-post timeout and settles pending updates. */
export async function waitPosts(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, PREVIEW_POST_MAX_WAIT_MS));
  await settle();
}
