import { ref } from "vue";
import { vi } from "vitest";
import { HttpMethod } from "../../layers/dms-core/app/types/http";
import { Color } from "../../layers/dms-core/app/types/color";
import { interpolateUrl } from "../../layers/dms-core/app/utils/url-interpolation";
import { normalizeActionConfig } from "../../layers/dms-core/app/utils/row-action-rule-evaluator";
import { useEventedAction } from "../../layers/dms-core/app/composables/useEventedAction";

export interface RowActionGlobals {
  useModal?: () => object;
  useDrawer?: () => object;
  navigateDms?: () => Promise<void> | void;
  useDmsRoute?: () => { query: Record<string, string> };
  useComponentEvent?: () => object;
  getPluginI18n?: () => { i18n: { t: (key: string) => string } };
}

/** Stubs the auto-imported globals `useTableRowActions` reads, with caller overrides. */
export function stubRowActions(overrides?: RowActionGlobals): void {
  const globals = {
    HttpMethod,
    Color,
    useToast: () => ({ add: vi.fn() }),
    useApiErrorPresenter: () => ({ presentError: vi.fn() }),
    useI18n: () => ({
      t: (key: string) => key,
      locale: ref("en"),
    }),
    useConfirm: () => ({ confirm: vi.fn() }),
    useAuthFetch: () => ({ $authFetch: vi.fn() }),
    useTranslation: () => ({
      processI18n: (value: string) => value,
    }),
    useModal: () => ({ open: vi.fn() }),
    useDrawer: () => ({ open: vi.fn() }),
    useExportJob: () => ({ runJob: vi.fn() }),
    interpolateUrl,
    navigateDms: vi.fn(),
    resolveDmsComponent: vi.fn(),
    useDmsRoute: () => ({ query: {} }),
    useComponentEvent: () => ({ sendComponentEvent: vi.fn() }),
    useEventedAction,
    normalizeActionConfig,
    ...overrides,
  };
  for (const [name, value] of Object.entries(globals)) {
    vi.stubGlobal(name, value);
  }
}
