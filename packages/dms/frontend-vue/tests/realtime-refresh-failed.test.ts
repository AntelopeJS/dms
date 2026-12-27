import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { computed, nextTick, ref, watch } from "vue";
import { useSessionRecovery } from "../layers/dms-core/app/composables/auth/useSessionRecovery";
import type { UserRealtimeApi } from "../layers/dms-core/app/composables/realtime/useUserRealtime";
import { createFakeBrowser } from "./fixtures/fakeBrowser";
import {
  BASE_URL,
  createRealtimeServer,
  type FakeRealtimeServer,
  installRealtimeFetch,
} from "./fixtures/realtimeServer";

const settle = async (): Promise<void> => {
  for (let round = 0; round < 5; round += 1) {
    await vi.advanceTimersByTimeAsync(0);
    await nextTick();
  }
};
const realFetch = globalThis.fetch;
const navigateDms = vi.fn(async () => {});
let user = ref<{ _id: string } | null>(null);
let server: FakeRealtimeServer;
/** `useDmsUserSession().fetch()`, as the renderer's errors.ts: rejects when `POST /api/_auth/session` fails. */
const readSession = vi.fn<() => Promise<void>>();

const loadApi = async (): Promise<UserRealtimeApi> => {
  const module =
    await import("../layers/dms-core/app/composables/realtime/useUserRealtime");
  return module.useUserRealtime();
};

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  vi.stubEnv("SSR", false);
  vi.stubGlobal("ref", ref);
  vi.stubGlobal("watch", watch);
  vi.stubGlobal("useDmsState", <S>(_k: string, init: () => S) => ref(init()));
  vi.stubGlobal("useDmsRuntimeConfig", () => ({
    public: { dms: { baseURL: BASE_URL } },
  }));
  const sessionUser = ref<{ _id: string } | null>({ _id: "user-1" });
  user = sessionUser;
  vi.stubGlobal("useDmsUserSession", () => ({
    loggedIn: computed(() => sessionUser.value !== null),
    user: sessionUser,
    session: ref({ accountId: "a", activeTenantId: "t" }),
    fetch: readSession,
  }));
  const app = { runWithContext: <R>(run: () => R) => run() };
  vi.stubGlobal("useDmsApp", () => app);
  vi.stubGlobal("useDmsRouter", () => ({
    currentRoute: ref({ path: "/orders", fullPath: "/orders?tab=open" }),
  }));
  vi.stubGlobal("navigateDms", navigateDms);
  vi.stubGlobal("useSessionRecovery", useSessionRecovery);
  createFakeBrowser().openTab().activate();
  server = createRealtimeServer();
  installRealtimeFetch(server);
});

afterEach(async () => {
  user.value = null;
  await settle();
  globalThis.fetch = realFetch;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

/** The access token expired, so the stream reconnects into a 401. */
const reconnectWithExpiredToken = async () => {
  const api = await loadApi();
  await settle();
  expect(api.sessionId.value).toBe("session-1");
  server.refusal = { status: 401, retryAfterSeconds: 0 };
  server.lastConnection().end();
  await settle();
  await vi.advanceTimersByTimeAsync(500);
  await settle();
  await vi.advanceTimersByTimeAsync(600_000);
  await settle();
  expect(readSession).toHaveBeenCalledTimes(1);
  return api;
};

it("control: reconnects once the session was renewed", async () => {
  readSession.mockResolvedValue(undefined);
  const api = await reconnectWithExpiredToken();
  expect(api.sessionId.value).toBe("session-2");
  expect(navigateDms).not.toHaveBeenCalled();
});

it("keeps a signed-in user on the page when the renewal request itself fails", async () => {
  readSession.mockRejectedValueOnce(new TypeError("Failed to fetch"));
  readSession.mockResolvedValue(undefined);
  await reconnectWithExpiredToken();
  expect(user.value).not.toBeNull();
  expect(navigateDms).not.toHaveBeenCalled();
});

it("reconnects after the renewal request failed once", async () => {
  readSession.mockRejectedValueOnce(new TypeError("Failed to fetch"));
  readSession.mockResolvedValue(undefined);
  const api = await reconnectWithExpiredToken();
  expect(api.sessionId.value).toBe("session-2");
});
