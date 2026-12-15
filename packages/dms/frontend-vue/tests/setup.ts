import { beforeEach, vi } from "vitest";
import { installApiErrorRuntime } from "./helpers/api-error-runtime";
import { resolveDmsComponent } from "../layers/dms-ui/app/composables/resolveDmsComponent";

beforeEach(() => {
  vi.stubGlobal("resolveDmsComponent", resolveDmsComponent);
  vi.stubGlobal("useToast", () => ({
    add: vi.fn(() => ({ id: crypto.randomUUID() })),
    update: vi.fn(),
    remove: vi.fn(),
  }));
  installApiErrorRuntime();
  if (!("useDmsAppConfig" in globalThis))
    vi.stubGlobal("useDmsAppConfig", () => ({}));
  if (!("useDmsRoute" in globalThis))
    vi.stubGlobal("useDmsRoute", () => ({ path: "/" }));
});
