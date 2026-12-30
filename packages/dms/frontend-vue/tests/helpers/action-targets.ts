import { vi } from "vitest";
import { createApp, defineComponent, h, type App } from "vue";
import { interpolateUrl } from "../../layers/dms-core/app/utils/url-interpolation";
import { useActionTargets } from "../../layers/dms-ui/app/entries/composables/actions/useActionTargets";
import { defined } from "./defined";

let app: App | undefined;

/** Stubs the default runtime globals read by `useActionTargets`. */
export function stubActionTargetsRuntime(): void {
  const runtime = {
    Color: { success: "success" },
    HttpMethod: { post: "POST" },
    interpolateUrl,
    useToast: () => ({ add: vi.fn() }),
    useTranslation: () => ({ processI18n: String, processApiMessage: String }),
    useI18n: () => ({ t: String }),
    useModal: () => ({ open: vi.fn() }),
    useDrawer: () => ({ open: vi.fn() }),
    useExportJob: () => ({ runJob: vi.fn() }),
    useConfirm: () => ({ confirm: vi.fn(async () => true) }),
    useAuthFetch: () => ({
      $authFetch: Object.assign(vi.fn(), { raw: vi.fn() }),
    }),
    useDmsRoute: () => ({ path: "/", query: {} }),
    findPageRoute: () => undefined,
  };
  for (const [name, value] of Object.entries(runtime)) {
    vi.stubGlobal(name, value);
  }
}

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
