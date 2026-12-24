import {
  defineComponent,
  inject,
  onBeforeMount,
  onBeforeUnmount,
  onErrorCaptured,
  onServerPrefetch,
  provide,
  readonly,
  ref,
  shallowRef,
  type Component,
  type InjectionKey,
  type Ref,
  type ShallowRef,
  type VNodeChild,
} from "vue";

/** Renders the actions shown on the right of the page header. */
export type PageHeaderActionsRender = () => VNodeChild;

/** Where the actions of `usePageHeaderActions` go in the page header. */
export interface PageHeaderActionsOptions {
  /**
   * Place among the buttons the page layout serves (`headerActions`, each
   * with its own `order`), smallest first; defaults to `0`. At an equal
   * order the served buttons come first, so `-1` puts these actions before
   * every served button left at the default.
   */
  order?: number;
}

/** The order of actions that do not name one, and of served buttons. */
export const DEFAULT_PAGE_HEADER_ACTIONS_ORDER = 0;

/**
 * What a layout rendering a page header shares with the page in its slot.
 *
 * The header renders before the page, yet its actions come from the page.
 * On the server, the header's outlet defers its render (a server prefetch)
 * until the page has set up, so the actions are in the server-rendered
 * markup. In the browser, the outlet keeps that markup as it is until the
 * page has set up again, then renders the live actions over it: no pop-in,
 * no hydration mismatch.
 */
export interface PageHeaderActionsHost {
  /** The render function the page asked for, if any. */
  actions: ShallowRef<PageHeaderActionsRender | null>;
  /** The `order` the page gave its actions. */
  actionsOrder: Readonly<Ref<number>>;
  /** Places the page's actions among the served buttons. */
  setActionsOrder: (order: number) => void;
  /**
   * Once the page in the slot has set up and set its actions. A server render
   * also waits for the lazy components still loading, then one macrotask for
   * what they draw to set up.
   */
  isReady: Readonly<Ref<boolean>>;
  /** Called right after the page in the slot rendered (its sync setup ran). */
  markSlotRendered: () => void;
  /** A page announces its actions; the returned callback says they are set. */
  expect: () => () => void;
  /** Settles with `isReady`. */
  whenReady: () => Promise<void>;
}

const PAGE_HEADER_ACTIONS_KEY: InjectionKey<PageHeaderActionsHost> = Symbol(
  "dms:page-header-actions",
);

const SERVER_READY_TIMEOUT_MS = 5000;

/** The lazy components whose file the server is loading, for any request. */
const loadingComponents = new Set<Promise<unknown>>();

/**
 * Holds the header actions of the server's renders back until a lazy
 * component's file is in: what it draws may ask for actions, and runs only
 * once loaded.
 *
 * The load is shared by every request that reaches the component while it
 * runs, and only the first one starts it, so it holds them all.
 *
 * @param load The load of the component's file
 * @returns That load
 * @internal
 */
export const holdPageHeaderActionsWhileLoading = <T>(
  load: Promise<T>,
): Promise<T> => {
  if (!import.meta.env.SSR) return load;
  loadingComponents.add(load);
  const loaded = () => loadingComponents.delete(load);
  void load.then(loaded, loaded);
  return load;
};

/**
 * Called by a layout that renders a page header: shares the actions state
 * with the page in its slot.
 */
export const providePageHeaderActions = (): PageHeaderActionsHost => {
  const actions = shallowRef<PageHeaderActionsRender | null>(null);
  const actionsOrder = ref(DEFAULT_PAGE_HEADER_ACTIONS_ORDER);
  const isReady = ref(false);
  let slotRendered = false;
  let pending = 0;
  let resolveReady: () => void = () => {};
  const ready = new Promise<void>((resolve) => {
    resolveReady = resolve;
  });
  const markReady = () => {
    isReady.value = true;
    resolveReady();
  };
  const settle = () => {
    if (!slotRendered || pending > 0) return;
    if (loadingComponents.size === 0) {
      markReady();
      return;
    }
    const recheck = () => setTimeout(settle);
    void Promise.allSettled(loadingComponents).then(recheck, recheck);
  };
  if (import.meta.env.SSR) setTimeout(markReady, SERVER_READY_TIMEOUT_MS);

  onErrorCaptured(() => {
    pending = 0;
    settle();
  });
  const host: PageHeaderActionsHost = {
    actions,
    actionsOrder: readonly(actionsOrder),
    setActionsOrder: (order) => {
      actionsOrder.value = order;
    },
    isReady: readonly(isReady),
    markSlotRendered: () => {
      slotRendered = true;
      settle();
    },
    expect: () => {
      pending++;
      let released = false;
      return () => {
        if (released) return;
        released = true;
        pending = Math.max(0, pending - 1);
        settle();
      };
    },
    whenReady: () => ready,
  };
  provide(PAGE_HEADER_ACTIONS_KEY, host);
  return host;
};

/** The actions state of the enclosing layout, if any (for its outlet). */
export const injectPageHeaderActionsHost = (): PageHeaderActionsHost | null =>
  inject(PAGE_HEADER_ACTIONS_KEY, null);

/**
 * Holds the header actions back while an async part of the page (a page
 * whose setup awaits before rendering its blocks) has not rendered yet: a
 * block in it may still ask for actions. Call it before the setup's first
 * await, and render the returned marker after the content it holds for.
 *
 * @returns The marker component to render after the held content
 */
export const holdPageHeaderActions = (): Component => {
  const host = inject(PAGE_HEADER_ACTIONS_KEY, null);
  const release = host?.expect() ?? (() => {});
  onBeforeUnmount(release);
  return defineComponent({
    name: "DmsPageContentRendered",
    setup() {
      release();
      return () => null;
    },
  });
};

/**
 * Puts actions in the page header (a primary button, a status pill…) from a
 * page rendered inside a layout. The actions show once the page has set up
 * (so the render function may read anything the setup declares) and are
 * removed when the page unmounts. Outside such a layout the call does
 * nothing.
 *
 * Call it before the first `await` of the setup: the header then renders
 * the actions in the server pass, with the page.
 *
 * They come after the buttons the page layout serves (`headerActions`)
 * unless `options.order` places them among those.
 *
 * @param render Render function of the actions, e.g. `() => h(UButton, …)`
 * @param options Where the actions go among the served buttons
 */
export const usePageHeaderActions = (
  render: PageHeaderActionsRender,
  options: PageHeaderActionsOptions = {},
): void => {
  const host = inject(PAGE_HEADER_ACTIONS_KEY, null);
  if (!host) return;
  const release = host.expect();
  const show = () => {
    host.setActionsOrder(options.order ?? DEFAULT_PAGE_HEADER_ACTIONS_ORDER);
    host.actions.value = render;
    release();
  };

  onServerPrefetch(show);
  onBeforeMount(show);
  onBeforeUnmount(() => {
    release();
    if (host.actions.value === render) host.actions.value = null;
  });
};
