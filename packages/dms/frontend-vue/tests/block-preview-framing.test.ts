import { afterEach, describe, expect, it, vi } from "vitest";
import { defineDmsServer, type DmsRouteRule } from "#dms/server";
import { serveModuleRoutes } from "@antelopejs/dms-frontend/templates/vue/server/module-testing.mjs";
import dmsServer from "../dms.server";

const PREVIEW_RULE = "/dms-preview/**";

function previewPolicy(ancestors?: string): string | undefined {
  vi.stubEnv("DMS_PREVIEW_FRAME_ANCESTORS", ancestors);
  const rules: Record<string, DmsRouteRule> = {};
  dmsServer({
    registerRoute: () => {},
    registerAuth: () => {},
    registerBackendProxy: () => {},
    registerRouteRules: (declared) => Object.assign(rules, declared),
  });
  return rules[PREVIEW_RULE]?.headers?.["content-security-policy"];
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("/dms-preview framing", () => {
  it("lets only the dashboard frame the preview by default (fails when any site can frame it)", () => {
    expect(previewPolicy()).toBe("frame-ancestors 'self'");
  });

  it("adds the origins the deployment allows (fails when the docs site can no longer embed it)", () => {
    expect(previewPolicy("https://docs.example, http://127.0.0.1:3000")).toBe(
      "frame-ancestors 'self' https://docs.example http://127.0.0.1:3000",
    );
  });

  it("drops what is not an http origin (fails when a wildcard or a keyword widens the list)", () => {
    expect(
      previewPolicy(
        "* https://docs.example/path 'unsafe-inline' javascript:alert(1) https://*.example; frame-ancestors *",
      ),
    ).toBe("frame-ancestors 'self'");
  });

  it("keeps the policy beside a project's own rule for the preview (fails when the server ignores one of the two)", async () => {
    const projectServer = defineDmsServer((server) => {
      server.registerRouteRules({ "/dms-preview": { ssr: false } });
    });
    const served = await serveModuleRoutes([
      { id: "project", priority: 1, setup: projectServer },
      { id: "dms", setup: dmsServer },
    ]);
    await served.close();
    expect(served.warnings).toEqual([]);
  });
});
