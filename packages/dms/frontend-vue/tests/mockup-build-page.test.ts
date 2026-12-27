// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { defined } from "./helpers/defined";
import { BUILD_STATE, buildPage } from "./helpers/mockup-build-page";

const page = buildPage();
const { mount, report, find, texts, click, pick } = page;

const prompt = () => texts("[data-dms-mockup-build-prompt-text]")[0];

const scrolled = vi.fn();

describe("the entry picked in the build page's list", () => {
  it("is scrolled to once, when it is picked (fails when a report or a box ticked brings the list back to it)", async () => {
    await mount({ run: ["customers waiting", "quote waiting"] });
    Element.prototype.scrollIntoView = scrolled;
    await pick("page:customers");
    scrolled.mockClear();
    await report(["customers waiting", "quote checking"]);
    expect(page.picked()).toBe("page:customers");
    expect(scrolled).not.toHaveBeenCalled();

    await pick("page:quote");
    expect(scrolled).toHaveBeenCalled();
  });

  it("names the page that reads a model through its second extension (fails when only the id of the page shown is looked up)", async () => {
    await mount();
    const { file } = page.runtime();
    const extension = { extends: "crm.orders", tree: [] };
    file.spec = {
      ...file.spec,
      pages: [
        ...file.spec.pages,
        { id: "ext-a", title: "A", ...extension },
        { id: "ext-b", title: "B", ...extension },
      ],
    };
    file.version += 1;
    await page.viewer().publish("state", {
      ...BUILD_STATE,
      revision: 2,
      pages: [
        ...BUILD_STATE.pages,
        {
          ...defined(BUILD_STATE.pages[0]),
          id: "ext-a",
          title: "Orders",
          built: undefined,
          place: { kind: "extension", target: "crm.orders", menu: "app" },
        },
      ],
      entities: [{ name: "Parcel", fields: [], rows: [], pages: ["ext-b"] }],
    });
    await vi.waitFor(() =>
      expect(find('[data-dms-mockup-build-model="Parcel"]')).not.toBeNull(),
    );
    await pick("model:Parcel");

    expect(texts("[data-dms-mockup-build-entry-page]")).toEqual(["Orders"]);
  });
});

describe("the build page before a build", () => {
  it("opens from Build it on a URL of its own, and goes back to the diagram, not to the page left (fails when a reload loses the page, or the way back leads out of the mockup)", async () => {
    await mount({ query: { page: "quote" } });
    await click("[data-dms-mockup-build]");

    expect(page.runtime().pushes.at(-1)).toEqual({ mode: "build" });
    expect(find("[data-dms-mockup-build-start]")).not.toBeNull();
    expect(page.asked()).toEqual([]);

    await click('[data-dms-mockup-crumb="diagram"]');
    expect(page.runtime().route.query).toEqual({});
  });

  it("lists every page by what a build does with it, then the models, modules and comments that go with it (fails when a page is missing, or a model no selected page reads is listed)", async () => {
    await mount();

    expect(page.groups()).toEqual([
      "toUpdate: quote, stock",
      "toCreate: customers",
      "toSync: leads, lead",
      "untouched: invoices, home",
    ]);
    expect(texts("[data-dms-mockup-build-model]")).toEqual([
      "Customer dms.mockup.build_page.fields 1",
      "Quote dms.mockup.build_page.fields 2",
    ]);
    expect(texts("[data-dms-mockup-build-module]")).toEqual([
      "SaaS dms.mockup.build_page.module_install @antelopejs/dms-saas",
    ]);
    expect(texts("[data-dms-mockup-build-comment]")).toEqual([
      "Show the VAT Quote",
    ]);
  });

  it("says what the build does to the page picked, block by block (fails when a block added, changed or removed, or a change of the page itself, is missing)", async () => {
    await mount();

    await pick("page:customers");
    expect(page.changes()).toEqual([
      "added: Active KPI card",
      "added: All customers Table",
    ]);
    await pick("page:quote");
    expect(page.changes()).toEqual([
      "added: Discounts Table",
      "changed: dms.mockup.build_page.detail_icon",
      "changed: Lines Table",
      "removed: Notes KPI card",
    ]);
  });

  it("ticks every page but those to sync first, which offer the sync instead (fails when a page that changed in the app can be built)", async () => {
    await mount();

    expect(page.ticks()).toEqual([
      "quote on",
      "stock on",
      "customers on",
      "leads disabled",
      "lead disabled",
    ]);
    page.runtime().confirms.answer = false;
    await pick("page:leads");
    await click('[data-dms-mockup-build-sync="leads"]');
    expect(page.runtime().confirms.asked).toHaveLength(1);
  });

  it("unticks and ticks a group alone from its own box (fails when the box of a group reaches the pages of another)", async () => {
    await mount();
    const toggle = () => click('[data-dms-mockup-build-tick-group="toUpdate"]');

    await toggle();
    expect(page.ticks().slice(0, 3)).toEqual([
      "quote off",
      "stock off",
      "customers on",
    ]);
    await toggle();
    expect(page.ticks().slice(0, 3)).toEqual([
      "quote on",
      "stock on",
      "customers on",
    ]);
  });

  it("shows one group on its filter, with a page of it picked, and steps through that group alone (fails when the preview stays on a page the list no longer shows)", async () => {
    await mount();
    await click('[data-dms-mockup-build-filter="toSync"]');

    expect(page.groups()).toEqual(["toSync: leads, lead"]);
    expect(page.picked()).toBe("page:leads");
    expect(find("[data-dms-mockup-build-models]")).toBeNull();

    await click("[data-dms-mockup-build-next]");
    expect(page.picked()).toBe("page:lead");
    expect(find("[data-dms-mockup-build-next]")?.hasAttribute("disabled")).toBe(
      true,
    );
  });
});

describe("starting a build", () => {
  it("starts the ticked pages alone, then hands the build to the assistant (fails when an unticked page is approved, or the assistant is asked before the server holds the approval)", async () => {
    await mount();
    await page.viewer().publish("state", {
      ...BUILD_STATE,
      title: "Shop admin",
    });
    await click('[data-dms-mockup-build-tick="quote"]');
    expect(texts("[data-dms-mockup-build-model]")).toEqual([]);

    await click("[data-dms-mockup-build-start]");

    expect(page.sent()).toEqual([
      { method: "POST", path: "", pages: ["customers", "stock"] },
    ]);
    expect(page.asked()).toEqual([
      { prompt: "demo", title: "Shop admin", source: "build" },
    ]);
    expect(page.states()).toEqual(["customers waiting", "stock waiting"]);
    expect(prompt()).toBeUndefined();
  });

  it("asks no assistant when the server refuses the build (fails when an agent starts on a build that is not approved)", async () => {
    await mount();
    page.runtime().authFetch.mockRejectedValueOnce(new Error("409"));

    await click("[data-dms-mockup-build-start]");

    expect(page.asked()).toEqual([]);
    expect(page.runtime().toasts).toHaveLength(1);
    expect(find("[data-dms-mockup-build-start]")).not.toBeNull();
  });

  it("gives the prompt with the ticked pages when no assistant takes the build, until the user's agent reports (fails when the prompt names every page, or stays once the agent works)", async () => {
    await mount({ hasAssistant: false });
    await click('[data-dms-mockup-build-tick="stock"]');
    await click("[data-dms-mockup-build-start]");

    expect(prompt()).toBe(
      '/dms-mockup-build dms.mockup.prompt_build_started dms.mockup.prompt_mockup demo,"Customers", "Quote"',
    );

    await report(
      ["customers building", "quote waiting"],
      "2026-12-22T10:00:09.000Z",
    );
    expect(prompt()).toBeUndefined();
  });
});

describe("following a build", () => {
  it("moves each page as the agent reports it, shows a failure's error on its page, and runs that page again alone (fails when a report is dropped, or a retry restarts the pages built)", async () => {
    await mount({ run: ["customers waiting", "quote waiting"] });
    expect(find("[data-dms-mockup-build-retry]")).toBeNull();

    await report(["customers checking", "quote waiting"]);
    expect(page.states()).toEqual(["customers checking", "quote waiting"]);

    await report(["customers built", "quote failed: /lines answers 404"]);
    expect(page.states()).toEqual(["quote failed", "customers built"]);
    await pick("page:quote");
    expect(texts("[data-dms-mockup-build-error]")).toEqual([
      "/lines answers 404",
    ]);

    await click("[data-dms-mockup-build-retry]");
    expect(page.sent()).toEqual([
      { method: "POST", path: "/retry", pages: ["quote"] },
    ]);
    expect(page.asked()).toEqual([
      {
        prompt: "demo",
        source: "build",
        target: { pageRef: "/quotes/latest" },
      },
    ]);
  });

  it("shows the page the agent works on, stops once the user picks another, and follows again when asked (fails when a report takes the page away from the user, or the button only follows the next page)", async () => {
    await mount({
      run: ["customers building", "quote waiting", "stock waiting"],
    });
    expect(page.picked()).toBe("page:customers");

    await report(["customers built", "quote building", "stock waiting"]);
    expect(page.picked()).toBe("page:quote");
    expect(find("[data-dms-mockup-build-follow]")).toBeNull();

    await pick("page:customers");
    await report(["customers built", "quote built", "stock building"]);
    expect(page.picked()).toBe("page:customers");

    await click("[data-dms-mockup-build-follow]");
    expect(page.picked()).toBe("page:stock");
    expect(find("[data-dms-mockup-build-following]")).not.toBeNull();
  });

  it("links a page built to it in the app, at the route the agent gave or the one the mockup copies, and a page to build to none (fails when a new page has no link, or a page not built yet has one)", async () => {
    await mount({
      run: ["customers built: /crm/customers", "quote built", "stock waiting"],
    });
    const link = () =>
      find("[data-dms-mockup-build-open-app]")?.getAttribute("to");

    await pick("page:customers");
    expect(link()).toBe("/crm/customers");
    await pick("page:quote");
    expect(link()).toBe("/quotes/latest");
    await pick("page:stock");
    expect(find("[data-dms-mockup-build-open-app]")).toBeNull();
  });

  it("says when the last news came, and that the agent may have stopped after five minutes without any, but never of a build that is over (fails when a stopped agent looks at work)", async () => {
    await mount({ run: ["quote building"] });
    const news = () => texts("[data-dms-mockup-build-news]")[0];
    const isSilent = () => find("[data-dms-mockup-build-silent]") !== null;

    await vi.advanceTimersByTimeAsync(12_000);
    expect(news()).toContain("12 seconds ago");
    expect(isSilent()).toBe(false);
    await vi.advanceTimersByTimeAsync(4 * 60_000 + 47_000);
    expect(isSilent()).toBe(false);
    await vi.advanceTimersByTimeAsync(2000);
    expect(news()).toContain("5 minutes ago");
    expect(isSilent()).toBe(true);
    expect(find('[data-dms-mockup-build-retry="quote"]')).not.toBeNull();

    await report(["quote built"]);
    expect(isSilent()).toBe(false);
  });

  it("asks before it ends a build still going, not one that is over, and goes back to the choice (fails when a click drops a running build)", async () => {
    await mount({ run: ["quote building"] });
    page.runtime().confirms.answer = false;
    await click("[data-dms-mockup-build-end]");
    expect(page.runtime().confirms.asked).toHaveLength(1);
    expect(page.sent()).toEqual([]);

    await report(["quote built"]);
    await click("[data-dms-mockup-build-end]");
    expect(page.runtime().confirms.asked).toHaveLength(1);
    expect(page.sent()).toEqual([
      { method: "DELETE", path: "", pages: undefined },
    ]);
    expect(find("[data-dms-mockup-build-start]")).not.toBeNull();
  });

  it("opens the assistant's conversation while it builds, and reads as building on the diagram too (fails when the run is only seen on its page)", async () => {
    await mount({ query: {}, run: ["quote building"] });
    expect(texts("[data-dms-mockup-build]")).toEqual([
      "dms.mockup.build_running",
    ]);

    page.startAssistant();
    await click("[data-dms-mockup-build]");
    expect(texts("[data-dms-mockup-build-hand-over]")).toEqual([
      "dms.mockup.build_page.conversation",
    ]);
    await click("[data-dms-mockup-build-hand-over]");
    expect(page.asked()).toHaveLength(1);
  });
});
