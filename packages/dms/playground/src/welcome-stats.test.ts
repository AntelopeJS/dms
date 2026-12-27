import assert from "node:assert/strict";
import { test } from "node:test";
import {
  GetRegisteredPageIds,
  modulesCategory,
  PageController,
  pagesCategory,
  RegisterPage,
  workspaceSettingsCategory,
} from "@antelopejs/interface-dms/page";
import { PlaygroundWelcomeApiController } from "./examples/welcome-api";
import { PlaygroundSettingsPage } from "./page-access/settings-page";

/** Pages the DMS registers, under the ids it gives them. */
const DMS_PAGES = [
  PageController("store", { displayName: "", category: modulesCategory }),
  PageController("auth-signup", { displayName: "", category: pagesCategory }),
  PageController("dms-preview", { displayName: "", category: pagesCategory }),
  PageController("mockups-new", { displayName: "", category: pagesCategory }),
  PageController("members", {
    displayName: "",
    category: workspaceSettingsCategory,
  }),
];
/** The pages this test loads from the playground. */
const PLAYGROUND_PAGES = [PlaygroundSettingsPage];

/** Resolves when every case has run. */
export const settled =
  test("the welcome page counts the DMS pages apart from the demo pages; fails when a page is counted on the other side", async () => {
    for (const page of DMS_PAGES) RegisterPage()(page);
    assert.equal(
      GetRegisteredPageIds().length,
      DMS_PAGES.length + PLAYGROUND_PAGES.length,
    );
    const { items } = await new PlaygroundWelcomeApiController().getStats();
    const { value, detail } = items[0];
    assert.deepEqual(
      { value, detail },
      {
        value: PLAYGROUND_PAGES.length,
        detail: `Plus ${DMS_PAGES.length} built-in`,
      },
    );
  });
