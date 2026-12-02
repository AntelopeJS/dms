import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
  type Ref,
  type ShallowRef,
} from "vue";
import {
  PREVIEW_THEMES,
  type PreviewState,
  type PreviewTheme,
  type PreviewTree,
  withoutLiveNodes,
} from "../../utils/blockPreview";
import {
  parsePreviewMessage,
  previewCaptureFailedMessage,
  previewCaptureMessage,
  previewDrawnMessage,
  previewErrorMessage,
  previewLayoutMessage,
  previewPressMessage,
  previewReadyMessage,
  previewResizeMessage,
  previewSelectMessage,
  previewSelectPageMessage,
  previewTextMessage,
  previewZoomMessage,
  type PreviewInboundMessage,
  type PreviewOutboundMessage,
  type PreviewRenderMessage,
} from "../../utils/blockPreviewMessages";
import { capturePreviewFrame, whenDrawn } from "./previewCapture";
import { blockRects, documentRect, fontOf } from "./previewGeometry";
import {
  PREVIEW_FRAME_ATTRIBUTE,
  previewHeader,
  previewPageLayout,
  previewNavigation,
  previewPreferences,
  previewSketchesFramed,
  type PreviewColorMode,
} from "./previewNavigation";
import { createSwapHold } from "./previewSwapHold";
import { useBlockInspector } from "./useBlockInspector";
import { usePreviewLinks } from "./usePreviewLinks";
import { applyFixturesOnlyPolicy } from "../../utils/previewFixturesOnly";
import { createPreviewFixtureAnswers } from "../../utils/previewFixtureAnswers";
import { setLocalFetchAnswerer } from "../../../../../dms-core/app/utils/localFetchAnswers";
import { refreshPageBlocks } from "../../../utils/blockRefresh";

/** What the embedded preview shows: `?state=` first, then each message. */
export interface BlockPreviewEmbed {
  tree: Ref<PreviewTree | undefined>;
  /**
   * What the blocks drawn are of: the blocks remount when a `render` brings
   * another one, and are patched in place when it brings the same. A `render`
   * with no scope brings a new one each time.
   */
  scope: Ref<string>;
  /** Whether the page leaves its background to the embedding page. */
  transparent: Ref<boolean>;
  /** Whether the blocks are padded off the edges, when `?state=` or a `render` said so. */
  padding: Ref<boolean | undefined>;
  /** Whether a click picks a block for the embedding page instead of reaching it. */
  inspecting: Ref<boolean>;
  /** The route parameters the last `render` gave the blocks, for their `{{params.X}}` tokens. */
  params: Ref<Record<string, string> | undefined>;
  /** The query of the page the last `render` drew, for its blocks to read from the route. */
  query: Ref<Record<string, string> | undefined>;
  /** Tells the embedding page what went wrong. */
  reportError: (message: string) => void;
}

/**
 * Switches the preview's language for this frame alone: `remember: false`
 * keeps it from writing the dashboard's locale cookie, which the real
 * dashboard in another tab reads.
 */
export type PreviewLocaleSetter = (
  locale: string,
  options: { remember: false },
) => void;

interface EmbedOptions {
  root: Readonly<ShallowRef<HTMLElement | null>>;
  initialState: PreviewState | undefined;
  setLocale: PreviewLocaleSetter;
  /**
   * Draws a mockup on its fixtures alone: before it says `ready`, the page
   * puts on its document a policy that loads no live resource and lets
   * connections reach the mockup's routes, the dashboard's and the site's own
   * API, which the real blocks of a registered page read.
   */
  fixturesOnly?: boolean;
  /**
   * Draws a frame of the mockup viewer, the page view's or the Overview's: a
   * `render` message from the dashboard's own origin may then bring real
   * blocks of registered pages. In any other frame, or from any other origin,
   * no node of a tree is one.
   */
  isMockupFrame?: boolean;
  /**
   * Draws the mockup viewer's page view, on sample or real data: it hands
   * the viewer the Ctrl or ⌘ wheel and the pinch turned over it, as a `zoom`
   * message, keeps the browser from zooming the page itself, and reports
   * where each block sits while not inspecting too, so a comment dropped in
   * the viewer's Preview lands on its block.
   */
  isMockupPage?: boolean;
  /** Draws the preview's frame to an image, for a `capture` message; {@link capturePreviewFrame} by default. */
  capture?: FrameCapture;
  /** Waits for the preview's blocks to have their data, before a render is said to be drawn; {@link whenDrawn} by default. */
  settle?: FrameSettle;
}

/** Draws a frame to an image. */
export type FrameCapture = (frame: HTMLElement) => Promise<Blob>;

/** Resolves once a frame's blocks have loaded and its fonts are ready, and rejects when they never are. */
export type FrameSettle = (frame: HTMLElement) => Promise<void>;

function postToParent(message: PreviewOutboundMessage): void {
  if (window.parent === window) return;

  window.parent.postMessage(message, "*");
}

/**
 * Sets the class the color mode plugin keeps on `<html>`, without writing the
 * visitor's stored preference: the theme belongs to the embedding page.
 */
function applyTheme(theme: PreviewTheme | undefined): void {
  if (!theme || typeof document === "undefined") return;
  const classes = document.documentElement.classList;
  classes.remove(...PREVIEW_THEMES);
  classes.add(theme);
}

/** The theme the system asks for now. */
function systemTheme(): PreviewTheme {
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

/** The custom property the layout's frame reads its floor height from. */
const MIN_HEIGHT_PROPERTY = "--dms-preview-min-height";

/** The preview's frame (the sidebar and the blocks) when its layout draws one, else the blocks alone. */
function frameOf(root: HTMLElement): HTMLElement {
  return root.closest<HTMLElement>(`[${PREVIEW_FRAME_ATTRIBUTE}]`) ?? root;
}

function setMinHeight(root: HTMLElement, height: number): void {
  frameOf(root).style.setProperty(MIN_HEIGHT_PROPERTY, `${height}px`);
}

/** Answers the `capture` request `id` with the image of the preview's frame, or with why it could not be drawn. */
function answerCapture(
  { root, capture = capturePreviewFrame }: EmbedOptions,
  id: number,
): void {
  const drawn = root.value
    ? capture(frameOf(root.value))
    : Promise.reject(new Error("The preview has nothing drawn"));
  drawn.then(
    (image) => postToParent(previewCaptureMessage(id, image)),
    (error: unknown) =>
      postToParent(
        previewCaptureFailedMessage(
          id,
          error instanceof Error ? error.message : String(error),
        ),
      ),
  );
}

/**
 * Tells the parent that a render it named a scope of is drawn, once its blocks
 * have their data and its fonts are ready ({@link whenDrawn}): not once the
 * frame is still, which a `capture` waits for and an animation delays. It
 * tells so whether the preview inspects or not. A render that another
 * replaced before it was drawn is not told, nor is one whose blocks never
 * loaded: the parent bounds its wait for those. `onDrawn` is called once the
 * parent was told.
 */
function createDrawnReport(
  { root, settle = whenDrawn }: EmbedOptions,
  onDrawn: () => void,
) {
  let latest = 0;
  let isStopped = false;
  async function report(scope: string, turn: number): Promise<void> {
    await nextTick();
    const frame = root.value ? frameOf(root.value) : undefined;
    if (!frame) return;
    try {
      await settle(frame);
    } catch {
      return;
    }
    if (turn === latest && !isStopped) {
      postToParent(previewDrawnMessage(scope));
      onDrawn();
    }
  }
  return {
    /** A render came, which names `scope` or none: it replaces the one before. */
    after(scope: string | undefined): void {
      latest += 1;
      if (scope !== undefined) report(scope, latest).catch(() => undefined);
    },
    stop(): void {
      isStopped = true;
    },
  };
}

/** Reports the height of the preview's frame on each change, except while `isHeld`: the page held on screen keeps the height it was drawn with. */
function observeHeight(
  root: HTMLElement,
  onResize: () => void,
  isHeld: () => boolean,
): ResizeObserver {
  const target = frameOf(root);
  const observer = new ResizeObserver(() => {
    if (!isHeld()) reportHeight(target);
    onResize();
  });
  observer.observe(target);
  return observer;
}

function reportHeight(target: HTMLElement): void {
  postToParent(previewResizeMessage(target.getBoundingClientRect().height));
}

/**
 * Calls `onChange` when the blocks under `root` may have moved without the
 * frame changing height: a block mounting after the first draw (lazy
 * components, data arriving), or the blocks growing inside a frame held at
 * its floor height.
 */
function observeBlocks(root: HTMLElement, onChange: () => void): () => void {
  const mutations = new MutationObserver(onChange);
  mutations.observe(root, { childList: true, subtree: true });
  const sizes = new ResizeObserver(onChange);
  sizes.observe(root);
  return () => {
    mutations.disconnect();
    sizes.disconnect();
  };
}

/**
 * What keeps the page drawn on screen while a mockup's frame draws a render of
 * another scope ({@link createSwapHold}): `beforeRender` is called as a render
 * comes, before it is applied, and `release` once it is drawn.
 */
function createPageHold(options: EmbedOptions, scope: Readonly<Ref<string>>) {
  const hold = createSwapHold(() => {
    if (options.root.value) reportHeight(frameOf(options.root.value));
  });
  return {
    isHeld: hold.isHeld,
    release: hold.release,
    beforeRender(message: PreviewRenderMessage): void {
      const isOtherScope =
        message.scope !== undefined &&
        scope.value !== "" &&
        message.scope !== scope.value;
      if (options.isMockupPage && options.root.value && isOtherScope) {
        hold.begin(frameOf(options.root.value));
      }
    },
  };
}

/**
 * The scope of the blocks drawn, how many renders came, and the fixtures the
 * frame answers its blocks' reads from.
 */
function createRenderScope() {
  const scope = ref("");
  const renders = ref(0);
  const fixtures = createPreviewFixtureAnswers();
  return {
    scope,
    renders,
    answer: fixtures.answer,
    /**
     * Takes in the scope and the fixtures of a `render`. Fixtures that changed
     * under the scope the blocks are of refresh their data in place: they are
     * not remounted.
     */
    enter(message: PreviewRenderMessage): void {
      const isBatchChanged =
        message.fixtures !== undefined && fixtures.replace(message.fixtures);
      renders.value += 1;
      const next = message.scope ?? `render:${renders.value}`;
      const isSameScope = next === scope.value;
      scope.value = next;
      if (isBatchChanged && isSameScope) {
        nextTick(refreshPageBlocks).catch(() => undefined);
      }
    },
  };
}

function postText(path: string, element: Element): void {
  postToParent(
    previewTextMessage({
      path,
      text: element.textContent?.trim() ?? "",
      rect: documentRect(element),
      font: fontOf(element),
    }),
  );
}

/**
 * Applies the theme and the locale: the ones the preview's user menu picked,
 * else the parent's. The picks are published as {@link previewPreferences}
 * while the preview is mounted. A theme the parent sends on its own, when its
 * user switches it, replaces the picked one: `forgetColorMode`.
 */
function usePickedPreferences(
  theme: Readonly<Ref<PreviewTheme | undefined>>,
  locale: Readonly<Ref<string | undefined>>,
  setLocale: PreviewLocaleSetter,
) {
  const pickedColorMode = ref<PreviewColorMode>();
  const pickedLocale = ref<string>();
  watch(() => {
    const picked = pickedColorMode.value;
    return picked === "system" ? systemTheme() : (picked ?? theme.value);
  }, applyTheme);
  watch(
    () => pickedLocale.value ?? locale.value,
    (next) => next && setLocale(next, { remember: false }),
    { immediate: true },
  );
  onMounted(() => {
    previewPreferences.value = {
      colorMode: computed(() => pickedColorMode.value ?? theme.value),
      setColorMode: (mode) => {
        pickedColorMode.value = mode;
      },
      setLocale: (next) => {
        pickedLocale.value = next;
      },
    };
  });
  onBeforeUnmount(() => {
    previewPreferences.value = undefined;
  });
  return {
    forgetColorMode: () => {
      pickedColorMode.value = undefined;
    },
  };
}

/**
 * Posts where each block sits while `isReporting`, at the next frame, and
 * only when it differs from the last post unless a report forces it.
 */
function layoutReporter(isReporting: () => boolean) {
  let frame: number | undefined;
  let lastLayout: string | undefined;
  let isForced = false;
  return {
    report: (force = false): void => {
      if (!isReporting()) return;
      isForced ||= force;
      if (frame !== undefined) return;
      frame = window.requestAnimationFrame(() => {
        frame = undefined;
        const forced = isForced;
        isForced = false;
        if (!isReporting()) return;
        const blocks = blockRects();
        const layout = JSON.stringify(blocks);
        if (!forced && layout === lastLayout) return;
        lastLayout = layout;
        postToParent(previewLayoutMessage(blocks));
      });
    },
    cancel: (): void => {
      if (frame !== undefined) window.cancelAnimationFrame(frame);
    },
  };
}

/** Hands the embedding viewer a Ctrl or ⌘ wheel turn, and keeps the browser from zooming the page itself. */
function forwardZoom(event: WheelEvent): void {
  if (!event.ctrlKey && !event.metaKey) return;
  event.preventDefault();
  postToParent(
    previewZoomMessage({
      deltaX: event.deltaX,
      deltaY: event.deltaY,
      deltaMode: event.deltaMode,
      x: event.pageX,
      y: event.pageY,
    }),
  );
}

/** Forwards the zoom wheel while the preview is mounted, when `isEnabled`. */
function useZoomForwarding(isEnabled: boolean): void {
  const listener = { capture: true, passive: false } as const;
  onMounted(() => {
    if (isEnabled) window.addEventListener("wheel", forwardZoom, listener);
  });
  onBeforeUnmount(() => {
    window.removeEventListener("wheel", forwardZoom, listener);
  });
}

/**
 * What the frame draws of `message`: a render from the mockup viewer's own
 * window, a frame of the viewer from the dashboard's origin, as it is. One
 * from any other window, as a docs page embedding `/dms-preview` sends, has no
 * real block in its tree: each node is held to the registered block types like
 * any tree an embedding page writes.
 */
function admitted(
  message: PreviewInboundMessage,
  event: MessageEvent,
  { isMockupFrame }: EmbedOptions,
): PreviewInboundMessage {
  const isViewer =
    isMockupFrame === true && event.origin === window.location.origin;
  if (isViewer || message.type !== "render") return message;
  return { ...message, tree: withoutLiveNodes(message.tree) };
}

/** The presses `dismiss` makes, which are the parent's and not the frame's own. */
const dismissPresses = new WeakSet<Event>();

/** Presses the frame's document outside any menu, which closes the menus and popovers it holds. */
function pressOutsideMenus(): void {
  const press = new PointerEvent("pointerdown", { bubbles: true });
  dismissPresses.add(press);
  document.documentElement.dispatchEvent(press);
}

/**
 * The embed side of `/dms-preview`: reads `render` and `theme` messages from
 * the parent window, applies the theme and locale, and reports `ready`, each
 * height change and errors back to it. While inspecting, or always for the
 * mockup viewer's page frame, it also reports where each block sits; while inspecting,
 * the text a double-click lands on. A theme or a
 * language the preview's user menu picks ({@link previewPreferences}) wins
 * over the parent's, in the preview alone.
 *
 * Block positions post at the next frame, only when they differ from the last,
 * except after a render, which the parent waits to see drawn. A `capture`
 * message is answered with the image of the preview's frame, or with why it
 * could not be drawn.
 */
export function useBlockPreviewEmbed(options: EmbedOptions): BlockPreviewEmbed {
  const tree = ref<PreviewTree | undefined>(options.initialState?.tree);
  const theme = ref(options.initialState?.theme);
  const locale = ref(options.initialState?.locale);
  const transparent = ref(options.initialState?.transparent ?? false);
  const padding = ref(options.initialState?.padding);
  const renderScope = createRenderScope();
  const hold = createPageHold(options, renderScope.scope);
  const drawn = createDrawnReport(options, hold.release);
  const inspecting = ref(false);
  const params = ref<Record<string, string>>();
  const query = ref<Record<string, string>>();
  let observer: ResizeObserver | undefined;
  let stopObservingBlocks: (() => void) | undefined;
  const layout = layoutReporter(
    () => inspecting.value || options.isMockupPage === true,
  );
  const reportLayout = layout.report;

  const picks = usePickedPreferences(theme, locale, options.setLocale);
  const links = usePreviewLinks({ inspecting, post: postToParent });
  useBlockInspector({
    enabled: inspecting,
    onSelect: (path) => postToParent(previewSelectMessage(path)),
    onSelectPage: () => postToParent(previewSelectPageMessage()),
    onText: postText,
    onFollow: links.followAnchor,
  });

  const handlers: Record<
    PreviewInboundMessage["type"],
    (message: PreviewInboundMessage) => void
  > = {
    render: (message) => {
      if (message.type !== "render") return;
      hold.beforeRender(message);
      tree.value = message.tree;
      theme.value = message.theme ?? theme.value;
      locale.value = message.locale ?? locale.value;
      transparent.value = message.transparent ?? transparent.value;
      padding.value = message.padding ?? padding.value;
      previewNavigation.value = message.navigation;
      previewHeader.value = message.header;
      previewPageLayout.value = message.pageLayout;
      [params.value, query.value] = [message.params, message.query];
      renderScope.enter(message);
      drawn.after(message.scope);
    },
    theme: (message) => {
      if (message.type !== "theme") return;
      picks.forgetColorMode();
      theme.value = message.theme;
    },
    inspect: (message) => {
      if (message.type !== "inspect") return;
      inspecting.value = message.enabled;
      previewSketchesFramed.value = message.enabled;
    },
    "min-height": (message) => {
      if (message.type !== "min-height" || !options.root.value) return;
      setMinHeight(options.root.value, message.height);
    },
    dismiss: pressOutsideMenus,
    capture: (message) => {
      if (message.type === "capture") answerCapture(options, message.id);
    },
  };

  function onObserved(): void {
    reportLayout();
  }

  const onPress = (event: PointerEvent) => {
    if (!dismissPresses.has(event)) {
      postToParent(previewPressMessage(event.button));
    }
  };

  function onMessage(event: MessageEvent): void {
    if (event.source !== window.parent) return;
    const message = parsePreviewMessage(event.data);
    if (message) handlers[message.type](admitted(message, event, options));
  }

  useZoomForwarding(options.isMockupPage ?? false);

  watch(renderScope.renders, () => nextTick(() => reportLayout(true)));
  watch(inspecting, () => reportLayout(true));

  onMounted(() => {
    if (options.fixturesOnly) {
      applyFixturesOnlyPolicy(document, window.location);
    }
    applyTheme(theme.value);
    setLocalFetchAnswerer(renderScope.answer);
    window.addEventListener("message", onMessage);
    window.addEventListener("resize", onObserved);
    window.addEventListener("pointerdown", onPress, true);
    if (options.root.value) {
      observer = observeHeight(options.root.value, onObserved, hold.isHeld);
      stopObservingBlocks = observeBlocks(options.root.value, onObserved);
    }
    postToParent(previewReadyMessage());
  });
  onBeforeUnmount(() => {
    previewSketchesFramed.value = true;
    setLocalFetchAnswerer(undefined);
    window.removeEventListener("message", onMessage);
    window.removeEventListener("resize", onObserved);
    window.removeEventListener("pointerdown", onPress, true);
    layout.cancel();
    drawn.stop();
    hold.release();
    observer?.disconnect();
    stopObservingBlocks?.();
  });

  return {
    tree,
    scope: renderScope.scope,
    transparent,
    padding,
    inspecting,
    params,
    query,
    reportError: (message) => postToParent(previewErrorMessage(message)),
  };
}
