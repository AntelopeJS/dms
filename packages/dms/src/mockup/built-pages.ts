import { Controller, Get, Parameter } from "@antelopejs/interface-api";
import {
  readServedPage,
  servedPageIdAt,
} from "../implementations/dms/services";
import type { ServedPage } from "../types";
import { MOCKUP_API } from "./fixtures";
import type { MockupPageState } from "./model";
import { MockupOwnerController } from "./owner-controller";
import { nameOf, notFound } from "./refusals";
import type { MockupStore } from "./store";

/**
 * What `GET /api/mockup/:name/built/:page` answers: the app's page today, or
 * why the Studio cannot draw it. `not_served`: no running module registers
 * it; `needs_record`: its URL names a record, which its blocks read.
 */
export type MockupBuiltPage =
  | { kind: "page"; page: ServedPage }
  | { kind: "none"; reason: "not_served" | "needs_record" };

/** The full id of the app's page `page` copies or extends, or undefined when the app serves none at the route it copies. */
function builtPageId({ built, place }: MockupPageState): string | undefined {
  if (place.kind === "extension") return place.target;
  return built?.kind === "copy" && built.ref !== undefined
    ? servedPageIdAt(built.ref)
    : undefined;
}

/**
 * The route the build page reads the app's page through, to draw it beside
 * the mockup's: the page as the real dashboard serves it, its blocks the
 * registered ones, custom components included.
 */
export function registerBuiltPagesRoute(store: MockupStore) {
  class MockupBuiltPagesController extends Controller(
    MOCKUP_API,
    MockupOwnerController,
  ) {
    @Get(":name/built/:page")
    async page(
      @Parameter("name") rawName: string,
      @Parameter("page") id: string,
    ): Promise<MockupBuiltPage> {
      await this.assertOwner();
      const state = await store.state(nameOf(rawName));
      if (!state) throw notFound("mockup");
      const page = state.pages.find((candidate) => candidate.id === id);
      if (!page) throw notFound("page");
      const fullId = builtPageId(page);
      const served =
        fullId === undefined ? undefined : await readServedPage(fullId);
      if (!served) return { kind: "none", reason: "not_served" };
      return served.api.includes("/:")
        ? { kind: "none", reason: "needs_record" }
        : { kind: "page", page: served };
    }
  }
  return MockupBuiltPagesController;
}
