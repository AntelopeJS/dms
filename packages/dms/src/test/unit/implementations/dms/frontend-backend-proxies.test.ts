import type {
  AddFrontendModuleOptions,
  FrontendBackendProxy,
} from "@antelopejs/interface-dms/page";
import { expect } from "chai";
import {
  AddFrontendModule,
  GetFrontendModules,
} from "../../../../implementations/dms/page";
import { suiteFrontendLayer } from "../../../helpers/frontend-suite-layer";

const RENDERER = { name: "backend-proxies-test", version: "1" };

function register(
  layer: string,
  name: string,
  backendProxies?: FrontendBackendProxy[],
) {
  const config: AddFrontendModuleOptions = {
    name,
    sourcePath: layer,
    renderer: RENDERER,
  };
  if (backendProxies) config.backendProxies = backendProxies;
  AddFrontendModule(config);
}

function proxiesOf(name: string): FrontendBackendProxy[] | undefined {
  return GetFrontendModules().find((module) => module.name === name)
    ?.backendProxies;
}

describe("[unit] frontend module backend proxies", () => {
  const layer = suiteFrontendLayer();

  it("defaults to declaring none", () => {
    register(layer, "proxies-none");
    expect(proxiesOf("proxies-none")).to.deep.equal([]);
  });

  it("spells out the session auth when none is given", () => {
    register(layer, "proxies-declared", [
      { path: "/media/**", auth: "none" },
      { path: "/webhooks/acme/*" },
      { path: "/exports/*/download" },
    ]);
    expect(proxiesOf("proxies-declared")).to.deep.equal([
      { path: "/media/**", auth: "none" },
      { path: "/webhooks/acme/*", auth: "session" },
      { path: "/exports/*/download", auth: "session" },
    ]);
  });

  it("accepts the bearer auth and the OAuth discovery documents under /.well-known (fails if an agent's MCP endpoint cannot be declared)", () => {
    const declared: FrontendBackendProxy[] = [
      { path: "/dms/mcp", auth: "bearer" },
      { path: "/.well-known/oauth-protected-resource", auth: "bearer" },
      { path: "/.well-known/oauth-protected-resource/dms/mcp", auth: "bearer" },
      { path: "/.well-known/oauth-authorization-server", auth: "bearer" },
    ];
    register(layer, "proxies-bearer", declared);
    expect(proxiesOf("proxies-bearer")).to.deep.equal(declared);
  });

  it("hands out a copy the caller cannot use to change the declaration", () => {
    register(layer, "proxies-copy", [{ path: "/media/**", auth: "none" }]);
    const copy = proxiesOf("proxies-copy");
    if (copy?.[0]) copy[0].auth = "session";
    expect(proxiesOf("proxies-copy")?.[0]?.auth).to.equal("none");
  });

  for (const proxy of [
    { path: "/.well-known/**" },
    { path: "/.well-known/security.txt" },
    { path: "/.well-known/oauth-protected-resourcex" },
    { path: "/.well-known/oauth-authorization-server-x/**" },
    { path: "/.well-known" },
    { path: "/.hidden/**" },
    { path: "/media/.well-known/oauth-protected-resource/../x" },
    { path: "media/**" },
    { path: "/" },
    { path: "/**" },
    { path: "/*/files" },
    { path: "/media/**/x" },
    { path: "/media/" },
    { path: "/media//x" },
    { path: "/media/../api" },
    { path: "/media?x=1" },
    { path: "/api/_dms/**" },
    { path: "/assets/**" },
    { path: "/@vite/**" },
    { path: "/node_modules/**" },
  ]) {
    it(`refuses to register ${JSON.stringify(proxy)}`, () => {
      expect(() => register(layer, "proxies-invalid", [proxy])).to.throw(
        /invalid backendProxies/,
      );
    });
  }
});
