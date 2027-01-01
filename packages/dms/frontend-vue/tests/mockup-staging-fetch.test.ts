// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { clearMockupCaptures } from "../layers/dms-ui/app/entries/utils/mockupCaptures";
import { crmPages, CRM_CATEGORIES } from "./helpers/crm-mockup";
import {
  type CustomerStudio,
  mountCustomerStudio,
} from "./helpers/customer-file";
import { defined } from "./helpers/defined";
import { flush } from "./helpers/mockup-runtime";

const crm = () => ({ pages: crmPages(), categories: CRM_CATEGORIES });

let studio: CustomerStudio;

afterEach(() => {
  studio.viewer.unmount();
  document.body.replaceChildren();
  clearMockupCaptures("demo");
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** The headings and the entries of the `⋯` menu, in their order. */
const menuOf = () =>
  [...studio.viewer.host.querySelectorAll("[data-menu-label],[data-menu-item]")]
    .map(
      (node) =>
        node.getAttribute("data-menu-label") ??
        node.getAttribute("data-menu-item"),
    )
    .filter((label) => label !== "Copy the prompt for my agent");

describe("The customer file and the staging in the ⋯ menu", () => {
  it("groups the file's export and import under Customer file, and shows no Staging group while the server says studio.stagingUrl is unset (fails when an entry leaves its group, or the Staging group shows without a staging)", async () => {
    studio = await mountCustomerStudio({ state: crm() });
    await flush();

    const menu = menuOf();
    const file = menu.indexOf("Customer file");
    expect(menu.slice(file, file + 3)).toEqual([
      "Customer file",
      "Export the file…",
      "Import their feedback…",
    ]);
    expect(menu).not.toContain("Staging");
    expect(menu).not.toContain("Get the comments");
  });
});

describe("Get the comments of the staging", () => {
  it("offers it under Staging once the server says a staging is configured, then imports every comment and answer of the staging with its workspace, as every comment the staging holds, and says which ones their authors deleted (fails when the entry leaves its group, the import drops the staging's flag or a comment's workspace, or the report hides a deletion)", async () => {
    studio = await mountCustomerStudio({
      state: crm(),
      staging: true,
      imported: { added: ["comment-1"], withdrawn: ["comment-0"] },
    });
    const label = "Get the comments";
    const entry = () => studio.find(`[data-menu-item="${label}"]`);
    const feedback = [
      {
        workspace: "acme",
        id: "comment-1",
        kind: "comment",
        text: "One",
        at: "2027-01-01T10:00:00.000Z",
        page: "leads",
        x: 10,
        y: 20,
        version: 3,
      },
      {
        workspace: "acme",
        id: "reply-0001",
        kind: "reply",
        text: "Two",
        at: "2027-01-01T10:01:00.000Z",
        comment: "c-9",
      },
    ];
    studio.runtime.intercept((url) =>
      url === "/api/mockup/demo/staging/feedback"
        ? Promise.resolve({ feedback })
        : undefined,
    );
    await flush();
    const menu = menuOf();
    defined(entry()).click();
    await vi.waitFor(() =>
      expect(
        studio.find("[data-dms-mockup-customer-import-report]"),
      ).not.toBeNull(),
    );

    expect(
      menu.slice(menu.indexOf("Staging"), menu.indexOf("Staging") + 2),
    ).toEqual(["Staging", label]);
    const [, init] = defined(
      studio.runtime.authFetch.mock.calls.find(
        ([url]) => url === "/api/mockup/demo/annotations/import",
      ),
    );
    expect(init?.body).toMatchObject({
      staging: true,
      comments: [{ id: "comment-1", workspace: "acme", version: 3 }],
      answers: [{ id: "reply-0001", comment: "c-9", workspace: "acme" }],
    });
    const report = studio.find("[data-dms-mockup-customer-import-report]");
    expect(report?.textContent).toContain("1 comment added");
    expect(report?.textContent).toContain(
      "1 comment its author deleted on the staging, resolved",
    );
  });
});
