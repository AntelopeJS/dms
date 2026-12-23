import {
  computed,
  getCurrentInstance,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
  type Ref,
  type ShallowRef,
} from "vue";
import {
  livePaths,
  PREVIEW_THEMES,
  type PreviewState,
  type PreviewTheme,
  type PreviewTree,
} from "../../utils/blockPreview";
import {
  parsePreviewMessage,
  previewCaptureFailedMessage,
  previewCaptureMessage,
  previewDrawnMessage,
  previewErrorMessage,
  previewLayoutMessage,
  previewReadyMessage,
  previewResizeMessage,
  previewSelectMessage,
  previewSelectHeaderMessage,
  previewSelectPageMessage,
  previewOpenMessage,
  type PreviewInboundMessage,
  type PreviewRenderMessage,
} from "../../utils/blockPreviewMessages";
import { admitted } from "./previewAdmission";
import { capturePreviewFrame, whenDrawn } from "./previewCapture";
import { blockRects, documentRect, fontOf, itemRects } from "./previewGeometry";
import {
  PREVIEW_FRAME_ATTRIBUTE,
  previewHeaderSelected,
  previewPadding,
  previewPreferences,
  previewSketchesFramed,
  takeRenderChrome,
} from "./previewNavigation";
import { postToParent } from "./previewParent";
import {
  onPress,
  pressOutsideMenus,
  useZoomForwarding,
} from "./previewPointer";
import { createRenderScope } from "./previewRenderScope";
import { createSwapHold } from "./previewSwapHold";
import type { DmsBrandingLogo } from "#dms-core/app/entries/shared/types/app-config";
import { type AtomConfigs, applyVariables } from "./previewVariables";
import { useBlockInspector } from "./useBlockInspector";
import { usePreviewLinks } from "./usePreviewLinks";
import { applyFixturesOnlyPolicy } from "../../utils/previewFixturesOnly";
import { setLocalFetchAnswerer } from "../../../../../dms-core/app/utils/localFetchAnswers";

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
  /** The dashboard's branding, whose logo a mockup's system draws over in the preview. */
  brand?: { logo?: DmsBrandingLogo };
  /** The app config's `ui`, whose atoms' default variants a mockup's system draws over in the preview. */
  ui?: AtomConfigs;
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
  /** Called with a Ctrl or ⌘ click, while inspecting, on a built block drawn read-only: it follows no link and picks nothing. */
  onFrozen?: () => void;
  /** Draws the preview's frame to an image, for a `capture` message; {@link capturePreviewFrame} by default. */
  capture?: FrameCapture;
  /** Waits for the preview's blocks to have their data, before a render is said to be drawn; {@link whenDrawn} by default. */
  settle?: FrameSettle;
}

/** Draws a frame to an image. */
export type FrameCapture = (frame: HTMLElement) => Promise<Blob>;

/** Resolves once a frame's blocks have loaded and its fonts are ready, and rejects when they never are or when `signal` aborts. */
export type FrameSettle = (
  frame: HTMLElement,
  signal?: AbortSignal,
) => Promise<void>;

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
 * have their data and its fonts are ready ({@link whenDrawn}), or, for a frame
 * whose `settle` also waits for the frame to be still, once it is. It
 * tells so whether the preview inspects or not. A render that another
 * replaced before it was drawn is not told, nor is one whose blocks never
 * loaded: the parent bounds its wait for those. The message names the render's
 * `renderId`, so a parent that rendered the same scope again knows which
 * render it answers. `onDrawn` is called once the parent was told.
 */
function createDrawnReport(
  { root, settle = whenDrawn }: EmbedOptions,
  onDrawn: () => void,
) {
  let latest = 0;
  const stopped = new AbortController();
  async function report(
    scope: string,
    renderId: number | undefined,
    turn: number,
  ): Promise<void> {
    await nextTick();
    const frame = root.value ? frameOf(root.value) : undefined;
    if (!frame) return;
    try {
      await settle(frame, stopped.signal);
    } catch {
      return;
    }
    if (turn === latest && !stopped.signal.aborted) {
      postToParent(previewDrawnMessage(scope, renderId));
      onDrawn();
    }
  }
  return {
    /** A render came, which names `scope` or none and may carry a `renderId`: it replaces the one before. */
    after(scope: string | undefined, renderId?: number): void {
      latest += 1;
      if (scope !== undefined) {
        report(scope, renderId, latest).catch(() => undefined);
      }
    },
    stop(): void {
      stopped.abort();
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

function postOpen(path: string, text?: Element): void {
  postToParent(
    previewOpenMessage(
      path,
      text && {
        value: text.textContent?.trim() ?? "",
        rect: documentRect(text),
        font: fontOf(text),
      },
    ),
  );
}

/**
 * Applies the theme and the locale: the theme is the parent's alone, as the
 * preview's user menu greys its theme entry out, and the locale is the one
 * the menu picked, else the parent's. The language pick is published as
 * {@link previewPreferences} while the preview is mounted.
 */
function usePickedLocale(
  theme: Readonly<Ref<PreviewTheme | undefined>>,
  locale: Readonly<Ref<string | undefined>>,
  setLocale: PreviewLocaleSetter,
): void {
  const pickedLocale = ref<string>();
  watch(theme, applyTheme);
  watch(
    () => pickedLocale.value ?? locale.value,
    (next) => next && setLocale(next, { remember: false }),
    { immediate: true },
  );
  onMounted(() => {
    previewPreferences.value = {
      setLocale: (next) => {
        pickedLocale.value = next;
      },
    };
  });
  onBeforeUnmount(() => {
    previewPreferences.value = undefined;
  });
}

/**
 * Posts where each block sits, and `root`, the box of the page's own content,
 * while `isReporting`, at the next frame, and only when it differs from the last post unless a report forces it. Each
 * post names `renderId()`, the last render the preview received.
 */
function layoutReporter(
  isReporting: () => boolean,
  renderId: () => number | undefined,
  root: Readonly<ShallowRef<HTMLElement | null>>,
) {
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
        const items = itemRects();
        const content = root.value && documentRect(root.value);
        const layout = JSON.stringify([blocks, items, content]);
        if (!forced && layout === lastLayout) return;
        lastLayout = layout;
        postToParent(
          previewLayoutMessage(
            blocks,
            renderId(),
            items,
            content?.width ? content : undefined,
          ),
        );
      });
    },
    cancel: (): void => {
      if (frame !== undefined) window.cancelAnimationFrame(frame);
    },
  };
}

/** Picks the blocks of `tree` while inspecting and posts what is picked or opened; a built block of it is picked by none. */
function useEmbedInspector(options: {
  inspecting: Readonly<Ref<boolean>>;
  tree: Readonly<Ref<PreviewTree | undefined>>;
  onFollow: (event: MouseEvent) => boolean;
  onFrozen: (() => void) | undefined;
}): void {
  const { tree } = options;
  const built = computed(() =>
    tree.value ? livePaths(tree.value) : new Set<string>(),
  );
  useBlockInspector({
    enabled: options.inspecting,
    onSelect: (path, atom, item) =>
      postToParent(previewSelectMessage(path, atom, item)),
    onSelectHeader: () => postToParent(previewSelectHeaderMessage()),
    onSelectPage: () => postToParent(previewSelectPageMessage()),
    onOpen: postOpen,
    isBuilt: (path) => built.value.has(path),
    onFollow: options.onFollow,
    onFrozen: options.onFrozen,
  });
}

/**
 * Unmounts the preview as its frame is removed, while its document is still
 * whole. The removal ends the requests its blocks wait for, which would
 * otherwise draw them again in a document that is gone: a copy button that
 * unmounts there drops a listener of a `PermissionStatus`, which crashes
 * Chrome's tab. A page kept for the browser's back button stays mounted.
 */
function useFrameTeardown(): void {
  const app = getCurrentInstance()?.appContext.app;
  function onPageHide(event: PageTransitionEvent): void {
    if (!event.persisted) app?.unmount();
  }
  onMounted(() => window.addEventListener("pagehide", onPageHide));
  onBeforeUnmount(() => window.removeEventListener("pagehide", onPageHide));
}

type InboundHandlers = Record<
  PreviewInboundMessage["type"],
  (message: PreviewInboundMessage) => void
>;

/**
 * The embed side of `/dms-preview`: reads `render` and `theme` messages from
 * the parent window, applies the theme, the locale and the CSS variables a
 * `variables` message hands it, and reports `ready`, each height change and
 * errors back to it. While inspecting, or always for the mockup viewer's page
 * frame, it also reports where each block sits, at once on a `measure`
 * message; while inspecting, the block a double-click lands on and the text
 * under it. A language the preview's user menu picks
 * ({@link previewPreferences}) wins over the parent's, in the preview alone.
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
  const renderScope = createRenderScope();
  const hold = createPageHold(options, renderScope.scope);
  const drawn = createDrawnReport(options, hold.release);
  const inspecting = ref(false);
  const params = ref<Record<string, string>>();
  const query = ref<Record<string, string>>();
  let observer: ResizeObserver | undefined;
  let stopObservingBlocks: (() => void) | undefined;
  let renderId: number | undefined;
  const layout = layoutReporter(
    () => inspecting.value || options.isMockupPage === true,
    () => renderId,
    options.root,
  );
  const reportLayout = layout.report;

  usePickedLocale(theme, locale, options.setLocale);
  const links = usePreviewLinks({ inspecting, post: postToParent });
  useEmbedInspector({
    inspecting,
    tree,
    onFollow: links.followAnchor,
    onFrozen: options.onFrozen,
  });

  const handlers: InboundHandlers = {
    render: (message) => {
      if (message.type !== "render") return;
      hold.beforeRender(message);
      tree.value = message.tree;
      theme.value = message.theme ?? theme.value;
      locale.value = message.locale ?? locale.value;
      transparent.value = message.transparent ?? transparent.value;
      takeRenderChrome(message);
      [params.value, query.value] = [message.params, message.query];
      renderId = message.renderId;
      renderScope.enter(message);
      drawn.after(message.scope, message.renderId);
    },
    theme: (message) => {
      if (message.type !== "theme") return;
      theme.value = message.theme;
    },
    inspect: (message) => {
      if (message.type !== "inspect") return;
      inspecting.value = message.enabled;
      previewSketchesFramed.value = message.enabled;
    },
    "header-selected": (message) => {
      if (message.type === "header-selected")
        previewHeaderSelected.value = message.selected;
    },
    "min-height": (message) => {
      if (message.type !== "min-height" || !options.root.value) return;
      setMinHeight(options.root.value, message.height);
    },
    dismiss: pressOutsideMenus,
    capture: (message) => {
      if (message.type === "capture") answerCapture(options, message.id);
    },
    hello: () => postToParent(previewReadyMessage()),
    measure: () => reportLayout(true),
    variables: (sent) => {
      if (sent.type === "variables") applyVariables(sent.variables, options);
    },
  };

  function onObserved(): void {
    reportLayout();
  }

  function onMessage(event: MessageEvent): void {
    if (event.source !== window.parent) return;
    const message = parsePreviewMessage(event.data);
    if (message) handlers[message.type](admitted(message, event, options));
  }

  useZoomForwarding(options.isMockupPage ?? false);
  useFrameTeardown();

  watch(renderScope.renders, () => nextTick(() => reportLayout(true)));
  watch(inspecting, () => reportLayout(true));

  onMounted(() => {
    previewPadding.value = options.initialState?.padding;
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
    padding: previewPadding,
    inspecting,
    params,
    query,
    reportError: (message) => postToParent(previewErrorMessage(message)),
  };
}
