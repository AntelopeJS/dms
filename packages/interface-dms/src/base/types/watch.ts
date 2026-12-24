import * as watchActions from "../../watch-actions";

export import ComponentId = watchActions.ComponentId;
export type {
  WatchAction,
  WatchActionCondition,
  WatchFunctionParams,
} from "../../watch-actions";
export { WatchFunctionParamMap } from "../../watch-actions";

export type WatchFunctionId = Extract<
  keyof watchActions.WatchFunctionParamMap,
  string
>;
