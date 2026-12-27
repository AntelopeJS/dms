import type { WatchAction } from "./watch";

/** What the options of every base component carry next to its own. */
export interface BaseComponentProps {
  /**
   * Filled in by `watch()` and `watchOn()`. `ComponentBuilder.options()` drops
   * a value passed to it.
   */
  watchActions?: WatchAction[];
}
