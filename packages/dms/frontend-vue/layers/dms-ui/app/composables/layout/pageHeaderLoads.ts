/**
 * The lazy components whose file the server is loading, for any request.
 *
 * Apart from `usePageHeaderActions`, which the browser's entry would
 * otherwise carry through `lazyComponent`.
 *
 * @internal
 */
export const loadingComponents = new Set<Promise<unknown>>();

/**
 * Holds the header actions of the server's renders back until a lazy
 * component's file is in: what it draws may ask for actions, and runs only
 * once loaded.
 *
 * The load is shared by every request that reaches the component while it
 * runs, and only the first one starts it, so it holds them all.
 *
 * Server only: the caller guards it, so the browser bundle drops it.
 *
 * @param load The load of the component's file
 * @internal
 */
export const holdPageHeaderActionsWhileLoading = (
  load: Promise<unknown>,
): void => {
  loadingComponents.add(load);
  const loaded = () => loadingComponents.delete(load);
  void load.then(loaded, loaded);
};
