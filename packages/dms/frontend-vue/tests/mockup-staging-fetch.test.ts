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

const CONNECTION = "/api/mockup/demo/staging/connection";
const FEEDBACK = "/api/mockup/demo/staging/feedback";
/** A secret the fake server answers to copy: no window may show it, nor keep it in the browser. */
const SECRET = "secret-for-the-staging-0123456789abcdefghij";
const STAGING = "https://api.staging.example.com";

const crm = () => ({ pages: crmPages(), categories: CRM_CATEGORIES });

let studio: CustomerStudio;

afterEach(() => {
  studio.viewer.unmount();
  document.body.replaceChildren();
  clearMockupCaptures("demo");
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** The headings, the entries and the separators of the `⋯` menu, in their order, a separator as `—`. */
const menuOf = () =>
  [
    ...studio.viewer.host.querySelectorAll(
      "[data-menu-label],[data-menu-separator],[data-menu-item]",
    ),
  ]
    .map(
      (node) =>
        node.getAttribute("data-menu-label") ??
        node.getAttribute("data-menu-item") ??
        "—",
    )
    .filter((label) => label !== "Copy the prompt for my agent");

describe("The customer file and the staging in the ⋯ menu", () => {
  it("puts the customer file's export and import in a group of their own with no heading, and offers Connect a staging… alone in its group while the server says no staging is set (fails when an entry leaves its group, a heading shows, or Get the staging comments shows without a staging)", async () => {
    studio = await mountCustomerStudio({ state: crm() });
    await flush();

    const menu = menuOf();
    const file = menu.indexOf("Export the customer file…");
    expect(menu.slice(file - 1, file + 5)).toEqual([
      "—",
      "Export the customer file…",
      "Import the customer's feedback…",
      "—",
      "Connect a staging…",
      "—",
    ]);
    expect(studio.find("[data-menu-label]")).toBeNull();
    expect(menu).not.toContain("Get the staging comments");
  });
});

describe("Get the comments of the staging", () => {
  it("offers it in a group of its own with no heading once the server says a staging is configured, then imports every comment and answer of the staging with its workspace, as every comment the staging holds, and says which ones their authors deleted (fails when the entry leaves its group or gets a heading, the import drops the staging's flag or a comment's workspace, or the report hides a deletion)", async () => {
    studio = await mountCustomerStudio({
      state: crm(),
      staging: true,
      imported: { added: ["comment-1"], withdrawn: ["comment-0"] },
    });
    const label = "Get the staging comments";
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
      menu.slice(menu.indexOf(label) - 1, menu.indexOf(label) + 2),
    ).toEqual(["—", label, "—"]);
    expect(studio.find("[data-menu-label]")).toBeNull();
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

/** How the project starts: no staging by default, or the staging and secret `written` already set, with `.env` at risk when `envRisk` says so. */
interface StartingProject {
  written: boolean;
  restarted: boolean;
  envRisk?: "not_ignored";
  isDrawing?: boolean;
}

/** Answers the window's requests as a project that writes the staging the window sends, then runs with it once `restarted` says the project came back. */
function answerConnection(project: StartingProject) {
  studio.runtime.intercept((url, init) => {
    if (url === CONNECTION && init?.method === "PUT") {
      project.written = true;
      project.restarted = false;
      return Promise.resolve({ restartNeeded: true });
    }
    if (url === CONNECTION) {
      const shared = {
        isDrawing: project.isDrawing ?? true,
        ...(project.envRisk && { envRisk: project.envRisk }),
      };
      return Promise.resolve(
        project.written
          ? {
              isSet: project.restarted,
              address: STAGING,
              secret: "set",
              restartNeeded: !project.restarted,
              ...shared,
            }
          : {
              isSet: false,
              secret: "none",
              restartNeeded: false,
              ...shared,
            },
      );
    }
    if (url === `${CONNECTION}/secret`) {
      return Promise.resolve({ secret: SECRET });
    }
    return undefined;
  });
}

const type = (field: HTMLElement | null, text: string) => {
  if (!(field instanceof HTMLInputElement)) throw new Error("no field");
  field.value = text;
  field.dispatchEvent(new Event("input", { bubbles: true }));
};

describe("Connect a staging", () => {
  it("writes the address the owner types, follows the project's restart, says what to set on the staging, copies the secret without showing or keeping it, tests the connection, then the entry reads Get the staging comments (fails when the secret shows in the window or reaches the browser's storage, the test runs before the restart, or the entry stays Connect once connected)", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    studio = await mountCustomerStudio({ state: crm() });
    const project = { written: false, restarted: false };
    answerConnection(project);
    studio.runtime.intercept((url) =>
      url === FEEDBACK ? Promise.resolve({ feedback: [] }) : undefined,
    );
    await flush();

    defined(studio.find('[data-menu-item="Connect a staging…"]')).click();
    await vi.waitFor(() =>
      expect(
        studio.find("[data-dms-mockup-staging-connect-form]"),
      ).not.toBeNull(),
    );
    const form = studio.find("[data-dms-mockup-staging-connect-form]");
    expect(form?.textContent).toContain(
      "The Studio makes a secret and writes it in .env, which git ignores.",
    );
    type(studio.find("[data-dms-mockup-staging-connect-address] "), STAGING);
    await flush();
    defined(studio.find("[data-dms-mockup-staging-connect-save]")).click();
    await vi.waitFor(() =>
      expect(
        studio.find('[data-dms-mockup-staging-connect-restart="restarting"]'),
      ).not.toBeNull(),
    );
    const put = studio.runtime.authFetch.mock.calls.find(
      ([url, init]) => url === CONNECTION && init?.method === "PUT",
    );
    const steps = studio.find("[data-dms-mockup-staging-connect-steps]");
    const test = () =>
      defined(studio.find("[data-dms-mockup-staging-connect-test-run]"));
    const wasTestShut = test().hasAttribute("disabled");
    project.restarted = true;
    await vi.waitFor(
      () =>
        expect(
          studio.find("[data-dms-mockup-staging-connect-restart]"),
        ).toBeNull(),
      { timeout: 3000 },
    );
    defined(studio.find("[data-dms-mockup-staging-connect-copy]")).click();
    await vi.waitFor(() => expect(writeText).toHaveBeenCalled());
    test().click();
    await vi.waitFor(() =>
      expect(
        studio.find('[data-dms-mockup-staging-connect-test="connected"]'),
      ).not.toBeNull(),
    );

    expect(put?.[1]?.body).toEqual({ address: STAGING });
    expect(steps?.textContent).toContain(
      "Set DMS_STUDIO_TOKEN to the secret in its environment.",
    );
    expect(wasTestShut).toBe(true);
    expect(writeText).toHaveBeenCalledWith(SECRET);
    expect(document.body.innerHTML).not.toContain(SECRET);
    expect([localStorage.length, sessionStorage.length]).toEqual([0, 0]);
    expect(menuOf()).toContain("Get the staging comments");
    expect(menuOf()).not.toContain("Connect a staging…");
    Reflect.deleteProperty(navigator, "clipboard");
  });

  it("says in the window why the staging refused the test, and a fetch that fails offers to change the staging (fails when the window hides the staging's reason, or a failed fetch leaves no way back to the window)", async () => {
    studio = await mountCustomerStudio({ state: crm(), staging: true });
    answerConnection({ written: true, restarted: true });
    const refused = {
      statusCode: 502,
      data: { message: "$dms.refusals.mockup.staging_missing" },
    };
    studio.runtime.intercept((url) =>
      url === FEEDBACK ? Promise.reject(refused) : undefined,
    );
    await flush();

    defined(studio.find('[data-menu-item="Get the staging comments"]')).click();
    await vi.waitFor(() => expect(studio.runtime.toasts).toHaveLength(1));
    const [toast] = studio.runtime.toasts;
    const [first] = ("actions" in toast && toast.actions) || [];
    const action = defined(first && "onSelect" in first ? first : undefined);
    await action.onSelect();
    await vi.waitFor(() =>
      expect(
        studio.find("[data-dms-mockup-staging-connect-staging]"),
      ).not.toBeNull(),
    );
    defined(studio.find("[data-dms-mockup-staging-connect-test-run]")).click();
    await vi.waitFor(() =>
      expect(
        studio.find('[data-dms-mockup-staging-connect-test="failed"]'),
      ).not.toBeNull(),
    );

    expect(action.labelKey).toBe("dms.mockup.staging_connect.change");
    expect(
      studio.find('[data-dms-mockup-staging-connect-test="failed"]')
        ?.textContent,
    ).toBe("dms.refusals.mockup.staging_missing");
  });
});

describe("Connect a staging: the warnings of the window", () => {
  it("keeps Connect off while git does not ignore .env and the Studio would write a secret there, with the warning alone (fails when Connect sends a secret the server must refuse, or the window says .env is ignored above the warning)", async () => {
    studio = await mountCustomerStudio({ state: crm() });
    answerConnection({
      written: false,
      restarted: false,
      envRisk: "not_ignored",
    });
    await flush();

    defined(studio.find('[data-menu-item="Connect a staging…"]')).click();
    await vi.waitFor(() =>
      expect(
        studio.find("[data-dms-mockup-staging-connect-env]"),
      ).not.toBeNull(),
    );
    type(studio.find("[data-dms-mockup-staging-connect-address] "), STAGING);
    await flush();

    expect(
      studio
        .find("[data-dms-mockup-staging-connect-save]")
        ?.hasAttribute("disabled"),
    ).toBe(true);
    expect(studio.find("[data-dms-mockup-staging-connect-secret]")).toBeNull();
    expect(
      studio.find("[data-dms-mockup-staging-connect-form]")?.textContent,
    ).not.toContain("which git ignores");
  });

  it("saves a new address over a secret already set while git does not ignore .env, and turns Connect off only once Make a new secret is ticked (fails when the .env warning blocks a change that writes no secret, or lets one that writes a secret through)", async () => {
    studio = await mountCustomerStudio({ state: crm(), staging: true });
    answerConnection({
      written: true,
      restarted: true,
      envRisk: "not_ignored",
    });
    await flush();
    const other = "https://api.other-staging.example.com";
    const save = () =>
      defined(studio.find("[data-dms-mockup-staging-connect-save]"));
    const env = () => studio.find("[data-dms-mockup-staging-connect-env]");
    const renew = () =>
      defined(studio.find("[data-dms-mockup-staging-connect-renew]"));

    studio.runtime.intercept((url) =>
      url === FEEDBACK ? Promise.resolve({ feedback: [] }) : undefined,
    );
    defined(studio.find('[data-menu-item="Get the staging comments"]')).click();
    await vi.waitFor(() =>
      expect(studio.find("[data-dms-mockup-staging-change]")).not.toBeNull(),
    );
    defined(studio.find("[data-dms-mockup-staging-change]")).click();
    await vi.waitFor(() =>
      expect(
        studio.find("[data-dms-mockup-staging-connect-change]"),
      ).not.toBeNull(),
    );
    defined(studio.find("[data-dms-mockup-staging-connect-change]")).click();
    await vi.waitFor(() =>
      expect(
        studio.find("[data-dms-mockup-staging-connect-form]"),
      ).not.toBeNull(),
    );
    type(studio.find("[data-dms-mockup-staging-connect-address] "), other);
    await flush();
    const before = { env: env(), disabled: save().hasAttribute("disabled") };
    renew().click();
    await flush();
    const renewing = { env: env(), disabled: save().hasAttribute("disabled") };
    renew().click();
    await flush();
    save().click();
    await vi.waitFor(() =>
      expect(
        studio.runtime.authFetch.mock.calls.some(
          ([url, init]) => url === CONNECTION && init?.method === "PUT",
        ),
      ).toBe(true),
    );

    expect(before).toEqual({ env: null, disabled: false });
    expect(renewing.env).not.toBeNull();
    expect(renewing.disabled).toBe(true);
    const put = studio.runtime.authFetch.mock.calls.find(
      ([url, init]) => url === CONNECTION && init?.method === "PUT",
    );
    expect(put?.[1]?.body).toEqual({ address: other });
  });

  it("shows the drawing warning only once the project restarted, never under the restart one (fails when both warnings stack, or the drawing warning never shows)", async () => {
    studio = await mountCustomerStudio({ state: crm() });
    const project = { written: false, restarted: false, isDrawing: false };
    answerConnection(project);
    await flush();
    const drawing = () =>
      studio.find("[data-dms-mockup-staging-connect-drawing]");

    defined(studio.find('[data-menu-item="Connect a staging…"]')).click();
    await vi.waitFor(() =>
      expect(
        studio.find("[data-dms-mockup-staging-connect-form]"),
      ).not.toBeNull(),
    );
    type(studio.find("[data-dms-mockup-staging-connect-address] "), STAGING);
    await flush();
    defined(studio.find("[data-dms-mockup-staging-connect-save]")).click();
    await vi.waitFor(() =>
      expect(
        studio.find("[data-dms-mockup-staging-connect-restart]"),
      ).not.toBeNull(),
    );
    const whileRestarting = drawing();
    project.restarted = true;
    await vi.waitFor(() => expect(drawing()).not.toBeNull(), {
      timeout: 3000,
    });

    expect(whileRestarting).toBeNull();
    expect(studio.find("[data-dms-mockup-staging-connect-restart]")).toBeNull();
  });
});
