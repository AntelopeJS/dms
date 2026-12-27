import { getCurrentScope, onScopeDispose } from "vue";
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

/**
 * The waits, in milliseconds, between the tries of one batch read: a read
 * that fails is tried again after each, so a blip of the connection costs a
 * moment, and an outage is reported after the last.
 */
const BATCH_RETRY_DELAYS_MS: readonly number[] = [300, 900, 2700];

/** How a mockup's batches are read. */
export interface FixtureBatchOptions {
  /** The waits between the tries of a read; {@link BATCH_RETRY_DELAYS_MS} by default. */
  retryDelaysMs?: readonly number[];
}

/** The fixture batches of a mockup's pages, each read once while it stays what it was. */
export interface FixtureBatches {
  /**
   * The fixtures `page` reads, as `tenant` sees them when one is given:
   * undefined when the page reads none. A frame has no other way to read
   * them, so a read that fails or answers no batch is tried again after each
   * of the retry delays, and rejects with why the last try failed. A page's
   * batch is read again only when its route, which holds the digest of the
   * batch, changed.
   */
  of: (
    page: FixtureBatchPage,
    tenant?: string,
  ) => Promise<PreviewFixtureBatch | undefined>;
  /** Whether the scope the batches were made in is disposed: a read that ends since is no failure to tell. */
  isStopped: () => boolean;
}

/** The failure of a read, as an `Error`. */
function failureOf(cause: unknown): Error {
  return cause instanceof Error ? cause : new Error(String(cause));
}

function sleep(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

/**
 * Reads the batches of the pages `read` can reach, one request per page and
 * tenant until the page's fixtures change, and stops trying again once the
 * scope it was made in is disposed.
 */
export function useFixtureBatches(
  read: ReadRoute,
  options: FixtureBatchOptions = {},
): FixtureBatches {
  const delays = options.retryDelaysMs ?? BATCH_RETRY_DELAYS_MS;
  const held = new Map<
    string,
    { route: string; batch: Promise<PreviewFixtureBatch | undefined> }
  >();
  let isStopped = false;
  if (getCurrentScope()) onScopeDispose(() => (isStopped = true));

  async function readBatch(route: string): Promise<PreviewFixtureBatch> {
    let failure = new Error(`No try was made to read ${route}`);
    for (const delay of [0, ...delays]) {
      if (delay > 0) await sleep(delay);
      if (isStopped) break;
      try {
        const answer = await read(route);
        if (isPreviewFixtureBatch(answer)) return answer;
        failure = new Error(`${route} answered no fixture batch`);
      } catch (cause) {
        failure = failureOf(cause);
      }
    }
    throw failure;
  }

  return {
    isStopped: () => isStopped,
    of(page, tenant) {
      if (page.fixtures === undefined) return Promise.resolve(undefined);
      const route =
        tenant === undefined
          ? page.fixtures
          : tenantFixtureRoute(page.fixtures, tenant);
      const key = JSON.stringify([page.id, tenant]);
      const kept = held.get(key);
      if (kept?.route === route) return kept.batch;
      const batch: Promise<PreviewFixtureBatch | undefined> = readBatch(
        route,
      ).catch((cause: unknown) => {
        if (held.get(key)?.batch === batch) held.delete(key);
        throw failureOf(cause);
      });
      held.set(key, { route, batch });
      return batch;
    },
  };
}

/** What a render of a page carries of its fixtures: none for a page that reads none. */
export interface RenderFixtures {
  fixtures: PreviewFixtureBatch | undefined;
}

/**
 * The fixtures a render of `page` must carry. A page whose batch could not be
 * read, after every retry, is not rendered without it, since the frame has no
 * other way to answer the page's reads: this tells `onFailure` why, unless
 * the scope of `batches` is disposed, and resolves undefined, and the frame
 * keeps what it showed.
 */
export async function fixturesForRender(
  batches: FixtureBatches,
  page: FixtureBatchPage,
  tenant: string | undefined,
  onFailure: (failure: Error) => void,
): Promise<RenderFixtures | undefined> {
  try {
    return { fixtures: await batches.of(page, tenant) };
  } catch (cause) {
    if (!batches.isStopped()) onFailure(failureOf(cause));
    return undefined;
  }
}

/** The least time between two reports of a failed batch: one outage hits every frame of the viewer at once, and is told once. */
const REPORT_INTERVAL_MS = 10_000;

let reportedAt = Number.NEGATIVE_INFINITY;

/**
 * The report of a batch that could not be read, through the viewer's error
 * presenter, at most once for each {@link REPORT_INTERVAL_MS}.
 */
export function useFixtureFailureReport(): (failure: Error) => void {
  const presenter = useApiErrorPresenter();
  return (failure) => {
    const now = Date.now();
    if (now - reportedAt < REPORT_INTERVAL_MS) return;
    reportedAt = now;
    presenter.presentError(failure, {
      fallbackKey: "dms.mockup.fixtures_failed",
    });
  };
}
