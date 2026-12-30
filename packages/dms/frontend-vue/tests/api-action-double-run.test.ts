// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { CustomRowAction } from "../layers/dms-ui/app/types/row-action";
import { fetchClient } from "./fixtures/fetchClient";
import {
  mountActionTargets,
  stubActionTargetsRuntime,
  unmountActionTargets,
} from "./helpers/action-targets";
import { defined } from "./helpers/defined";

let requests: string[];
let answers: Array<() => void>;

function mountTargets() {
  const api = fetchClient((url: string) => {
    requests.push(url);
    return new Promise<Data>((resolve) => {
      answers.push(() => resolve({}));
    });
  });
  return mountActionTargets({
    api,
    pageId: "p",
    componentId: "t",
    handleApiError: vi.fn(),
  });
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
  stubActionTargetsRuntime();
});

afterEach(() => {
  unmountActionTargets();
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
