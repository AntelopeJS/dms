import { createHash } from "node:crypto";
import { assert, expect } from "chai";
import { applyConfig, getHtmlRenderConfig } from "../../../../config";
import { GenerateHtml } from "../../../../implementations/dms-html-render";
import { verifyToken } from "../../../../utils";
import type { HtmlTemplateRef } from "@antelopejs/interface-dms/html-render";

const RENDER_ENDPOINT = "https://renderer.example/api/html/render";
const TEMPLATE: HtmlTemplateRef<{ name: string }> = { name: "welcome" };

describe("[unit] implementations/dms-html-render — GenerateHtml", () => {
  const originalFetch = globalThis.fetch;
  const requests: Request[] = [];
  let answer = () =>
    new Response('{"html":"<p>Welcome</p>"}', {
      status: 200,
      headers: { "content-type": "application/json" },
    });

  before(() => {
    applyConfig({
      htmlRender: {
        renderEndpoint: RENDER_ENDPOINT,
        serviceSecret: "test-service-secret",
        serviceTokenLifetime: 60_000,
      },
    });
    globalThis.fetch = async (input, init) => {
      requests.push(new Request(input, init));
      return answer();
    };
  });

  after(() => {
    globalThis.fetch = originalFetch;
  });

  beforeEach(() => {
    requests.length = 0;
  });

  it("sends an optional language as x-content-language", async () => {
    await GenerateHtml(TEMPLATE, { name: "Ada" }, "fr-FR");

    expect(requests).to.have.lengthOf(1);
    expect(requests[0].headers.get("x-content-language")).to.equal("fr-FR");
  });

  it("omits x-content-language when language is absent", async () => {
    await GenerateHtml(TEMPLATE, { name: "Ada" });

    expect(requests).to.have.lengthOf(1);
    expect(requests[0].headers.has("x-content-language")).to.equal(false);
  });

  it("signs the exact body it sends, so the token renders no other", async () => {
    await GenerateHtml(TEMPLATE, { name: "Zoë 🌊" });

    const token = requests[0].headers.get("x-dms-service-token");
    assert(token, "the request carries a service token");
    const sent = Buffer.from(await requests[0].arrayBuffer());
    expect(verifyToken(token, "test-service-secret")?.bodyHash).to.equal(
      createHash("sha256").update(sent).digest("base64url"),
    );
  });

  it("reports the renderer's reason for a refused render", async () => {
    const previous = answer;
    answer = () =>
      new Response('{"message":"Invalid service token"}', {
        status: 401,
        headers: { "content-type": "application/json" },
      });
    try {
      let failure: unknown;
      await GenerateHtml(TEMPLATE, { name: "Ada" }).catch((error: unknown) => {
        failure = error;
      });
      assert.instanceOf(failure, Error);
      expect(failure.message).to.equal(
        "Failed to render HTML template: Invalid service token",
      );
    } finally {
      answer = previous;
    }
  });

  it("fails a render that outlasts htmlRender.renderTimeout", async () => {
    const previousFetch = globalThis.fetch;
    const previousTimeout = getHtmlRenderConfig().renderTimeout;
    getHtmlRenderConfig().renderTimeout = 20;
    globalThis.fetch = (_input, init) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          reject(init.signal?.reason);
        });
      });
    try {
      let failure: unknown;
      await GenerateHtml(TEMPLATE, { name: "Ada" }).catch((error: unknown) => {
        failure = error;
      });
      assert.instanceOf(failure, Error);
      expect(failure.name).to.equal("TimeoutError");
    } finally {
      globalThis.fetch = previousFetch;
      getHtmlRenderConfig().renderTimeout = previousTimeout;
    }
  });
});
