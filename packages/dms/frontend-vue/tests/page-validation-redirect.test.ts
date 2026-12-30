// @vitest-environment jsdom
import { ref } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pageValidationRedirect } from "../layers/dms-layout/app/entries/utils/pageValidationRedirect";
import {
  runCustomValidation,
  validateRequiredQueryParams,
} from "../layers/dms-core/app/utils/query-validation";
import type { PageValidation } from "../layers/dms-core/app/types/page";
import { useRealDataEngine } from "./fixtures/dataEngine";
import {
  installCatchAllPageRuntime,
  renderCatchAllPage as renderPage,
} from "./helpers/catch-all-page-runtime";

const PAGE_PATH = "/modules/marketing/funnel";
const LIST_PATH = "/modules/marketing/funnels";
const NOT_FOUND = 404;

class HttpError extends Error {
  constructor(readonly statusCode: number) {
    super(`HTTP ${statusCode}`);
  }
}

const navigateDms = vi.fn(async () => {});
const pageQuery = ref<
  Parameters<typeof pageValidationRedirect>[2]["routeQuery"]
>({});
const validation = ref<PageValidation | undefined>(undefined);

beforeEach(() => {
  useRealDataEngine();
  navigateDms.mockClear();
  pageQuery.value = {};
  validation.value = undefined;
  installCatchAllPageRuntime({
    path: PAGE_PATH,
    query: () => pageQuery.value,
    pageLayout: ref({
      layout: { options: {} },
      components: { report: { componentName: "FunnelReport" } },
    }),
    metadata: () => ({
      fullId: "marketing.funnel",
      hasAccess: true,
      validation: validation.value,
    }),
    navigateDms,
    createDmsError: ({ statusCode }) => new HttpError(statusCode),
    runCustomValidation,
    validateRequiredQueryParams,
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("pageValidationRedirect", () => {
  const context = {
    routeParams: { id: "42" },
    routeQuery: { website: "site-1" },
  };

  it("is undefined without a redirectTo", () => {
    expect(
      pageValidationRedirect(
        { requiredQueryParams: ["id"] },
        PAGE_PATH,
        context,
      ),
    ).toBeUndefined();
  });

  it("fills the page URL's tokens and leaves out an empty query pair", () => {
    expect(
      pageValidationRedirect(
        {
          redirectTo: `${LIST_PATH}?website={{query.website}}&tab={{query.tab}}`,
        },
        PAGE_PATH,
        context,
      ),
    ).toBe(`${LIST_PATH}?website=site-1`);
  });

  it("refuses a target on the page's own path, which would fail again", () => {
    expect(
      pageValidationRedirect(
        { redirectTo: `${PAGE_PATH}/?id={{query.id}}` },
        PAGE_PATH,
        context,
      ),
    ).toBeUndefined();
    expect(
      pageValidationRedirect({ redirectTo: "?id=1" }, PAGE_PATH, context),
    ).toBeUndefined();
  });
});

describe("a page failing its validation", () => {
  it("answers not found without a redirectTo", async () => {
    validation.value = { requiredQueryParams: ["id"] };
    const { errors } = await renderPage();
    expect(errors).toEqual([new HttpError(NOT_FOUND)]);
    expect(navigateDms).not.toHaveBeenCalled();
  });

  it("replaces the URL with its redirectTo, drawing none of its blocks", async () => {
    validation.value = {
      requiredQueryParams: ["id"],
      redirectTo: `${LIST_PATH}?website={{query.website}}`,
    };
    pageQuery.value = { website: "site-1" };
    const { host, errors } = await renderPage();
    expect(errors).toEqual([]);
    expect(navigateDms).toHaveBeenCalledWith(`${LIST_PATH}?website=site-1`, {
      replace: true,
    });
    expect(host.querySelector("[data-component]")).toBeNull();
  });

  it("draws its blocks once the required query is there", async () => {
    validation.value = { requiredQueryParams: ["id"], redirectTo: LIST_PATH };
    pageQuery.value = { id: "f1" };
    const { host } = await renderPage();
    expect(navigateDms).not.toHaveBeenCalled();
    expect(host.querySelector("[data-component]")).not.toBeNull();
  });
});
