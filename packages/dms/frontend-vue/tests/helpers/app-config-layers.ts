import { defu } from "defu";
import { reactive } from "vue";
import { vi } from "vitest";
import dmsAppConfig from "../../layers/dms-layout/app/app.config";

/** Stubs `useDmsAppConfig` with `layers` merged over the DMS defaults. */
export function stubAppConfigFromLayers(...layers: object[]): void {
  const merged = reactive(
    defu(
      {},
      ...[...layers, dmsAppConfig].map((layer) => structuredClone(layer)),
    ),
  );
  vi.stubGlobal("useDmsAppConfig", () => merged);
}
