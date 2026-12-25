import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { usePostLoginRedirect } from "../layers/dms-auth/app/composables/usePostLoginRedirect";
import { defined } from "./helpers/defined";

const refreshUser = vi.fn();
const refreshLayout = vi.fn();
const addCurrentAccount = vi.fn();
const setLocale = vi.fn();
const navigateTo = vi.fn();

function stubEmailValidation(mustValidateEmail: boolean) {
  vi.stubGlobal("useDmsRuntimeConfig", () => ({
    public: { dms: { mustValidateEmail } },
  }));
}

beforeEach(() => {
  vi.stubGlobal("useDmsApp", () => ({
    $i18n: { setLocale, locales: { value: [{ code: "en" }, { code: "fr" }] } },
  }));
  vi.stubGlobal("useDmsUserSession", () => ({
    fetch: refreshUser,
    user: { value: { language: "fr" } },
  }));
  vi.stubGlobal("useMultiAccount", () => ({ addCurrentAccount }));
  vi.stubGlobal("useSiteLayout", () => ({ refresh: refreshLayout }));
  vi.stubGlobal("useHomepage", () => "/");
  stubEmailValidation(false);
  vi.stubGlobal("navigateDms", navigateTo);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

describe("post-login redirect", () => {
  it("resolves the onboarding destination only after session and permissions refresh", async () => {
    const resolveDestination = vi.fn(() => {
      expect(refreshUser).toHaveBeenCalledOnce();
      expect(addCurrentAccount).toHaveBeenCalledOnce();
      expect(refreshLayout).toHaveBeenCalledOnce();
      expect(setLocale).toHaveBeenCalledWith("fr");
      return "/dashboard";
    });

    await usePostLoginRedirect(resolveDestination);

    expect(resolveDestination).toHaveBeenCalledOnce();
    expect(navigateTo).toHaveBeenCalledWith("/dashboard", {});
    expect(refreshUser.mock.invocationCallOrder[0]).toBeLessThan(
      defined(refreshLayout.mock.invocationCallOrder[0]),
    );
  });

  it.each([
    { language: "fr-CA", locale: "fr" },
    { language: "not a tag", locale: undefined },
    { language: "de", locale: undefined },
  ])(
    "shows the interface in a language it has for a stored $language",
    async ({ language, locale }) => {
      vi.stubGlobal("useDmsUserSession", () => ({
        fetch: refreshUser,
        user: { value: { language } },
      }));

      await usePostLoginRedirect("/reports");

      expect(setLocale.mock.calls).toEqual(locale ? [[locale]] : []);
      expect(navigateTo).toHaveBeenCalledWith("/reports", {});
    },
  );

  it("preserves explicit login destinations", async () => {
    await usePostLoginRedirect("/reports");
    expect(navigateTo).toHaveBeenCalledWith("/reports", {});
  });

  it("opens the destination in place of the current page when asked", async () => {
    await usePostLoginRedirect("/reports", { replace: true });
    expect(navigateTo).toHaveBeenCalledWith("/reports", { replace: true });
  });

  it("opens the email's validation, then the destination, for a user the renewed session says is not validated", async () => {
    stubEmailValidation(true);
    const session = { value: { isValidated: true } };
    vi.stubGlobal("useDmsUserSession", () => ({
      fetch: async () => {
        session.value = { isValidated: false };
      },
      user: session,
    }));
    await usePostLoginRedirect("/reports?tab=2", { replace: true });
    expect(navigateTo.mock.calls).toEqual([
      [
        { path: "/auth/validate", query: { redirect: "/reports?tab=2" } },
        { replace: true },
      ],
    ]);
  });

  it.each([
    ["the email is validated", true, true],
    ["emails are not validated here", false, false],
  ])(
    "opens the destination when %s",
    async (_, mustValidateEmail, isValidated) => {
      stubEmailValidation(mustValidateEmail);
      vi.stubGlobal("useDmsUserSession", () => ({
        fetch: refreshUser,
        user: { value: { isValidated } },
      }));
      await usePostLoginRedirect("/reports");
      expect(navigateTo.mock.calls).toEqual([["/reports", {}]]);
    },
  );

  it("falls back to the homepage when no page is accessible", async () => {
    await usePostLoginRedirect(() => undefined);
    expect(navigateTo).toHaveBeenCalledWith("/", {});
  });

  it("does not navigate when session refresh fails", async () => {
    refreshUser.mockRejectedValueOnce(new Error("Session failed"));
    await expect(usePostLoginRedirect()).rejects.toThrow("Session failed");
    expect(refreshLayout).not.toHaveBeenCalled();
    expect(navigateTo).not.toHaveBeenCalled();
  });

  it("rejects a session refresh that resolves without an authenticated user", async () => {
    vi.stubGlobal("useDmsUserSession", () => ({
      fetch: refreshUser,
      user: { value: null },
    }));
    const resolveDestination = vi.fn();
    await expect(usePostLoginRedirect(resolveDestination)).rejects.toThrow(
      "Unable to load the authenticated session",
    );
    expect(addCurrentAccount).not.toHaveBeenCalled();
    expect(refreshLayout).not.toHaveBeenCalled();
    expect(resolveDestination).not.toHaveBeenCalled();
    expect(navigateTo).not.toHaveBeenCalled();
  });

  it("propagates layout failures without resolving or opening the destination", async () => {
    refreshLayout.mockRejectedValueOnce(new Error("Layout failed"));
    const resolveDestination = vi.fn();
    await expect(usePostLoginRedirect(resolveDestination)).rejects.toThrow(
      "Layout failed",
    );
    expect(resolveDestination).not.toHaveBeenCalled();
    expect(navigateTo).not.toHaveBeenCalled();
  });
});
