// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { MOCKUP_WRITE_DELAY_MS } from "../layers/dms-ui/app/entries/composables/block-preview/useMockupSpec";
import {
  flush,
  mockupPage,
  mockupState,
  mountViewer,
  stubMockupRuntime,
  type MockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";

let runtime: MockupRuntime;
let viewer: MountedViewer;

afterEach(() => {
  viewer.unmount();
  vi.unstubAllGlobals();
});

async function remove(id: string): Promise<string[]> {
  viewer.host
    .querySelector<HTMLElement>(
      `[data-dms-mockup-page-row="${id}"] [aria-label="dms.mockup.page_remove"]`,
    )
    ?.click();
  await new Promise((resolve) =>
    setTimeout(resolve, MOCKUP_WRITE_DELAY_MS + 50),
  );
  await flush();
  return runtime.file.spec.pages.map((page) => page.id);
}

it("keeps a page other pages link to and names them, and removes one that only links to itself (fails when the bin sends a spec the backend refuses, or misses a link of a sketch or of a header button)", async () => {
  runtime = stubMockupRuntime({
    spec: {
      version: 1,
      pages: [
        {
          id: "orders",
          title: "Orders",
          tree: [],
          headerActions: [
            { label: "New", target: { type: "page", url: "page:order" } },
          ],
        },
        { id: "order", title: "Order", parent: "orders", tree: [] },
        {
          id: "customers",
          title: "Customers",
          tree: [
            {
              type: "sketch",
              options: {
                html: '<a href="page:order">One</a><a href="page:customers">All</a>',
              },
            },
          ],
        },
      ],
    },
  });
  viewer = await mountViewer();
  await viewer.publish(
    "state",
    mockupState({
      pages: ["orders", "order", "customers"].map((id) =>
        mockupPage({ id, title: id, paths: {} }),
      ),
    }),
  );
  await viewer.say({ type: "ready" });
  viewer.host
    .querySelector<HTMLElement>('[data-dms-mockup-panel-tab="pages"]')
    ?.click();
  await flush();

  expect(await remove("order")).toEqual(["orders", "order", "customers"]);
  expect(runtime.toasts).toHaveLength(1);
  expect(runtime.toasts[0]).toHaveProperty(
    "description",
    expect.stringContaining("Orders, Customers"),
  );
  expect(await remove("customers")).toEqual(["orders", "order"]);
  expect(runtime.toasts).toHaveLength(1);
});
