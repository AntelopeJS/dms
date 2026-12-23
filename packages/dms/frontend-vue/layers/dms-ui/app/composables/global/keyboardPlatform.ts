import {
  computed,
  getCurrentInstance,
  onMounted,
  shallowRef,
  type Ref,
} from "vue";
import { isString } from "#dms-core/app/utils/type-check";

/** How keyboard hints are printed: macOS/iOS symbols, or PC key names. */
export type KeyboardPlatform = "mac" | "other";

/**
 * The platform the browser detected, kept in a cookie so the server renders
 * the right hints from the second page on. The server cannot know it before:
 * it only sees the request's cookies.
 */
export const KEYBOARD_PLATFORM_COOKIE = "dms-keyboard-platform";
const KEYBOARD_PLATFORM_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;
/**
 * The platform the server rendered the page's hints with, handed to the
 * browser with the page: the cookie may change before every hint has
 * hydrated.
 */
const RENDERED_KEYBOARD_PLATFORM_STATE = "dms-keyboard-platform-rendered";
/**
 * The labels the server printed on this page, each with what a Mac prints for
 * the same keys. It stays on the server: `useKeyboardPrePaintScript` carries it.
 */
const PRINTED_LABELS_STATE = "dms-keyboard-labels-printed";
/** Set on `<html>` by `useKeyboardPrePaintScript` on a Mac: the labels it replaces, one per line. */
const REPLACED_LABELS_ATTRIBUTE = "data-dms-mac-keys";
const LABEL_SEPARATOR = "\n";
/** What the server renders before the browser has said otherwise. */
export const DEFAULT_KEYBOARD_PLATFORM: KeyboardPlatform = "other";

const APPLE_PLATFORM_PATTERN = /mac|iphone|ipad|ipod/i;

/**
 * How each platform prints the modifier and special keys, by `defineShortcuts`
 * key name. A key left out keeps its own name. `meta` is the key Nuxt UI binds
 * to ⌘ on macOS and to Ctrl elsewhere.
 */
export const KEYBOARD_KEY_LABELS: Record<
  KeyboardPlatform,
  Record<string, string>
> = {
  mac: {
    meta: "⌘",
    ctrl: "⌃",
    alt: "⌥",
    shift: "⇧",
    enter: "↵",
    delete: "⌫",
  },
  other: {
    meta: "Ctrl",
    ctrl: "Ctrl",
    alt: "Alt",
  },
};

/** The parts of `navigator` the platform is read from. */
export interface KeyboardPlatformNavigator {
  userAgentData?: { platform?: string };
  platform?: string;
  userAgent?: string;
}

/**
 * The keyboard platform of a browser: macOS and iOS print ⌘, every other one
 * Ctrl. Reads the client hint first, then the legacy `platform`, then the
 * user agent; without a navigator (server) it falls back to the default.
 */
export function detectKeyboardPlatform(
  navigator?: KeyboardPlatformNavigator,
): KeyboardPlatform {
  if (!navigator) return DEFAULT_KEYBOARD_PLATFORM;
  const platform =
    navigator.userAgentData?.platform ||
    navigator.platform ||
    navigator.userAgent ||
    "";
  return APPLE_PLATFORM_PATTERN.test(platform) ? "mac" : "other";
}

/** A key's label on a platform: "meta" is ⌘ on macOS, Ctrl elsewhere. */
export function keyboardKeyLabel(
  key: string,
  platform: KeyboardPlatform,
): string {
  const label = KEYBOARD_KEY_LABELS[platform][key.toLowerCase()];
  if (label) return label;
  return key.length === 1 ? key.toUpperCase() : key;
}

/**
 * A key combination as one hint: macOS runs its symbols together ("⌘K"),
 * other platforms space the key names ("Ctrl K").
 */
export function formatKeyboardShortcut(
  keys: readonly string[],
  platform: KeyboardPlatform,
): string {
  return keys
    .map((key) => keyboardKeyLabel(key, platform))
    .join(platform === "mac" ? "" : " ");
}

function normalizePlatform(value: KeyboardPlatform): KeyboardPlatform {
  return value === "mac" ? "mac" : "other";
}

function usePrintedLabels(): Ref<Record<string, string[]>> {
  return useDmsState<Record<string, string[]>>(
    PRINTED_LABELS_STATE,
    () => ({}),
  );
}

function wasReplaced(label: string): boolean {
  const replaced = document.documentElement.getAttribute(
    REPLACED_LABELS_ATTRIBUTE,
  );
  return replaced?.split(LABEL_SEPARATOR).includes(label) ?? false;
}

/**
 * The script that prints the Mac's labels in the server's HTML before the
 * browser paints it, on a Mac the server did not know about: each text of a
 * `<kbd>`, or of an element marked `data-dms-key-hint`, that is one of the
 * page's labels. A label that stands for two keys on the page ("Ctrl" for ⌘
 * and for ⌃) keeps the server's text until its hint mounts. Undefined when the
 * page has none to replace, so read it once the page is rendered. It is source
 * text rather than a serialized function, which a bundler could fill with
 * helpers the page does not have.
 *
 * @internal
 */
export function useKeyboardPrePaintScript(): () => string | undefined {
  const labels = usePrintedLabels();
  return () => {
    const pairs = Object.entries(labels.value).flatMap(([printed, mac]) =>
      mac.length === 1 && mac[0] !== printed ? [[printed, mac[0]]] : [],
    );
    if (pairs.length === 0) return undefined;
    return `(() => {
  if (!${APPLE_PLATFORM_PATTERN}.test(navigator.userAgentData?.platform || navigator.platform || navigator.userAgent)) return;
  const labels = new Map(${JSON.stringify(pairs)});
  document.documentElement.setAttribute(${JSON.stringify(REPLACED_LABELS_ATTRIBUTE)}, [...labels.keys()].join(${JSON.stringify(LABEL_SEPARATOR)}));
  const print = (node) => {
    if (node.nodeType !== Node.TEXT_NODE || !labels.has(node.data)) return;
    if (node.parentElement?.closest("kbd, [data-dms-key-hint]")) node.data = labels.get(node.data);
  };
  const observer = new MutationObserver((records) => {
    for (const { target, addedNodes } of records) [target, ...addedNodes].forEach(print);
  });
  observer.observe(document, { characterData: true, childList: true, subtree: true });
  document.addEventListener("DOMContentLoaded", () => observer.disconnect(), { once: true });
})();`;
  };
}

/**
 * The keyboard platform every hint renders with, shared by all callers.
 *
 * The server renders the cookie's platform and hands it to the browser with
 * the page. A component the browser creates while it hydrates that page
 * (`isDmsHydrating()`) renders it too, until its own `onMounted`: the first
 * hint to mount corrects the cookie, and a hint hydrating after it (an async
 * component) must still draw what the server drew. Once mounted, the browser
 * detects its platform and, if the cookie was wrong or missing, corrects it,
 * which re-renders the hints in place and lets the next server render get
 * them right. Only labels follow it: the key bindings themselves stay with
 * `defineShortcuts`.
 *
 * `printOn` gives the platform one label is printed on, which its hint
 * hydrates with: the Mac once `useKeyboardPrePaintScript` replaced that label.
 */
function useRenderedPlatform() {
  const stored: Ref<KeyboardPlatform> = useDmsCookie<KeyboardPlatform>(
    KEYBOARD_PLATFORM_COOKIE,
    {
      default: () => DEFAULT_KEYBOARD_PLATFORM,
      maxAge: KEYBOARD_PLATFORM_COOKIE_MAX_AGE,
    },
  );
  const rendered = useDmsState<KeyboardPlatform>(
    RENDERED_KEYBOARD_PLATFORM_STATE,
    () => normalizePlatform(stored.value),
    { transfer: true },
  );
  const inComponent = getCurrentInstance() !== null;
  const hydrating = shallowRef(inComponent && isDmsHydrating());
  if (inComponent) {
    onMounted(() => {
      hydrating.value = false;
      const detected = detectKeyboardPlatform(window.navigator);
      if (stored.value !== detected) stored.value = detected;
    });
  }
  const platform = computed(() =>
    normalizePlatform(hydrating.value ? rendered.value : stored.value),
  );
  const labels = usePrintedLabels();
  const printOn = (
    label: (platform: KeyboardPlatform) => string,
  ): KeyboardPlatform => {
    if (import.meta.env.SSR) {
      const macLabels = (labels.value[label(platform.value)] ??= []);
      const macLabel = label("mac");
      if (!macLabels.includes(macLabel)) macLabels.push(macLabel);
      return platform.value;
    }
    return hydrating.value && wasReplaced(label(rendered.value))
      ? "mac"
      : platform.value;
  };
  return { platform, printOn };
}

/**
 * The platform the Nuxt UI hint in its setup (`<UKbd value="meta">`) prints
 * its key on: what `provideDmsKbdPlatform` calls for each of them.
 *
 * @internal
 */
export function useKbdPlatform(): Readonly<Ref<KeyboardPlatform>> {
  const { platform, printOn } = useRenderedPlatform();
  const key = getCurrentInstance()?.props.value;
  if (!isString(key)) return platform;
  return computed(() => printOn((on) => keyboardKeyLabel(key, on)));
}

/**
 * The keyboard platform every hint renders with, and the labels to print. The
 * server prints the platform of the browser's last visit. On a Mac's first
 * one, a script in the page's head replaces the labels before the first paint,
 * in a `<kbd>` (`<UKbd>`) or an element marked `data-dms-key-hint`: print a
 * label there.
 */
export function useKeyboardPlatform() {
  const { platform, printOn } = useRenderedPlatform();
  const print = (label: (platform: KeyboardPlatform) => string): string =>
    label(printOn(label));
  return {
    platform,
    isMac: computed(() => platform.value === "mac"),
    /** A key's label, e.g. `keyLabel("meta")` → "⌘" or "Ctrl". */
    keyLabel: (key: string) => print((on) => keyboardKeyLabel(key, on)),
    /** A combination as one hint, e.g. `["meta", "k"]` → "⌘K" or "Ctrl K". */
    formatShortcut: (keys: readonly string[]) =>
      print((on) => formatKeyboardShortcut(keys, on)),
  };
}
