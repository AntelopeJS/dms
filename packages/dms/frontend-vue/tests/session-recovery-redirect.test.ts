import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { computed, ref } from "vue";
import { useSessionRecovery } from "../layers/dms-core/app/composables/auth/useSessionRecovery";

const navigateDms = vi.fn(async () => {});

function recoveryAt(path: string) {
  vi.stubGlobal("useDmsApp", () => ({
    runWithContext: <R>(run: () => R) => run(),
  }));
  vi.stubGlobal("useDmsUserSession", () => ({
    loggedIn: computed(() => false),
    fetch: vi.fn(),
  }));
  vi.stubGlobal("useDmsRouter", () => ({
    currentRoute: ref({ path, fullPath: path }),
  }));
  vi.stubGlobal("navigateDms", navigateDms);
  return useSessionRecovery();
}

beforeEach(() => vi.clearAllMocks());
afterEach(() => vi.unstubAllGlobals());

it.each(["/auth", "/auth/accounts"])(
  "control: stays on the sign-in page %s",
  async (path) => {
    await recoveryAt(path).redirectToAuth();
    expect(navigateDms).not.toHaveBeenCalled();
  },
);

it.each(["/orders", "/authors", "/authorizations/pending"])(
  "sends a signed-out user of %s to sign in",
  async (path) => {
    await recoveryAt(path).redirectToAuth();
    expect(navigateDms).toHaveBeenCalledWith({
      path: "/auth",
      query: { redirect: path },
    });
  },
);
