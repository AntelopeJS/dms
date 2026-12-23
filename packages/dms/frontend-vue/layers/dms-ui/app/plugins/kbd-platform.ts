import {
  useKbdPlatform,
  useKeyboardPrePaintScript,
} from "../composables/global/keyboardPlatform";

const PRE_PAINT_SCRIPT_ID = "dms-keyboard-platform";

/**
 * Nuxt UI's key hints (`<UKbd value="meta">`, the `kbds` of its menus, the
 * dashboard search button) print `meta`, `ctrl` and `alt` for the keyboard
 * platform the dashboard's own hints use: the cookie's, read in each hint's
 * setup, so a hint hydrating the server's page keeps the platform the server
 * printed until it is mounted (`useKeyboardPlatform`). Without it they print
 * a blank on the server and fill it in once mounted.
 *
 * On the server it also adds the script that prints a Mac's labels before the
 * first paint of a page rendered without the cookie.
 */
export default defineDmsPlugin(({ vueApp }) => {
  provideDmsKbdPlatform(vueApp, useKbdPlatform);
  if (!import.meta.env.SSR) return;
  const prePaintScript = useKeyboardPrePaintScript();
  useHead(() => {
    const innerHTML = prePaintScript();
    return {
      script: innerHTML ? [{ id: PRE_PAINT_SCRIPT_ID, innerHTML }] : [],
    };
  });
});
