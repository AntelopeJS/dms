// @vitest-environment node
/**
 * The viewer's tool on the server: a first request to `/mockup` renders the
 * viewer in a runtime with no `window`, so a listener bound on the window must
 * wait for the browser.
 *
 * @packageDocumentation
 */
import { createSSRApp, defineComponent, h, ref } from "vue";
import { renderToString } from "vue/server-renderer";
import { describe, expect, it } from "vitest";
import { useMockupViewerTool } from "../layers/dms-ui/app/entries/composables/block-preview/useMockupViewerTool";

const Probe = defineComponent(() => {
  const { tool } = useMockupViewerTool({
    isPlacing: ref(false),
    isActive: ref(true),
  });
  return () => h("output", tool.value);
});

describe("the viewer's tool on the server", () => {
  it("renders with Select chosen where there is no window (fails when it binds a listener on `window` while it is set up)", async () => {
    await expect(renderToString(createSSRApp(Probe))).resolves.toContain(
      "pointer",
    );
  });
});
