import { ref } from "vue";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useUserLanguage } from "../layers/dms-layout/app/composables/profile/useUserLanguage";

const ADA = { name: "Ada", email: "ada@example.com", language: "en" };
const STORED = {
  user: { ...ADA, language: "fr" },
  session: { accountId: "a1", updatedAt: 2 },
};

function stubComposables(authFetch = vi.fn(async () => STORED)) {
  const harness = {
    setLocale: vi.fn(async () => {}),
    authFetch,
    user: ref(ADA),
    session: ref({ accountId: "a1", updatedAt: 1 }),
  };
  vi.stubGlobal("useDmsApp", () => ({
    $i18n: { setLocale: harness.setLocale },
  }));
  vi.stubGlobal("useAuthFetch", () => ({ $authFetch: harness.authFetch }));
  vi.stubGlobal("useDmsUserSession", () => ({
    user: harness.user,
    session: harness.session,
  }));
  return harness;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("useUserLanguage", () => {
  it("applies the language, saves it alone in one request, and takes the session that request answers (fails when a second request, which leaving the page cancels, is needed)", async () => {
    const harness = stubComposables();

    await useUserLanguage().changeLanguage("fr");

    expect(harness.setLocale).toHaveBeenCalledWith("fr");
    expect(harness.authFetch.mock.calls).toEqual([
      ["/api/_auth/language", { method: "POST", body: { language: "fr" } }],
    ]);
    expect(harness.user.value).toEqual(STORED.user);
    expect(harness.session.value).toEqual(STORED.session);
  });

  it("keeps the applied language and the session when saving it fails", async () => {
    const harness = stubComposables(
      vi.fn(async () => {
        throw new Error("offline");
      }),
    );

    await expect(useUserLanguage().changeLanguage("fr")).resolves.toBe(
      undefined,
    );
    expect(harness.setLocale).toHaveBeenCalledWith("fr");
    expect(harness.user.value).toEqual(ADA);
  });
});
