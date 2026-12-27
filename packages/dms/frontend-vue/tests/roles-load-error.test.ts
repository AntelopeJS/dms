// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createApp, defineComponent, h, Suspense, type App } from "vue";
import { browserRuntime } from "./helpers/api-data-runtime";
import { defined } from "./helpers/defined";
import { flush, stubRolesPageRuntime } from "./helpers/roles-page";

const ErrorState = defineComponent({
  props: {
    title: String,
    actions: {
      type: Array<{ label: string; onClick: () => void }>,
      default: () => [],
    },
  },
  setup: (props) => () => [
    h("p", props.title),
    ...props.actions.map(({ label, onClick }) =>
      h("button", { onClick }, label),
    ),
  ],
});

const authFetch = vi.fn();
let app: App;
let host: HTMLDivElement;

beforeEach(() => {
  stubRolesPageRuntime(authFetch, vi.fn());
  host = document.createElement("div");
  document.body.append(host);
});

afterEach(() => {
  app.unmount();
  host.remove();
  vi.unstubAllGlobals();
});

it("says the roles could not be loaded, and opens the first one after a retry", async () => {
  let isDown = true;
  authFetch.mockImplementation(async (url: string) => {
    if (isDown) throw { statusCode: 503 };
    if (url.endsWith("/editor-tree")) return [];
    return {
      roles: [
        { _id: "a", name: "Alpha", permissions: [], members: [] },
        { _id: "b", name: "Beta", permissions: [], members: [] },
      ],
      owners: { memberCount: 0, members: [] },
      totalPermissions: 0,
      capabilities: { canAdd: true, canEdit: true, canDelete: true },
    };
  });
  const { default: RolesPage } =
    await import("../layers/dms-layout/app/custom-pages/settings/roles.vue");
  app = createApp({ render: () => h(Suspense, null, () => h(RolesPage)) });
  browserRuntime(app);
  app.component("DmsEmptyState", ErrorState);
  for (const name of [
    "DmsSaveBar",
    "UAvatar",
    "UBadge",
    "UButton",
    "UDropdownMenu",
    "UFormField",
    "UIcon",
    "UInput",
    "UTooltip",
  ])
    app.component(name, () => null);
  app.mount(host);
  await flush();
  await flush();
  expect(host.textContent).toContain("dms.table.load_error_title");

  isDown = false;
  defined(host.querySelector("button")).click();
  await flush();
  expect(host.textContent).not.toContain("dms.table.load_error_title");
  expect(host.querySelector("[aria-selected=true]")?.textContent).toContain(
    "Alpha",
  );
});
