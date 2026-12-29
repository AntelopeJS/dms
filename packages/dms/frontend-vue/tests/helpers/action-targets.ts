import { createApp, defineComponent, h, type App } from "vue";
import { useActionTargets } from "../../layers/dms-ui/app/entries/composables/actions/useActionTargets";
import { defined } from "./defined";

let app: App | undefined;

/** Mounts a minimal component hosting `useActionTargets(options)`. */
export function mountActionTargets(
  options: Parameters<typeof useActionTargets>[0],
  tag = "div",
  host: Element = document.createElement("div"),
): ReturnType<typeof useActionTargets> {
  let targets: ReturnType<typeof useActionTargets> | undefined;
  app = createApp(
    defineComponent({
      setup() {
        targets = useActionTargets(options);
        return () => h(tag);
      },
    }),
  );
  app.mount(host);
  return defined(targets);
}

/** Unmounts the host mounted by {@link mountActionTargets}. */
export function unmountActionTargets(): void {
  app?.unmount();
  app = undefined;
}
