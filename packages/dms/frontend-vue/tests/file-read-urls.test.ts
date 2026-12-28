// @vitest-environment jsdom
/**
 * Stored files' read URLs through the runtime's real async data: a key
 * resolved in a component's setup is read with the page (the server waits for
 * it and hands it over), every component showing a file shares its read, and
 * in the browser the URL is read again before it expires and a failure that
 * may heal is retried.
 *
 * @packageDocumentation
 */
import {
  computed,
  defineComponent,
  effectScope,
  h,
  inject,
  nextTick,
  onScopeDispose,
  ref,
  shallowReactive,
  watch,
  type App,
} from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  browserRuntime,
  engine,
  hydrate,
  mountInBrowser,
  serverRender,
  stubApiData,
} from "./helpers/api-data-runtime";
import { useFileReadUrls } from "../layers/dms-ui/app/composables/useFileReadUrls";
import { FORM_CONTENT_LANGUAGE_KEY } from "../layers/dms-ui/app/composables/form/types/content-language";
import { detach } from "../layers/dms-ui/app/entries/composables/detach";
import { useFileMetadata } from "../layers/dms-ui/app/entries/composables/files/useFileMetadata";
import { FIXTURE_DATA_KEY } from "../layers/dms-ui/app/entries/utils/previewFixturesOnly";
import { defined } from "./helpers/defined";

const RESOURCE_KEY = "localized/private.png";
const START_TIME = new Date("2026-09-14T12:00:00Z");
const URL_TTL_MS = 60000;

const authFetch = vi.fn();
const mounted: App[] = [];

/** An avatar as the identity cell draws it: resolved from an immediate watcher. */
const Avatar = defineComponent({
  props: { fileKey: { type: String, required: true } },
  setup(props) {
    const { getUrl, resolve } = useFileReadUrls();
    watch(
      () => props.fileKey,
      (key) => detach(resolve(key)),
      { immediate: true },
    );
    return () => h("img", { src: getUrl(props.fileKey) ?? "" });
  },
});

const metadataCalls = () =>
  authFetch.mock.calls.filter(([url]) => url === "/api/files/metadata");

beforeEach(() => {
  vi.stubEnv("SSR", false);
  vi.stubGlobal("CONTENT_LANGUAGE_HEADER", "x-content-language");
  vi.stubGlobal("computed", computed);
  vi.stubGlobal("watch", watch);
  vi.stubGlobal("onScopeDispose", onScopeDispose);
  vi.stubGlobal("shallowReactive", shallowReactive);
  vi.stubGlobal("inject", inject);
  stubApiData(authFetch);
});

afterEach(() => {
  mounted.splice(0).forEach((app) => app.unmount());
  vi.unstubAllEnvs();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

describe("file read URLs in a server render", () => {
  it("renders the URL a setup resolves, and the browser hydrates without asking again", async () => {
    authFetch.mockResolvedValue({
      url: "https://example.test/avatar",
      expiresAt: Date.now() + URL_TTL_MS,
    });
    const Row = defineComponent({
      setup: () => () =>
        h("div", [
          h(Avatar, { fileKey: RESOURCE_KEY }),
          h(Avatar, { fileKey: RESOURCE_KEY }),
        ]),
    });

    vi.stubEnv("SSR", true);
    const { html, payload } = await serverRender(Row);
    vi.stubEnv("SSR", false);
    expect(html).toBe(
      '<div><img src="https://example.test/avatar"><img src="https://example.test/avatar"></div>',
    );

    expect(metadataCalls()).toHaveLength(1);

    authFetch.mockClear();
    const { app, container } = hydrate(Row, html, payload);
    mounted.push(app);
    await nextTick();
    await new Promise((done) => setTimeout(done, 0));
    expect(authFetch).not.toHaveBeenCalled();
    expect(container.innerHTML).toBe(html);
  });

  it("reads a link that expired since the page was drawn again at once (fails when a page drawn from old HTML shows no file for 5 seconds)", async () => {
    const answer = () => ({
      url: `https://example.test/read-${metadataCalls().length}`,
      expiresAt: Date.now() + URL_TTL_MS,
      expiresIn: URL_TTL_MS,
    });
    authFetch.mockImplementation(() => Promise.resolve(answer()));
    const Page = () => h(Avatar, { fileKey: RESOURCE_KEY });
    vi.stubEnv("SSR", true);
    const { html, payload } = await serverRender(Page);
    vi.stubEnv("SSR", false);

    vi.useFakeTimers();
    vi.setSystemTime(Date.now() + URL_TTL_MS * 2);
    const { app, container } = hydrate(Page, html, payload);
    mounted.push(app);
    await vi.advanceTimersByTimeAsync(100);
    expect(container.innerHTML).toBe('<img src="https://example.test/read-2">');
    await vi.advanceTimersByTimeAsync(10_000);
    expect(metadataCalls()).toHaveLength(2);
  });
});

describe("file read URLs in the browser", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(START_TIME);
    browserRuntime();
  });
  registerFileUrlRefreshTests();
  registerPageRefreshTests();
  registerDeferredFileUrlTests();

  it("leaves the server alone when the browser's clock is ahead of every expiry (fails when an expired answer is read again at once)", async () => {
    authFetch.mockImplementation(
      () =>
        new Promise((resolve) => {
          setTimeout(
            () =>
              resolve({
                url: "https://example.test/file",
                expiresAt: START_TIME.getTime() - URL_TTL_MS,
              }),
            50,
          );
        }),
    );
    const scope = effectScope();
    const urls = defined(scope.run(() => useFileReadUrls()));
    detach(urls.resolve(RESOURCE_KEY));
    await vi.advanceTimersByTimeAsync(10000);
    expect(authFetch.mock.calls.length).toBeLessThanOrEqual(3);
    scope.stop();
  });

  it.each([
    { name: "two minutes ahead of", skew: 120_000 },
    { name: "two minutes behind", skew: -120_000 },
  ])(
    "shows a private file when the browser's clock is $name the server's, and renews its link before it expires (fails when the server's expiry is read on the browser's clock)",
    async ({ skew }) => {
      authFetch.mockImplementation(() =>
        Promise.resolve({
          url: `https://example.test/read-${metadataCalls().length}`,
          expiresAt: Date.now() - skew + URL_TTL_MS,
          expiresIn: URL_TTL_MS,
        }),
      );
      const scope = effectScope();
      const urls = defined(scope.run(() => useFileReadUrls()));
      await urls.resolve(RESOURCE_KEY);
      expect(urls.getUrl(RESOURCE_KEY)).toBe("https://example.test/read-1");

      await vi.advanceTimersByTimeAsync(URL_TTL_MS - 5001);
      expect(metadataCalls()).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(urls.getUrl(RESOURCE_KEY)).toBe("https://example.test/read-2");
      scope.stop();
    },
  );
});

function registerFileUrlRefreshTests() {
  it("preserves expiry and refreshes a visible URL before it expires", async () => {
    authFetch
      .mockResolvedValueOnce({
        url: "https://example.test/first",
        expiresAt: Date.now() + URL_TTL_MS,
      })
      .mockResolvedValueOnce({
        url: "https://example.test/refreshed",
        expiresAt: Date.now() + URL_TTL_MS * 2,
      });

    const scope = effectScope();
    const urls = defined(scope.run(() => useFileReadUrls()));
    await urls.resolve(RESOURCE_KEY);
    expect(urls.getUrl(RESOURCE_KEY)).toBe("https://example.test/first");

    await vi.advanceTimersByTimeAsync(URL_TTL_MS - 5000);
    expect(urls.getUrl(RESOURCE_KEY)).toBe("https://example.test/refreshed");
    expect(authFetch).toHaveBeenCalledTimes(2);
    scope.stop();
  });

  it("retries a transient refresh failure without exposing an expired URL", async () => {
    authFetch
      .mockResolvedValueOnce({
        url: "https://example.test/first",
        expiresAt: Date.now() + URL_TTL_MS,
      })
      .mockRejectedValueOnce(new Error("temporary"))
      .mockResolvedValueOnce({
        url: "https://example.test/recovered",
        expiresAt: Date.now() + URL_TTL_MS,
      });

    const scope = effectScope();
    const urls = defined(scope.run(() => useFileReadUrls()));
    await urls.resolve(RESOURCE_KEY);
    await vi.advanceTimersByTimeAsync(URL_TTL_MS - 5000);
    expect(urls.getUrl(RESOURCE_KEY)).toBe("https://example.test/first");
    await vi.advanceTimersByTimeAsync(2500);
    expect(urls.getUrl(RESOURCE_KEY)).toBe("https://example.test/recovered");
    scope.stop();
  });

  it("uses the full localized form language for metadata authorization", async () => {
    authFetch.mockResolvedValue({ url: "https://example.test/file" });
    const lookups: Array<Promise<void>> = [];
    const Field = defineComponent({
      setup() {
        const { getUrl, resolve } = useFileReadUrls("private");
        lookups.push(resolve(RESOURCE_KEY));
        return () => h("img", { src: getUrl(RESOURCE_KEY) ?? "" });
      },
    });
    const { app } = mountInBrowser(Field, (application) =>
      application.provide(FORM_CONTENT_LANGUAGE_KEY, "*"),
    );
    mounted.push(app);
    await vi.advanceTimersByTimeAsync(0);
    const anyAbortSignal: unknown = expect.any(AbortSignal);
    expect(authFetch).toHaveBeenCalledWith("/api/files/metadata", {
      query: { resourceKey: RESOURCE_KEY, storage: "private" },
      headers: { "x-content-language": "*" },
      signal: anyAbortSignal,
    });
    await Promise.all(lookups);
  });

  it("reads nothing for a key a mockup's fixtures name, and shows it as unavailable (fails when a fixture's file key reaches /api/files/metadata)", async () => {
    authFetch.mockResolvedValue({ url: "https://example.test/file" });
    const cells: ReturnType<typeof useFileMetadata>[] = [];
    const lookups: Array<Promise<void>> = [];
    const Cell = defineComponent({
      setup() {
        const files = useFileMetadata();
        lookups.push(files.resolve(RESOURCE_KEY));
        cells.push(files);
        return () => h("span");
      },
    });
    const { app } = mountInBrowser(Cell, (application) =>
      application.provide(FIXTURE_DATA_KEY, true),
    );
    mounted.push(app);
    await Promise.all(lookups);
    await vi.advanceTimersByTimeAsync(0);
    expect(metadataCalls()).toHaveLength(0);
    expect(cells[0]?.metadata(RESOURCE_KEY)).toBeUndefined();
    expect(cells[0]?.isUnavailable(RESOURCE_KEY)).toBe(true);
  });

  it("retries the first failed lookup while the component stays mounted", async () => {
    authFetch
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce({ url: "https://example.test/recovered" });
    const scope = effectScope();
    const urls = defined(scope.run(() => useFileReadUrls()));
    await urls.resolve(RESOURCE_KEY).catch(() => {});
    expect(urls.getUrl(RESOURCE_KEY)).toBeUndefined();
    await vi.advanceTimersByTimeAsync(5000);
    expect(urls.getUrl(RESOURCE_KEY)).toBe("https://example.test/recovered");
    scope.stop();
  });

  it("does not retry a file the server refuses", async () => {
    authFetch.mockRejectedValue(
      Object.assign(new Error("Not found"), { statusCode: 404 }),
    );
    const scope = effectScope();
    const urls = defined(scope.run(() => useFileReadUrls()));
    await urls.resolve(RESOURCE_KEY).catch(() => {});
    await vi.advanceTimersByTimeAsync(60000);
    expect(authFetch).toHaveBeenCalledTimes(1);
    expect(urls.getUrl(RESOURCE_KEY)).toBeUndefined();
    scope.stop();
  });
}

const link = (name: string) => ({
  url: `https://example.test/${name}`,
  expiresAt: Date.now() + URL_TTL_MS,
});

function registerPageRefreshTests() {
  it("keeps a link that still works through the page's refreshes, and renews it before it expires (fails when each refresh of the page signs every file on screen again)", async () => {
    authFetch.mockImplementation(() =>
      Promise.resolve(link(`read-${metadataCalls().length}`)),
    );
    const scope = effectScope();
    const urls = defined(scope.run(() => useFileReadUrls()));
    await urls.resolve(RESOURCE_KEY);

    await engine.refreshDmsPageData();
    await engine.refreshDmsPageData();
    expect(metadataCalls()).toHaveLength(1);
    expect(urls.getUrl(RESOURCE_KEY)).toBe("https://example.test/read-1");

    await vi.advanceTimersByTimeAsync(URL_TTL_MS - 5000);
    expect(metadataCalls()).toHaveLength(2);
    expect(urls.getUrl(RESOURCE_KEY)).toBe("https://example.test/read-2");
    scope.stop();
  });

  it("reads a refused file again on a page refresh (fails when no refresh of the page reads a file, which leaves it hidden once access is granted)", async () => {
    authFetch.mockRejectedValueOnce(
      Object.assign(new Error("Forbidden"), { statusCode: 403 }),
    );
    const scope = effectScope();
    const urls = defined(scope.run(() => useFileReadUrls()));
    await urls.resolve(RESOURCE_KEY).catch(() => {});
    expect(urls.getUrl(RESOURCE_KEY)).toBeUndefined();

    authFetch.mockResolvedValue(link("granted"));
    await engine.refreshDmsPageData();
    expect(urls.getUrl(RESOURCE_KEY)).toBe("https://example.test/granted");
    scope.stop();
  });

  it("reads a link that expired while the computer slept again on a page refresh (fails when only a refused file follows the page)", async () => {
    authFetch.mockResolvedValueOnce(link("before-sleep"));
    const scope = effectScope();
    const urls = defined(scope.run(() => useFileReadUrls()));
    await urls.resolve(RESOURCE_KEY);
    vi.setSystemTime(Date.now() + URL_TTL_MS * 2);
    expect(urls.getUrl(RESOURCE_KEY)).toBeUndefined();

    authFetch.mockResolvedValue(link("after-sleep"));
    await engine.refreshDmsPageData();
    expect(urls.getUrl(RESOURCE_KEY)).toBe("https://example.test/after-sleep");
    scope.stop();
  });
}

describe("file read URLs in a hidden tab", () => {
  const OTHER_KEY = "localized/other.png";
  const ROUND_TRIP_MS = 50;
  const setVisibility = (state: "visible" | "hidden") => {
    vi.spyOn(document, "visibilityState", "get").mockReturnValue(state);
    document.dispatchEvent(new Event("visibilitychange"));
  };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(START_TIME);
    browserRuntime();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("reads nothing while the tab is hidden, then each file once as it shows again (fails when a hidden tab renews its links, or a page refresh reads the ones it let expire)", async () => {
    authFetch.mockImplementation(async () => {
      const answer = link(`read-${metadataCalls().length}`);
      await new Promise((done) => setTimeout(done, ROUND_TRIP_MS));
      return answer;
    });
    const scope = effectScope();
    const urls = defined(scope.run(() => useFileReadUrls()));
    detach(urls.resolve(RESOURCE_KEY));
    detach(urls.resolve(OTHER_KEY));
    await vi.advanceTimersByTimeAsync(ROUND_TRIP_MS);

    for (const readsBefore of [2, 4]) {
      setVisibility("hidden");
      await vi.advanceTimersByTimeAsync(URL_TTL_MS * 10);
      detach(engine.refreshDmsPageData());
      await vi.advanceTimersByTimeAsync(ROUND_TRIP_MS);
      expect(metadataCalls()).toHaveLength(readsBefore);

      setVisibility("visible");
      await nextTick();
      detach(engine.refreshDmsPageData());
      await vi.advanceTimersByTimeAsync(ROUND_TRIP_MS);
      expect(metadataCalls()).toHaveLength(readsBefore + 2);
      expect(urls.getUrl(RESOURCE_KEY)).toBe(
        `https://example.test/read-${readsBefore + 1}`,
      );
    }

    setVisibility("hidden");
    await vi.advanceTimersByTimeAsync(URL_TTL_MS);
    scope.stop();
    setVisibility("visible");
    await vi.advanceTimersByTimeAsync(ROUND_TRIP_MS);
    expect(metadataCalls()).toHaveLength(6);
  });

  it("reads nothing as the tab shows again with a link that still works (fails when each return to the tab reads every file)", async () => {
    authFetch.mockImplementation(() => Promise.resolve(link("file")));
    const scope = effectScope();
    const files = defined(scope.run(() => useFileMetadata()));
    await files.resolve(RESOURCE_KEY);

    setVisibility("hidden");
    await vi.advanceTimersByTimeAsync(URL_TTL_MS / 2);
    setVisibility("visible");
    await vi.advanceTimersByTimeAsync(0);
    expect(metadataCalls()).toHaveLength(1);

    setVisibility("hidden");
    await vi.advanceTimersByTimeAsync(URL_TTL_MS);
    await files.resolve(RESOURCE_KEY, true);
    setVisibility("visible");
    await vi.advanceTimersByTimeAsync(0);
    expect(metadataCalls()).toHaveLength(2);
    scope.stop();
  });

  it("reads a refused file again on a page refresh of a hidden tab (fails when a hidden tab leaves every file out of the page's refreshes)", async () => {
    authFetch.mockRejectedValueOnce(
      Object.assign(new Error("Forbidden"), { statusCode: 403 }),
    );
    const scope = effectScope();
    const urls = defined(scope.run(() => useFileReadUrls()));
    await urls.resolve(RESOURCE_KEY).catch(() => {});

    authFetch.mockResolvedValue(link("granted"));
    setVisibility("hidden");
    await engine.refreshDmsPageData();
    expect(urls.getUrl(RESOURCE_KEY)).toBe("https://example.test/granted");
    scope.stop();
  });
});

function registerDeferredFileUrlTests() {
  it("does not restart refresh timers when an in-flight lookup finishes after disposal", async () => {
    let finish!: (answer: { url: string; expiresAt: number }) => void;
    authFetch.mockReturnValue(
      new Promise<{ url: string; expiresAt: number }>((resolve) => {
        finish = resolve;
      }),
    );
    const scope = effectScope();
    const urls = defined(scope.run(() => useFileReadUrls()));
    const pending = urls.resolve(RESOURCE_KEY);
    scope.stop();
    finish({
      url: "https://example.test/late",
      expiresAt: Date.now() + URL_TTL_MS,
    });
    await pending.catch(() => {});
    await vi.advanceTimersByTimeAsync(URL_TTL_MS * 2);
    expect(authFetch).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("reads a key resolved after the setup, as an upload's", async () => {
    authFetch.mockResolvedValue({ url: "https://example.test/uploaded" });
    const key = ref<string | null>(null);
    const Uploaded = defineComponent({
      setup() {
        const { getUrl, resolve } = useFileReadUrls();
        watch(key, (value) => value && void resolve(value));
        return () => h("img", { src: key.value ? getUrl(key.value) : "" });
      },
    });
    const { app, container } = mountInBrowser(Uploaded);
    mounted.push(app);
    key.value = "uploads/new.png";
    await vi.advanceTimersByTimeAsync(0);
    expect(container.querySelector("img")?.getAttribute("src")).toBe(
      "https://example.test/uploaded",
    );
  });
}
