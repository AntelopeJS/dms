import assert from "node:assert/strict";
import test from "node:test";
import { GetMetadata } from "@antelopejs/interface-core";
import { PageMetadata } from "../dist/page.js";
import { resolveTableViewTabs } from "../dist/base/table-view/internal/tabs.js";
import { tableViewLink } from "../dist/base/table-view/views.js";

/**
 * @param {string} fullSlug
 * @param {string} fullId
 */
function makePage(fullSlug, fullId) {
  class FakePage {}
  GetMetadata(FakePage, PageMetadata).pageInfo = {
    id: fullId,
    fullId,
    displayName: fullId,
    urlSlug: fullSlug,
    fullSlug,
    category: undefined,
    layoutUrl: `/dms/pages${fullSlug}/pagelayout`,
  };
  return FakePage;
}

await test("tableViewLink builds dashboard paths with view and tab query params", () => {
  const ContactsPage = makePage("/crm/contacts", "crm.contacts");

  assert.equal(
    tableViewLink(ContactsPage, "content", { view: "past-due" }),
    "/crm/contacts?content.view=past-due",
  );
  assert.equal(
    tableViewLink(ContactsPage, "content", { view: "mine", tab: "open" }),
    "/crm/contacts?content.view=mine&content.tab=open",
  );
  assert.equal(tableViewLink(ContactsPage, "content", {}), "/crm/contacts");

  class NotAPage {}
  assert.throws(
    () => tableViewLink(NotAPage, "content", { view: "a" }),
    /is no page controller/,
  );
});

await test("resolveTableViewTabs resolves page targets to fullSlug and fullId and drops unregistered pages", async () => {
  const ContactsPage = makePage("/crm/contacts", "crm.contacts");
  class UnregisteredPage {}

  /** @type {import("../dist/base/table-view/options.js").TableViewTab[]} */
  const declared = [
    { id: "linked", label: "Contacts", to: ContactsPage },
    { id: "missing", label: "Missing", to: UnregisteredPage },
    { id: "direct", label: "Direct", to: "/other" },
  ];
  /** @type {import("../dist/base/table-view/options.js").TableViewTabSerialized[]} */
  const serialized = [
    { id: "linked", label: "Contacts" },
    { id: "missing", label: "Missing" },
    { id: "direct", label: "Direct", to: "/other" },
  ];

  const resolved = await resolveTableViewTabs(
    new Set(),
    declared,
    serialized,
    "pages.deals",
  );

  assert.deepEqual(resolved, [
    {
      id: "linked",
      label: "Contacts",
      to: "/crm/contacts",
      toPage: "crm.contacts",
    },
    { id: "direct", label: "Direct", to: "/other" },
  ]);
});
