// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { computed, effectScope, ref } from "vue";
import { useLogout } from "../layers/dms-core/app/composables/auth/useLogout";
import { useMultiAccount } from "../layers/dms-core/app/composables/auth/useMultiAccount";

const navigateDms = vi.fn(async () => {});
const fetchApi = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.setItem(
    "antelopejs-accounts",
    JSON.stringify([
      {
        accountId: "account-me",
        userId: "user-me",
        email: "me@example.com",
        name: "Me",
        lastUsed: "2026-01-01T00:00:00.000Z",
      },
    ]),
  );
  const app = {};
  const user = ref<object | null>({ _id: "user-me" });
  vi.stubGlobal("useDmsApp", () => app);
  vi.stubGlobal("effectScope", effectScope);
  vi.stubGlobal("computed", computed);
  vi.stubGlobal("useDmsState", <T>(_: string, init: () => T) => ref(init()));
  vi.stubGlobal("useApiErrorPresenter", () => ({}));
  vi.stubGlobal("useDmsUserSession", () => ({
    user,
    session: ref({ accountId: "account-me" }),
    clear: async () => {
      user.value = null;
    },
  }));
  vi.stubGlobal("useMultiAccount", useMultiAccount);
  vi.stubGlobal("navigateDms", navigateDms);
  vi.stubGlobal("$fetch", fetchApi);
});
afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

it("control: leaves for the sign-in page", async () => {
  fetchApi.mockResolvedValue({ success: true });
  await useLogout().logout();
  expect(navigateDms).toHaveBeenCalledWith("/auth");
});

it("leaves the page once the session is over, even when forgetting the stored account fails", async () => {
  fetchApi.mockRejectedValue(new TypeError("Failed to fetch"));
  await useLogout()
    .logout()
    .catch(() => undefined);
  expect(fetchApi).toHaveBeenCalledWith(
    "/auth/remove-account",
    expect.anything(),
  );
  expect(navigateDms).toHaveBeenCalledTimes(1);
});
