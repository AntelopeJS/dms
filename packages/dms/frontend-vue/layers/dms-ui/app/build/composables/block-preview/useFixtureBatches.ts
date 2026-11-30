import type { MockupPageState } from "../../utils/mockup";
import { tenantFixtureRoute } from "../../utils/mockupTenancy";
import {
  isPreviewFixtureBatch,
  type PreviewFixtureBatch,
} from "../../utils/previewFixtureAnswers";

/** Reads the JSON a route answers: `$authFetch`. */
export type ReadRoute = (
  route: string,
) => Promise<Parameters<typeof isPreviewFixtureBatch>[0]>;

/** What the viewer needs of a page to read its fixtures. */
export type FixtureBatchPage = Pick<MockupPageState, "id" | "fixtures">;

/** The fixture batches of a mockup's pages, each read once while it stays what it was. */
export interface FixtureBatches {
  /**
   * The fixtures `page` reads, as `tenant` sees them when one is given:
   * undefined when the page reads none, or the read failed, in which case the
   * frame reads them from the network. A page's batch is read again only
   * when its route, which holds the digest of the batch, changed.
   */
  of: (
    page: FixtureBatchPage,
    tenant?: string,
  ) => Promise<PreviewFixtureBatch | undefined>;
}

/** The batch a read answered, or undefined when the answer is not one. */
function parseBatch(
  answer: Parameters<typeof isPreviewFixtureBatch>[0],
): PreviewFixtureBatch | undefined {
  return isPreviewFixtureBatch(answer) ? answer : undefined;
}

/** Reads the batches of the pages `read` can reach, one request per page and tenant until the page's fixtures change. */
export function useFixtureBatches(read: ReadRoute): FixtureBatches {
  const held = new Map<
    string,
    { route: string; batch: Promise<PreviewFixtureBatch | undefined> }
  >();
  return {
    of(page, tenant) {
      if (page.fixtures === undefined) return Promise.resolve(undefined);
      const route =
        tenant === undefined
          ? page.fixtures
          : tenantFixtureRoute(page.fixtures, tenant);
      const key = JSON.stringify([page.id, tenant]);
      const kept = held.get(key);
      if (kept?.route === route) return kept.batch;
      const batch: Promise<PreviewFixtureBatch | undefined> = read(route)
        .then(parseBatch, () => undefined)
        .then((parsed) => {
          if (parsed === undefined && held.get(key)?.batch === batch) {
            held.delete(key);
          }
          return parsed;
        });
      held.set(key, { route, batch });
      return batch;
    },
  };
}
