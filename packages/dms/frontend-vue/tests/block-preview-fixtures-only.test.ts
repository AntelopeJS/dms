// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type App, createApp, defineComponent, h, shallowRef } from "vue";
import { useBlockPreviewEmbed } from "../layers/dms-ui/app/entries/composables/block-preview/useBlockPreviewEmbed";
import { systemFileUrl } from "../layers/dms-ui/app/entries/utils/designSystem";
import { fixturesOnlyPolicy } from "../layers/dms-ui/app/entries/utils/previewFixturesOnly";

const POLICY = 'meta[http-equiv="Content-Security-Policy"]';
/** What a block's value could name that is not the site's own API: another host, another path of this one. */
const OUTSIDE = [
  "/avatar.png",
  "/uploads/photo.png",
  "https://elsewhere.test/api/mockup/demo/pages/p/fixtures/k",
  "https://elsewhere.test/api/user/list",
];

/** The site's own API: where the real blocks of a registered page and the dashboard's shell read. */
const SITE_API = [
  "/api/dashboard/kpi/revenue",
  "/api/files/metadata?resourceKey=k",
  "/api/user/list",
  "/api/saas/workspaces/current",
  "/dms/pages/settings/workspace/billing/plans/rows?offset=0",
  "/dms/pagelayout?slug=settings",
];

let app: App | undefined;

class FakeResizeObserver {
  observe(): void {}
  disconnect(): void {}
}

/** Mounts the embed side of `/dms-preview`, and answers the policy its document then carries. */
function mountEmbed(fixturesOnly: boolean): string | undefined {
  const host = document.createElement("div");
  document.body.append(host);
  app = createApp(
    defineComponent({
      setup() {
        const root = shallowRef<HTMLElement | null>(null);
        useBlockPreviewEmbed({
          root,
          initialState: undefined,
          setLocale: () => undefined,
          fixturesOnly,
        });
        return () => h("div", { ref: root });
      },
    }),
  );
  app.mount(host);
  return (
    document.head.querySelector(POLICY)?.getAttribute("content") ?? undefined
  );
}

/** The sources the browser applies to `directive` of `policy`: its own, else `default-src`'s. */
function sourcesOf(policy: string, directive: string): string[] {
  const entries = policy.split(";").map((part) => part.trim().split(/\s+/));
  const entry =
    entries.find(([name]) => name === directive) ??
    entries.find(([name]) => name === "default-src");
  return entry ? entry.slice(1) : [];
}

/** The kinds of load a value a block draws can start, by their directive. */
const LOADS = [
  "img-src",
  "media-src",
  "font-src",
  "style-src",
  "worker-src",
  "manifest-src",
  "connect-src",
];

/** Whether a CSP source list admits `url`, as a browser matches a scheme, a host or a path prefix. */
function admits(sources: readonly string[], url: string): boolean {
  const target = new URL(url, window.location.origin);
  return sources.some((source) => {
    if (source === "*" || source === "'self'") return true;
    if (source.startsWith("'")) return false;
    if (source.endsWith(":") && !source.includes("/"))
      return target.protocol === source;
    const allowed = new URL(source);
    if (allowed.origin !== target.origin) return false;
    return allowed.pathname.endsWith("/")
      ? target.pathname.startsWith(allowed.pathname)
      : target.pathname === allowed.pathname;
  });
}

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", FakeResizeObserver);
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  document.head.querySelectorAll(POLICY).forEach((meta) => meta.remove());
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

describe("a preview drawn on fixtures", () => {
  it("lets no image, media, style, font, worker or manifest reach a route outside the mockup's own, the site's API included, and no connection reach another host or another path of the site (fails when a block's value can load a live resource, or a connection leaves the site's API)", () => {
    const policy = mountEmbed(true) ?? "";
    for (const directive of LOADS) {
      const sources = sourcesOf(policy, directive);
      expect(sources.length, directive).toBeGreaterThan(0);
      for (const url of OUTSIDE)
        expect(admits(sources, url), `${directive} ${url}`).toBe(false);
    }
    for (const directive of LOADS.filter((entry) => entry !== "connect-src")) {
      for (const url of SITE_API) {
        expect(
          admits(sourcesOf(policy, directive), url),
          `${directive} ${url}`,
        ).toBe(false);
      }
    }
    expect(sourcesOf(policy, "frame-src")).toEqual(["'none'"]);
    expect(sourcesOf(policy, "object-src")).toEqual(["'none'"]);
  });

  it("lets a connection reach the site's own API, whichever page a mockup draws, so a registered page's real blocks load their data (fails when the document admits only the pages of a list, or no API path of a module)", () => {
    const connect = sourcesOf(mountEmbed(true) ?? "", "connect-src");

    for (const url of SITE_API) expect(admits(connect, url), url).toBe(true);
  });

  it("still reads the mockup's fixtures, its realtime session and its assets", () => {
    const policy = mountEmbed(true) ?? "";
    const connect = sourcesOf(policy, "connect-src");
    const images = sourcesOf(policy, "img-src");
    expect(
      admits(connect, "/api/mockup/demo/pages/p/fixtures/k/rows?offset=0"),
    ).toBe(true);
    expect(admits(connect, "/api/realtime/session")).toBe(true);
    expect(admits(images, "/_nuxt/logo.svg")).toBe(true);
    expect(admits(images, "/images/logo.svg")).toBe(true);
    expect(admits(sourcesOf(policy, "font-src"), "/assets/inter.woff2")).toBe(
      true,
    );
    expect(admits(images, "data:image/png;base64,AA==")).toBe(true);
  });

  it("loads the faces, fonts and logos of the mockup's design system that the editor sends it (fails when the policy blocks the system's files)", () => {
    const policy = mountEmbed(true) ?? "";
    const faces = systemFileUrl("/", "summer", "faces.css");
    expect(admits(sourcesOf(policy, "style-src"), faces)).toBe(true);
    expect(
      admits(
        sourcesOf(policy, "font-src"),
        systemFileUrl("/", "summer", "fonts/inter.woff2"),
      ),
    ).toBe(true);
    expect(
      admits(
        sourcesOf(policy, "img-src"),
        systemFileUrl("/", "summer", "brand/logo.svg"),
      ),
    ).toBe(true);
  });

  it("loads the system's logo and faces and the dashboard's assets under the app's base, as the development server serves them there (fails when the policy allows them at the origin's root only, which shows an uploaded logo as its alt text in the page frame)", () => {
    const base = "/admin/";
    const policy = fixturesOnlyPolicy(window.location, base);
    expect(
      admits(
        sourcesOf(policy, "img-src"),
        systemFileUrl(base, "summer", "brand/default-light-1a2b3c4d.svg"),
      ),
    ).toBe(true);
    expect(
      admits(
        sourcesOf(policy, "style-src"),
        systemFileUrl(base, "summer", "faces.css"),
      ),
    ).toBe(true);
    expect(
      admits(sourcesOf(policy, "font-src"), "/admin/_nuxt/geist.woff2"),
    ).toBe(true);
    expect(
      admits(sourcesOf(policy, "img-src"), "/admin/uploads/photo.png"),
    ).toBe(false);
  });

  it("puts no policy on a preview that reads live routes, such as a docs or Real data one", () => {
    expect(mountEmbed(false)).toBeUndefined();
  });
});
