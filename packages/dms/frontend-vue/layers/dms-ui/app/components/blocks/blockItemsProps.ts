import type { DefaultComponentProps } from "../../../../dms-core/app/types/component";
import {
  useBlockItems,
  type UseBlockItemsReturn,
} from "../../build/composables/blocks/useBlockItems";

/** Shared data-source props of the four list blocks (ActivityFeed, KeyValueListBlock, StatGroupBlock, NavCardGridBlock). */
export interface BlockItemsSourceProps {
  fetchUrl?: string;
  fetchUrlMethod?: string;
  /** Off, a server render leaves `fetchUrl` to the browser. */
  fetchOnServer?: boolean;
  /** Id of the PeriodSelector the data follows. */
  periodScope?: string;
  /** Topics whose events make the block read `fetchUrl` again. */
  realtimeTopic?: string | string[];
}

export function useBlockItemsFromProps<T>(
  props: BlockItemsSourceProps &
    Partial<DefaultComponentProps> & { items?: T[] },
): UseBlockItemsReturn<T> {
  return useBlockItems<T>({
    items: () => props.items,
    fetchUrl: props.fetchUrl,
    fetchUrlMethod: props.fetchUrlMethod,
    fetchOnServer: props.fetchOnServer,
    periodScope: props.periodScope,
    realtimeTopic: props.realtimeTopic,
    routeParams: () => props.routeParams,
    watchActions: props.watchActions,
    componentId: props.componentId,
  });
}
