// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mockupPageQuery } from "../layers/dms-ui/app/entries/utils/mockupLinks";
import { previewRouteQuery } from "../layers/dms-ui/app/entries/utils/blockPreview";
import {
  mockupPage,
  mockupState,
  mountViewer,
  rendered,
  stubMockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";

describe("the query of a mockup page", () => {
  it("is the viewer's query, ?record= included, without what the viewer reads itself (fails when queryParamFilters never see the open row)", () => {
    expect(
      mockupPageQuery({
        page: "order",
        width: "mobile",
        data: "real",
        state: "x",
        fixtures: "only",
        record: "b",
        supplier: ["s1", "s2"],
        empty: "",
      }),
    ).toEqual({ record: "b", supplier: "s1" });
    expect(mockupPageQuery({ page: "orders" })).toBeUndefined();
  });

  it("keeps ?name=, which the mockup's path names now and the viewer no longer reads (fails when the viewer still swallows the key a page's {{query.name}} reads)", () => {
    expect(mockupPageQuery({ name: "Ada", page: "orders" })).toEqual({
      name: "Ada",
    });
  });

  it("goes into the preview's route beside the preview's own parameters, and only when it changed (fails when the preview loses its state or replaces its route on every render)", () => {
    expect(
      previewRouteQuery(
        { state: "s", fixtures: "only", record: "a" },
        { record: "b", state: "forged" },
      ),
    ).toEqual({ state: "s", fixtures: "only", record: "b" });
    expect(previewRouteQuery({ state: "s", record: "a" }, undefined)).toEqual({
      state: "s",
    });
    expect(
      previewRouteQuery({ state: "s", record: "b" }, { record: "b" }),
    ).toBeUndefined();
    expect(previewRouteQuery({}, undefined)).toBeUndefined();
  });
});

const LIST = mockupPage({ id: "orders", title: "Orders", links: ["order"] });
const DETAIL = mockupPage({
  id: "order",
  title: "Order",
  menu: false,
  parent: "orders",
  route: { param: "id", sample: "a" },
  paths: {},
});

describe("the viewer's render of a page", () => {
  let viewer: MountedViewer | undefined;

  beforeEach(async () => {
    stubMockupRuntime({
      query: { page: "order", record: "b", supplier: "s1" },
    });
    viewer = await mountViewer();
    await viewer.publish("state", mockupState({ pages: [LIST, DETAIL] }));
    await viewer.say({ type: "ready" });
  });

  afterEach(() => {
    viewer?.unmount();
    viewer = undefined;
    vi.unstubAllGlobals();
  });

  it("hands the preview the page's query with its route parameters (fails when a table's queryParamFilters read an empty query)", () => {
    expect(rendered(viewer?.posted ?? []).at(-1)).toMatchObject({
      params: { id: "b" },
      query: { record: "b", supplier: "s1" },
    });
  });
});
