// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import {
  mockupPage,
  mockupState,
  mountViewer,
  stubMockupRuntime,
  written as waitWritten,
  type MountedViewer,
} from "./helpers/mockup-runtime";

let viewer: MountedViewer | undefined;

afterEach(() => {
  viewer?.unmount();
  vi.unstubAllGlobals();
});

it.each(["orders--archive", "orders-", `a${"b".repeat(62)}`])(
  "keeps the id %s when its URL field is left as it was (fails when leaving the field writes the id the title rules would give, which renames the page)",
  async (id) => {
    const page = { id, title: "Orders", tree: [] };
    const runtime = stubMockupRuntime({
      spec: { version: 1, pages: [page] },
      query: { page: id },
    });
    viewer = await mountViewer();
    await viewer.publish(
      "state",
      mockupState({ pages: [mockupPage({ ...page, paths: {} })] }),
    );
    await viewer.say({ type: "ready" });

    const field = viewer.host.querySelector("[data-dms-mockup-page-url]");
    expect(field).not.toBeNull();
    field?.dispatchEvent(new FocusEvent("blur"));
    await waitWritten();

    expect(runtime.file.spec.pages.map((written) => written.id)).toEqual([id]);
  },
);
