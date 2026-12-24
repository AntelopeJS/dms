import {
  isFunction,
  isObject,
  isString,
  isUndefined,
} from "#dms-core/app/utils/type-check";
import { markPageRead } from "../build/composables/live/pageReadClock";

/**
 * The window event a data block (StatGroup, KeyValueList, NavCardGrid,
 * ActivityFeed, KPI, top list, meter, chart, a tab set's badges, table view)
 * re-fetches on, keeping its values on screen until the new answer lands.
 */
export const BLOCK_REFRESH_EVENT = "DmsComponent.Block.Refresh";

/**
 * The window event of a refresh nobody asked for (a timer, a feed): on a page
 * declared with `live` it goes through the Direct / Pause gate.
 */
export const LIVE_BLOCK_REFRESH_EVENT = "DmsComponent.Block.LiveRefresh";

/**
 * The detail of a `refreshPageBlocks()` event: a listener whose refresh
 * takes time hands its promise to `waitUntil`, and the call resolves once
 * every one settled.
 */
export interface PageBlocksRefreshDetail {
  /** The names of the blocks to read again; the whole page without it. */
  blocks?: readonly string[];
  waitUntil(work: Promise<unknown>): void;
}

const isNameList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every(isString);

function isRefreshDetail(detail: unknown): detail is PageBlocksRefreshDetail {
  return (
    detail !== null &&
    isObject(detail) &&
    isFunction(detail.waitUntil) &&
    (isUndefined(detail.blocks) || isNameList(detail.blocks))
  );
}

function readRefreshDetail(event: Event): PageBlocksRefreshDetail | undefined {
  const detail: unknown =
    event instanceof CustomEvent ? event.detail : undefined;
  return isRefreshDetail(detail) ? detail : undefined;
}

interface RefreshListener {
  /** The refresh name of the block that listens, when it has one. */
  name: () => string | undefined;
}

/** What `refreshPageBlocks()` reaches on the page. */
const listeners = new Set<RefreshListener>();

const quoted = (names: readonly string[]): string =>
  names.map((name) => `"${name}"`).join(", ");

/**
 * The names a refresh is limited to, `undefined` for the whole page. A name no
 * mounted block has is a mistake to fix in development, where it is only
 * reported; in production the whole page reloads, so nothing stays stale.
 */
function namesToRefresh(
  blocks: string | readonly string[] | undefined,
): readonly string[] | undefined {
  const names = [blocks ?? []].flat().filter(isString);
  if (names.length === 0) return undefined;
  const mounted = new Set([...listeners].flatMap(({ name }) => name() ?? []));
  const unknown = names.filter((name) => !mounted.has(name));
  if (unknown.length === 0) return names;
  if (!import.meta.env.DEV) return undefined;
  console.warn(
    `[dms] No block on this page to refresh under the name ${quoted(unknown)}. ` +
      (mounted.size > 0
        ? `Names on this page: ${quoted([...mounted])}. `
        : "No block of this page has a refresh name. ") +
      "In production the whole page would reload.",
  );
  return names;
}

/** The watch functions every block can name (see interface-dms). */
export const BlockFunctions = {
  REFRESH_PAGE: "DmsComponent.Block.RefreshPage",
} as const;

/**
 * Asks every data block mounted on the page to read its data again: what a
 * component calls once an action of the user changed the record the page
 * shows. The page header calls it after a button changed something, a form
 * through `BlockFunctions.REFRESH_PAGE` once it saved. A user action always
 * refreshes: on a page declared with `live` it reads even while paused, and
 * the blocks it reads no longer count what they had missed.
 *
 * @returns Resolves once the page's data refresh (its `useApiData` reads)
 *   is done, failed reads included: they keep their `error`
 */
export function refreshPageBlocks(): Promise<void>;
/**
 * Asks only the blocks that took one of the names with `.refreshName()` to
 * read their data again, paused or not. The page's `useApiData` reads and its
 * header buttons, which have no name, are left alone. For a name no mounted
 * block has, development logs a warning and production reads the whole page
 * again.
 *
 * @param blocks The names of the blocks; without one, the whole page
 * @returns Resolves once those blocks have read, failed reads included
 */
export function refreshPageBlocks(
  blocks: string | readonly string[] | undefined,
): Promise<void>;
export function refreshPageBlocks(
  blocks?: string | readonly string[],
): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  const pending: Array<Promise<unknown>> = [];
  const detail: PageBlocksRefreshDetail = {
    blocks: namesToRefresh(blocks),
    waitUntil: (work) => void pending.push(work),
  };
  window.dispatchEvent(new CustomEvent(BLOCK_REFRESH_EVENT, { detail }));
  return Promise.allSettled(pending).then(() => markPageRead());
}

/**
 * Has `refreshPageBlocks()` wait for `work` too, when `event` is one of its
 * events.
 */
export function waitForPageBlocksRefresh(
  event: Event,
  work: Promise<unknown>,
): void {
  readRefreshDetail(event)?.waitUntil(work);
}

/**
 * Asks every data block mounted on the page to read its data again because
 * time passed or a feed moved, not because the user did something: on a page
 * declared with `live` it goes through the page's Direct / Pause gate like a
 * realtime event — capped by `maxRate` in Direct, counted while paused and
 * read once on resume. Without `live`, it is `refreshPageBlocks()`.
 */
export function refreshLivePageBlocks(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(LIVE_BLOCK_REFRESH_EVENT));
}

/**
 * Calls `handler` on each `refreshPageBlocks()`; returns the unsubscribe. A
 * call that names blocks reaches only the handlers whose `name` it gives. Every
 * handler receives the same event for one call, which tells one refresh
 * reaching several blocks from several refreshes.
 */
export function onPageBlocksRefresh(
  handler: (event: Event) => void,
  name: RefreshListener["name"] = () => undefined,
): () => void {
  const listener: RefreshListener = { name };
  const stop = listen(BLOCK_REFRESH_EVENT, (event) => {
    const blocks = readRefreshDetail(event)?.blocks;
    const own = name();
    if (!blocks || (own && blocks.includes(own))) handler(event);
  });
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    stop();
  };
}

/** Calls `handler` on each `refreshLivePageBlocks()`; returns the unsubscribe. */
export function onLivePageBlocksRefresh(
  handler: (event: Event) => void,
): () => void {
  return listen(LIVE_BLOCK_REFRESH_EVENT, handler);
}

function listen(name: string, handler: (event: Event) => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(name, handler);
  return () => window.removeEventListener(name, handler);
}
