// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useSecurityOverview } from "../layers/dms-layout/app/entries/composables/settings/security/useSecurityOverview";
import { mountInBrowser, stubApiData } from "./helpers/api-data-runtime";
import { installAuthSettingsRuntime } from "./helpers/auth-settings-runtime";

beforeEach(() => installAuthSettingsRuntime());
afterEach(() => vi.unstubAllGlobals());

it("shows the state after the last change when a read of an earlier one is still running", async () => {
  let activeSessions = 3;
  let answer = Promise.resolve(undefined);
  stubApiData(async () => {
    const read = { activeSessions, attention: [] };
    await answer;
    return read;
  });
  let refresh = async () => {};
  const { app, container } = mountInBrowser({
    setup() {
      const security = useSecurityOverview();
      refresh = security.refresh;
      return () => security.overview.value?.activeSessions;
    },
  });
  await vi.waitFor(() => expect(container.textContent).toBe("3"));

  const { promise, resolve } = Promise.withResolvers<undefined>();
  answer = promise;
  activeSessions = 2;
  const first = refresh();
  activeSessions = 1;
  const second = refresh();
  resolve(undefined);
  await Promise.all([first, second]);
  await vi.waitFor(() => expect(container.textContent).toBe("1"));
  app.unmount();
});
