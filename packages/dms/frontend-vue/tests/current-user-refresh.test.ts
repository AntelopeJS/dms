import { ref } from "vue";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useCurrentUser } from "../layers/dms-core/app/composables/auth/useCurrentUser";

const RENAMED = {
  user: { _id: "u1", name: "Ada Lovelace" },
  session: { accountId: "a1", updatedAt: 2 },
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("useCurrentUser().refresh", () => {
  it("shows the user and session the server read again, and renews no token (fails when a page left during a refresh after a save signs the user out)", async () => {
    const user = ref({ _id: "u1", name: "Ada" });
    const session = ref({ accountId: "a1", updatedAt: 1 });
    const renew = vi.fn();
    const syncActiveAccount = vi.fn(() => user.value.name);
    const request = vi.fn(async () => RENAMED);
    vi.stubGlobal("$fetch", request);
    vi.stubGlobal("useDmsUserSession", () => ({ user, session, fetch: renew }));
    vi.stubGlobal("useMultiAccount", () => ({ syncActiveAccount }));

    await useCurrentUser().refresh();

    expect(request.mock.calls).toEqual([
      ["/api/_auth/user", { method: "POST" }],
    ]);
    expect(renew).not.toHaveBeenCalled();
    expect(user.value).toEqual(RENAMED.user);
    expect(session.value).toEqual(RENAMED.session);
    expect(syncActiveAccount).toHaveReturnedWith("Ada Lovelace");
  });
});
