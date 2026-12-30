import { computed, type ComputedRef, type Ref } from "vue";
import {
  type FetchNotFound,
  readFetchNotFound,
} from "../../utils/fetchNotFound";

export interface FetchStatusSource {
  data: Ref<unknown>;
  isLoading: Ref<boolean>;
  error: Ref<unknown>;
}

export interface FetchStatus {
  isFirstLoad: ComputedRef<boolean>;
  isRefreshing: ComputedRef<boolean>;
  hasError: ComputedRef<boolean>;
  notFound: ComputedRef<FetchNotFound | null>;
}

/** Derives first-load, refresh, error and 404 flags from a `useChartFetch` result. */
export function useFetchStatus(source: FetchStatusSource): FetchStatus {
  const isFirstLoad = computed(
    () => source.isLoading.value && source.data.value === null,
  );
  const isRefreshing = computed(
    () => source.isLoading.value && source.data.value !== null,
  );
  const hasError = computed(
    () =>
      !source.isLoading.value &&
      source.data.value === null &&
      Boolean(source.error.value),
  );
  const notFound = computed(() =>
    hasError.value ? readFetchNotFound(source.error.value) : null,
  );
  return { isFirstLoad, isRefreshing, hasError, notFound };
}
