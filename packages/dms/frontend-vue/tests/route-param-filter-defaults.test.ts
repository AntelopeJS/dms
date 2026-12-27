import { describe, expect, it } from "vitest";
import { extractRouteParams } from "../layers/dms-core/app/composables/page/useSiteLayout";
import {
  fieldValuesOfSubmitDefaults,
  replaceUrlVariables,
  resolveSubmitDefaults,
} from "../layers/dms-ui/app/composables/form/useForm";
import { defined } from "./helpers/defined";

const EDIT_PATTERN = "/workspaces/:id/invoiceTable/:id/edit";
const NEW_PATTERN = "/workspaces/:id/invoiceTable/new";
const EDIT_DEFAULTS = { _instance: "{{params.id:1}}" };
const NEW_DEFAULTS = { _instance: "{{params.id}}" };
const EDIT_SUBMIT_URL = "/api/invoices/edit?id={{params.id}}";

const contextOf = (pattern: string, path: string) => ({
  routeParams: defined(extractRouteParams(pattern, path)),
  routeQuery: {},
});

describe("route param filter defaults on a nested form page", () => {
  it("submits the page id in the filtered field, the row id in the URL", () => {
    const context = contextOf(
      EDIT_PATTERN,
      "/workspaces/ws-42/invoiceTable/inv-7/edit",
    );

    expect(resolveSubmitDefaults(EDIT_DEFAULTS, context)).toEqual({
      _instance: "ws-42",
    });
    expect(replaceUrlVariables(EDIT_SUBMIT_URL, context)).toBe(
      "/api/invoices/edit?id=inv-7",
    );
  });

  it("submits the page id from the new form, whose route has one :id", () => {
    expect(
      resolveSubmitDefaults(
        NEW_DEFAULTS,
        contextOf(NEW_PATTERN, "/workspaces/ws-42/invoiceTable/new"),
      ),
    ).toEqual({ _instance: "ws-42" });
  });

  it("drops a default no parameter of the route answers", () => {
    const context = contextOf(
      "/modules/automation/builder/:id",
      "/modules/automation/builder/p-1",
    );

    expect(resolveSubmitDefaults(EDIT_DEFAULTS, context)).toBe(undefined);
    expect(
      resolveSubmitDefaults({ ...EDIT_DEFAULTS, status: "draft" }, context),
    ).toEqual({ status: "draft" });
  });
});

describe("route param filter defaults filling the new form", () => {
  it("fills the field of the filtered parent, which a mandatory relation needs", () => {
    const defaults = resolveSubmitDefaults(
      { projectId: "{{params.id}}", source: "import" },
      contextOf("/projects/:id/tasks/new", "/projects/p-7/tasks/new"),
    );
    expect(
      fieldValuesOfSubmitDefaults(
        [{ id: "title" }, { id: "projectId" }],
        defaults,
      ),
    ).toEqual({ projectId: "p-7" });
  });

  it("fills nothing without defaults", () => {
    expect(fieldValuesOfSubmitDefaults([{ id: "title" }], undefined)).toEqual(
      {},
    );
  });
});

it("submits a route parameter as its record is named, not percent-encoded (fails when the text of the path is stored)", () => {
  const { pathname } = new URL("/tags/café crème 100%25", "http://dms.test");
  const context = contextOf("/tags/:name", pathname);

  expect(resolveSubmitDefaults({ tag: "{{params.name}}" }, context)).toEqual({
    tag: "café crème 100%",
  });
  expect(replaceUrlVariables("/api/tags/{{params.name}}", context)).toBe(
    "/api/tags/caf%C3%A9%20cr%C3%A8me%20100%25",
  );
});
