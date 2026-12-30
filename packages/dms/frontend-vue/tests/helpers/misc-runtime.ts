import { vi } from "vitest";
import { computed, reactive, ref, type Component } from "vue";
import { useRealDataEngine } from "../fixtures/dataEngine";
import { Color } from "../../layers/dms-core/app/types/color";
import { HttpMethod } from "../../layers/dms-core/app/types/http";
import { interpolateUrl } from "../../layers/dms-core/app/utils/url-interpolation";
import { useConfirm } from "../../layers/dms-ui/app/composables/confirm/useConfirm";
import type { ConfirmOptions } from "../../layers/dms-ui/app/composables/confirm/types";
import { useModal } from "../../layers/dms-ui/app/composables/containers/useModal";
import { useDrawer } from "../../layers/dms-ui/app/composables/containers/useDrawer";
import { useExportJob } from "../../layers/dms-ui/app/composables/useExportJob";

export function stubMiscActions() {
  useRealDataEngine();
  vi.stubGlobal("Color", Color);
  vi.stubGlobal("HttpMethod", HttpMethod);
  vi.stubGlobal("interpolateUrl", interpolateUrl);
  vi.stubGlobal("useToast", () => ({ add: vi.fn(() => ({ id: "failure" })) }));
  vi.stubGlobal("useModal", useModal);
  vi.stubGlobal("useDrawer", useDrawer);
  vi.stubGlobal("useExportJob", useExportJob);
  vi.stubGlobal("useConfirm", useConfirm);
  vi.stubGlobal("useOverlay", () => ({
    create: (_component: Component, { props }: { props: ConfirmOptions }) => ({
      open: async () => {
        await props.onConfirm?.({});
        return true;
      },
    }),
  }));
}

/** Stubs the runtime globals shared by page header-action outlet tests. */
export function stubPageHeaderActionsRuntime(): void {
  stubMiscActions();
  vi.stubGlobal("useAuthFetch", () => ({ $authFetch: vi.fn() }));
  vi.stubGlobal("computed", computed);
  vi.stubGlobal("useTranslation", () => ({
    processApiMessage: (value: string) => value,
    processI18n: (value: string) => value,
  }));
  vi.stubGlobal("useI18n", () => ({ t: (key: string) => key }));
  vi.stubGlobal("useDmsRoute", () => reactive({ path: "/page", query: {} }));
  vi.stubGlobal("useDmsRouter", () => ({ replace: vi.fn() }));
  vi.stubGlobal("useSiteLayout", () => ({
    quickActions: ref(null),
    findMatchingRoute: () => null,
  }));
}
