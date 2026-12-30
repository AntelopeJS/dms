import type { TableViewConfig } from "../../../composables/table-view/types";
import type { TableViewLiveHoldOptions } from "#dms-core/app/types/live";
export type {
  TableViewPresenceActor as RealtimePresenceActor,
  TableViewPresenceMap as RealtimePresenceMap,
} from "../../../composables/table-view/types/display";
export type TableViewSetupProps<T extends Data> = TableViewConfig<T> & {
  realtimeTopic?: string | string[];
  liveHold?: TableViewLiveHoldOptions;
};
