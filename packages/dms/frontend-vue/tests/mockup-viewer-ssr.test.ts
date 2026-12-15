// @vitest-environment node
/**
 * The mockup viewer rendered on the server, where a direct load of `/studio/<name>`
 * draws it before the browser takes over: there is no `window` and no
 * `document` to read while it is set up.
 *
 * @packageDocumentation
 */
import { createSSRApp } from "vue";
import { renderToString } from "vue/server-renderer";
import { createHead } from "@unhead/vue/server";
import { afterEach, expect, it, vi } from "vitest";
import { mockupSpec, stubMockupRuntime } from "./helpers/mockup-runtime";

afterEach(() => {
  vi.unstubAllGlobals();
});

it("renders on the server with no window (fails when a viewer composable reads `window` or `document` as it is set up)", async () => {
  expect("window" in globalThis).toBe(false);
  expect("document" in globalThis).toBe(false);
  stubMockupRuntime({ spec: mockupSpec() });
  const { default: MockupViewer } =
    await import("../layers/dms-ui/app/components/block-preview/MockupViewer.vue");
  const app = createSSRApp(MockupViewer);
  app.use(createHead());

  const html = await renderToString(app);

  expect(html).toContain("data-dms-mockup-viewer");
});
