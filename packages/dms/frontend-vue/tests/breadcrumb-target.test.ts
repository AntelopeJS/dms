import { describe, expect, it } from "vitest";
import {
  buildBreadcrumbTarget,
  crumbLabel,
} from "../layers/dms-layout/app/utils/breadcrumb";

const PAGE = { layoutUrl: "/projects/project/pagelayout" };
const PROJECT_PAGE = {
  ...PAGE,
  validation: { requiredQueryParams: ["project"] },
};

describe("buildBreadcrumbTarget", () => {
  it("links a page without query requirements to its bare path", () => {
    expect(
      buildBreadcrumbTarget("/projects", PAGE, { project: "p1" }),
    ).to.equal("/projects");
  });

  it("gives a category without a page no link", () => {
    expect(buildBreadcrumbTarget("/projects", {}, {})).to.equal(undefined);
  });

  it("links a module's root to the module's landing page", () => {
    expect(
      buildBreadcrumbTarget(
        "/modules/api",
        { landingSlug: "/modules/api/overview" },
        {},
      ),
    ).to.equal("/modules/api/overview");
  });

  it("carries only the query values an ancestor page requires", () => {
    expect(
      buildBreadcrumbTarget("/projects/project", PROJECT_PAGE, {
        project: "p 1&x",
        service: "s1",
      }),
    ).to.equal("/projects/project?project=p+1%26x");
  });

  it("gives no link when a required query value is missing", () => {
    expect(
      buildBreadcrumbTarget("/projects/project", PROJECT_PAGE, {
        service: "s1",
      }),
    ).to.equal(undefined);
  });

  it("gives no link when a required query value is empty or repeated", () => {
    expect(
      buildBreadcrumbTarget("/projects/project", PROJECT_PAGE, {
        project: "",
      }),
    ).to.equal(undefined);
    expect(
      buildBreadcrumbTarget("/projects/project", PROJECT_PAGE, {
        project: ["a", "b"],
      }),
    ).to.equal(undefined);
  });
});

describe("crumbLabel", () => {
  const processI18n = (text: string) =>
    text.startsWith("$") ? `translated ${text.slice(1)}` : text;

  it("translates the entry's name", () => {
    expect(crumbLabel("$page.settings.shell.workspace", processI18n)).to.equal(
      "translated page.settings.shell.workspace",
    );
  });

  it("gives a redacted entry no crumb (fails when a category closed to the caller is named by its URL segment, which no translation reaches)", () => {
    expect(crumbLabel("", processI18n)).to.equal(undefined);
    expect(crumbLabel(undefined, processI18n)).to.equal(undefined);
  });
});
