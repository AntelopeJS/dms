import { router as inertiaRouter } from "@inertiajs/vue3";
import { onBeforeUnmount, onMounted, watch } from "vue";
import type { CustomRowAction } from "../../../types/row-action";
import {
  deepLinkOutcome,
  type DeepLinkedRow,
  readRecordId,
  writeRecordId,
} from "./utils/recordLink";
import { detach } from "../detach";
import { queryOfUrl } from "./utils/urlFilters";
import type { TableUrlScope } from "./utils/views";
import type { LocationQuery } from "#dms/frontend-module";

/** What `useTableRecordLink` follows the URL's `?record=` with. */
export interface TableRecordLinkOptions<T> {
  route: { query: LocationQuery };
  urlScope: TableUrlScope;
  /**
   * The table's `deepLink` action: the container a link opens, which keeps
   * the row in the URL while open. Left out, the row opens as a click on it
   * does, and the key goes once it opened.
   */
  action: CustomRowAction | undefined;
  /** Finds the row a link names, once the list is loaded. */
  resolve: (id: string) => Promise<DeepLinkedRow<T>>;
  /** Opens the row found, in the action's container or as a click on it does. */
  open: (row: T) => void;
  /** Opens a side panel's own "no longer available" state on the id. */
  showMissing: (id: string) => void;
  /** Tells the user the link led nowhere, or could not be followed. */
  notify: (outcome: "notify" | "notifyFailed") => void;
}

/** What the table tells the link about the row its container shows. */
export interface TableRecordLink {
  /**
   * The row the action's container shows, as written in the URL, or
   * `undefined` once it closed: a link to the row shown opens nothing again,
   * a link to a row closed reopens it.
   */
  shown: (id?: string) => void;
}

/**
 * Opens the row the URL's `?record=` names: on arrival, and on each visit
 * that keeps the page mounted (a link to the same page naming a row, back and
 * forward), as a fresh load would. The visit is followed rather than the
 * route's value: the table writes and removes the key in place, so a link to
 * a row closed meanwhile leaves the route's value unchanged. A link naming no
 * row removes the key and tells the user. Without a `deepLink` action, the
 * row opens as a click on it does and the key goes at once; a later visit may
 * name it again once the task that opened it ended, since one visit announces
 * itself twice within its task (the route, then Inertia's `navigate`). A row
 * found after a newer link was followed, or once the table left the page,
 * opens nothing and leaves the URL alone.
 */
export function useTableRecordLink<T>(
  options: TableRecordLinkOptions<T>,
): TableRecordLink {
  const { action, urlScope } = options;
  const errorPresenter = useApiErrorPresenter();

  let linkedId: string | undefined;
  let follows = 0;
  let isGone = false;

  const forget = (id: string) => {
    writeRecordId(urlScope);
    if (linkedId === id) linkedId = undefined;
  };

  const releaseAfterVisit = (id: string) => {
    writeRecordId(urlScope);
    setTimeout(() => {
      if (linkedId === id) linkedId = undefined;
    });
  };

  const settle = async (id: string) => {
    follows += 1;
    const order = follows;
    const found = await options.resolve(id);
    if (isGone || order !== follows) return;
    const outcome = deepLinkOutcome(found, action);
    if (outcome === "open") {
      if (found.row) options.open(found.row);
      if (!action) releaseAfterVisit(id);
      return;
    }
    if (outcome === "missingPanel") return options.showMissing(id);
    forget(id);
    if (outcome === "notifyFailed")
      errorPresenter.presentError(found.error, {
        fallbackKey: "dms.table.load_error_title",
      });
    else options.notify(outcome);
  };

  const follow = (query: LocationQuery) => {
    const id = readRecordId(query, urlScope);
    if (!id || id === linkedId) return;
    linkedId = id;
    detach(settle(id));
  };

  let stopFollowingVisits: (() => void) | undefined;
  onMounted(() => {
    follow(options.route.query);
    stopFollowingVisits = inertiaRouter.on("navigate", (event) =>
      follow(queryOfUrl(event.detail.page.url)),
    );
  });
  onBeforeUnmount(() => {
    isGone = true;
    stopFollowingVisits?.();
  });

  watch(
    () => readRecordId(options.route.query, urlScope),
    () => follow(options.route.query),
  );

  return {
    shown: (id) => {
      linkedId = id;
    },
  };
}
