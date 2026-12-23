import { computed, type ComputedRef } from "vue";
import { isNumber } from "#dms-core/app/utils/type-check";
import { useChartFetch } from "../../../composables/chart/useChartFetch";
import { useComponentEvent } from "../../../../../dms-core/app/composables/components/useComponentEvent";
import { useWatch } from "../../../../../dms-core/app/composables/watch/useWatch";
import type { WatchAction } from "../../../../../dms-core/app/types/watch";
import {
  BLOCK_ITEM_ATTRIBUTE,
  blockItemAttribute,
} from "../../utils/blockItems";
import {
  type FetchNotFound,
  readFetchNotFound,
} from "../../utils/fetchNotFound";

/** The option of a list block that holds its static items. */
const ITEMS_OPTION = "items";

/** What a list block's `fetchUrl` answers with. */
export interface BlockItemsResponse<T> {
  items?: T[];
  /** How many items the source holds in all (an ActivityFeed's head count). */
  count?: number;
}

export interface UseBlockItemsOptions<T> {
  /** The items written in the block's options (read reactively). */
  items: () => T[] | undefined;
  /**
   * Route answering `{ items }`; when set it replaces the static items. Its
   * `{{params.X}}` and `{{query.X}}` tokens are filled from the page URL, and
   * nothing is requested while one has no value (see useChartFetch).
   */
  fetchUrl?: string;
  fetchUrlMethod?: string;
  /** `false` leaves `fetchUrl` to the browser (see useChartFetch). */
  fetchOnServer?: boolean;
  /** Id of the PeriodSelector whose period `fetchUrl` is requested with. */
  periodScope?: string;
  /** Topics whose events make the block read `fetchUrl` again. */
  realtimeTopic?: string | string[];
  /** The parameters of the page route (the block's `routeParams` prop). */
  routeParams?: () => Record<string, string> | undefined;
  watchActions?: WatchAction[];
  componentId?: string;
}

export interface UseBlockItemsReturn<T> {
  items: ComputedRef<T[]>;
  /** The `count` the source answered with, if it answered one. */
  count: ComputedRef<number | undefined>;
  /** First load of a fetched list: nothing to show yet. */
  isPending: ComputedRef<boolean>;
  /** The first load failed; a refetch failure keeps the last items. */
  hasError: ComputedRef<boolean>;
  /**
   * The source answered 404: what the block lists does not exist (its last
   * items are dropped). `null` otherwise. Never also `hasError`.
   */
  notFound: ComputedRef<FetchNotFound | null>;
  refresh: () => Promise<void>;
  /**
   * The attributes the root element of the item at `index` carries, which let
   * the mockup editor select that item; `undefined` for fetched items, which
   * no spec holds.
   */
  itemAttrs: (index: number) => Record<string, string> | undefined;
}

/**
 * The items a list block (StatGroup, KeyValueList, NavCardGrid, ActivityFeed)
 * renders: either the static ones of its options, or the `items` its
 * `fetchUrl` answers with — refetched when its period scope changes, a
 * watched event changes the block's state, one of its realtime topics fires,
 * or the page asks its blocks to refresh (refreshPageBlocks), like the KPI
 * and top-list cards.
 */
export function useBlockItems<T>(
  options: UseBlockItemsOptions<T>,
): UseBlockItemsReturn<T> {
  useComponentEvent(options.componentId);
  const { state: watchState } = useWatch(
    options.watchActions || [],
    options.componentId,
  );
  const watchKey = computed(() => JSON.stringify(watchState.value));

  const { data, isLoading, error, refresh } = useChartFetch<
    BlockItemsResponse<T>
  >({
    fetchUrl: options.fetchUrl,
    fetchUrlMethod: options.fetchUrlMethod,
    fetchOnServer: options.fetchOnServer,
    periodScope: options.periodScope,
    realtimeTopic: options.realtimeTopic,
    routeParams: options.routeParams,
    watchSource: () => watchKey.value,
  });

  const isFetched = Boolean(options.fetchUrl);
  const items = computed<T[]>(() =>
    isFetched ? (data.value?.items ?? []) : (options.items() ?? []),
  );
  const count = computed<number | undefined>(() =>
    isNumber(data.value?.count) ? data.value.count : undefined,
  );
  const isPending = computed(
    () => isFetched && isLoading.value && data.value === null,
  );
  const notFound = computed(() =>
    isFetched && !isLoading.value ? readFetchNotFound(error.value) : null,
  );
  const hasError = computed(
    () =>
      isFetched &&
      !isLoading.value &&
      data.value === null &&
      !!error.value &&
      !notFound.value,
  );

  function itemAttrs(index: number): Record<string, string> | undefined {
    return isFetched
      ? undefined
      : {
          [BLOCK_ITEM_ATTRIBUTE]: blockItemAttribute({
            option: ITEMS_OPTION,
            index,
          }),
        };
  }

  return { items, count, isPending, hasError, notFound, refresh, itemAttrs };
}
