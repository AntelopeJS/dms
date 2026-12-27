// @vitest-environment jsdom
import { createApp, defineComponent, h, type App } from "vue";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useActionTargets } from "../layers/dms-ui/app/entries/composables/actions/useActionTargets";
import { interpolateUrl } from "../layers/dms-core/app/utils/url-interpolation";
import type { CustomRowAction } from "../layers/dms-ui/app/types/row-action";
import { fetchClient } from "./fixtures/fetchClient";
import { defined } from "./helpers/defined";

let app: App | undefined;
let requests: string[];
let answers: Array<() => void>;

function mountTargets() {
  let targets: ReturnType<typeof useActionTargets> | undefined;
  const api = fetchClient((url: string) => {
    requests.push(url);
    return new Promise<Data>((resolve) => {
      answers.push(() => resolve({}));
    });
  });
  app = createApp(
    defineComponent({
      setup() {
        targets = useActionTargets({
          api,
          pageId: "p",
          componentId: "t",
          handleApiError: vi.fn(),
        });
        return () => h("div");
      },
    }),
  );
  app.mount(document.createElement("div"));
  return defined(targets);
}

const invoice: CustomRowAction = {
  label: "Create the invoice",
  target: {
    type: "api",
    url: "/api/orders/{{row._id}}/invoice",
    successMessage: "Created",
  },
};

beforeEach(() => {
  requests = [];
  answers = [];
  const runtime = {
    Color: { success: "success" },
    HttpMethod: { post: "POST" },
    interpolateUrl,
    useToast: () => ({ add: vi.fn() }),
    useTranslation: () => ({ processI18n: String, processApiMessage: String }),
    useI18n: () => ({ t: String }),
    useModal: () => ({ open: vi.fn() }),
    useDrawer: () => ({ open: vi.fn() }),
    useExportJob: () => ({ runJob: vi.fn() }),
    useConfirm: () => ({ confirm: vi.fn(async () => true) }),
    useAuthFetch: () => ({
      $authFetch: Object.assign(vi.fn(), { raw: vi.fn() }),
    }),
    useDmsRoute: () => ({ path: "/", query: {} }),
    findPageRoute: () => undefined,
  };
  for (const [name, value] of Object.entries(runtime))
    vi.stubGlobal(name, value);
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  vi.unstubAllGlobals();
});

it("sends one request for a double click, and another row's beside it (fails when a click sends while the same request runs)", () => {
  const { handleCustomRowAction } = mountTargets();
  handleCustomRowAction(invoice, { _id: "o1" });
  handleCustomRowAction(invoice, { _id: "o1" });
  handleCustomRowAction(invoice, { _id: "o2" });
  expect(requests).toEqual([
    "/api/orders/o1/invoice",
    "/api/orders/o2/invoice",
  ]);
});

it("sends again once the first request was answered (fails when the button stays held)", async () => {
  const { handleCustomRowAction } = mountTargets();
  handleCustomRowAction(invoice, { _id: "o1" });
  defined(answers[0])();
  await new Promise((resolve) => setTimeout(resolve));
  handleCustomRowAction(invoice, { _id: "o1" });
  expect(requests).toHaveLength(2);
});
