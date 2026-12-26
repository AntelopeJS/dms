import * as watchActions from "../../watch-actions";

export import ComponentId = watchActions.ComponentId;
export type {
  WatchAction,
  WatchActionCondition,
  WatchFunctionParams,
} from "../../watch-actions";
export { WatchFunctionParamMap } from "../../watch-actions";

/**
 * The functions `WatchFunctionParamMap` declares. `watch()` accepts any other
 * id too, without typing its `params`.
 */
export type WatchFunctionId = Extract<
  keyof watchActions.WatchFunctionParamMap,
  string
>;
