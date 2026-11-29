import { getCurrentInstance, onMounted, shallowRef, type Ref } from "vue";

/**
 * Whether the component's handlers are live in the browser.
 *
 * A server-rendered form is live HTML before the browser hydrates it: a
 * submit in that window (a slow device, a script still loading) is a native
 * POST of the page URL, which no server answers with the page. A submit
 * button bound to this stays `disabled` in the server's HTML and in the
 * render that hydrates it, which must match, and comes alive on mount: the
 * implicit submission of the Enter key follows the default button, so it
 * waits too. A page the browser creates outside a hydration (a client
 * navigation) has no server HTML to match and starts live, as does a call
 * outside a component.
 */
export function useHydrated(): Readonly<Ref<boolean>> {
  const inComponent = getCurrentInstance() !== null;
  const hydrated = shallowRef(
    !inComponent || (!import.meta.env.SSR && !isDmsHydrating()),
  );
  if (!hydrated.value) {
    onMounted(() => {
      hydrated.value = true;
    });
  }
  return hydrated;
}
